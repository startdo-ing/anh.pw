/**
 * Nudges: short reminders about one thing each. Every nudge has its own switch
 * in settings and all of them share three rules:
 *
 * - they are sent only inside a daytime window (from `settings.nudges.time`
 *   for 12 hours), so nothing arrives at night;
 * - an item is claimed in `proactive_nudges` before it is sent, so it cannot be
 *   nudged twice on one day, also when two processes run;
 * - the claim is given back when no channel delivered it, so it is tried again
 *   on the next run instead of being recorded as sent.
 *
 * Renewal reminders follow the same rules but keep their history in
 * `note_lifecycle_reminders` (see `../scheduler/noteLifecycleReminders.ts`).
 */
import { db } from "@anh-pw/db"
import { proactiveNudges } from "@anh-pw/db/schema"
import { and, eq, gt, inArray } from "drizzle-orm"
import type { GoalSummaryDto } from "../goals/goalHelpers"
import { createTranslator } from "../i18n"
import { listGoals } from "../models/goals"
import { listPeople, listScheduleItemsWithPeople } from "../models/relationships"
import type { NotesSettings } from "../notes/settings"
import { shiftDateKey, zonedNow } from "../notes/zonedTime"
import { type NotifyInput, type NotifyResult, notify } from "../notify"
import type { PersonSummaryDto, ScheduleItemDto } from "../relationships/peopleHelpers"
import { dailyPeriodDue, intervalPeriodDue } from "../scheduler/periods"
import {
  calendarUrl,
  collectEvents,
  collectGoalsNeedingAttention,
  collectOverduePeople,
  daysBetween,
} from "./items"
import { formatLongDay, type ProactiveT } from "./render"
import type { BriefEventItem, BriefGoalItem, BriefPersonItem } from "./types"

/** Nudges are sent from `settings.nudges.time` until this many minutes later. */
export const NUDGE_WINDOW_MINUTES = 720
/** How often each nudge job looks for something to send inside the window. */
export const NUDGE_INTERVAL_MINUTES = 30
/** A goal or a person is nudged at most once in this many days. */
export const NUDGE_COOLDOWN_DAYS = 7
/** Events further away than this are not looked at, whatever their reminder days say. */
export const EVENT_REMINDER_MAX_DAYS = 60
const DIGEST_LINES = 8
const ALL_DAYS = [1, 2, 3, 4, 5, 6, 7]

export type NudgeKind = "goal" | "event" | "people"

export interface NudgeRunResult {
  sent: number
  failed: number
  /** Items that were due but already nudged (today, or inside the cool-down). */
  alreadySent: number
}

export function isInsideNudgeWindow(now: Date, settings: NotesSettings): boolean {
  return (
    dailyPeriodDue(now, {
      time: settings.nudges.time,
      days: ALL_DAYS,
      graceMinutes: NUDGE_WINDOW_MINUTES,
    }) !== null
  )
}

/**
 * The period a nudge job should claim now: a 30-minute bucket while the nudge
 * is switched on and the daytime window is open, else `null` (not due).
 */
export function nudgeDue(now: Date, settings: NotesSettings, enabled: boolean): string | null {
  if (!enabled || !isInsideNudgeWindow(now, settings)) return null
  return intervalPeriodDue(now, NUDGE_INTERVAL_MINUTES)
}

/** True when a channel is switched on at all: without one a nudge can reach nobody. */
export function hasAnyChannel(settings: NotesSettings): boolean {
  return Object.values(settings.notifications.channels).some(Boolean)
}

export function wasDelivered(result: NotifyResult): boolean {
  return Object.values(result.delivery).some((status) => status === "sent")
}

// ─── Claims ──────────────────────────────────────────────────────────────────

/** True only for the caller whose INSERT created the row. */
export async function claimNudge(
  kind: NudgeKind,
  itemKey: string,
  dateKey: string,
): Promise<boolean> {
  const rows = await db
    .insert(proactiveNudges)
    .values({ kind, itemKey, dateKey })
    .onConflictDoNothing()
    .returning({ itemKey: proactiveNudges.itemKey })
  return rows.length > 0
}

export async function releaseNudge(
  kind: NudgeKind,
  itemKey: string,
  dateKey: string,
): Promise<void> {
  await db
    .delete(proactiveNudges)
    .where(
      and(
        eq(proactiveNudges.kind, kind),
        eq(proactiveNudges.itemKey, itemKey),
        eq(proactiveNudges.dateKey, dateKey),
      ),
    )
}

/** The item keys that were nudged after `afterDateKey` (exclusive). */
export async function nudgedSince(
  kind: NudgeKind,
  itemKeys: readonly string[],
  afterDateKey: string,
): Promise<Set<string>> {
  if (itemKeys.length === 0) return new Set()
  const rows = await db
    .select({ itemKey: proactiveNudges.itemKey })
    .from(proactiveNudges)
    .where(
      and(
        eq(proactiveNudges.kind, kind),
        inArray(proactiveNudges.itemKey, [...itemKeys]),
        gt(proactiveNudges.dateKey, afterDateKey),
      ),
    )
  return new Set(rows.map((row) => row.itemKey))
}

/**
 * Claims the items, sends one notification for those it won, and gives the
 * claims back when nothing was delivered.
 */
async function sendClaimed<T>(options: {
  kind: NudgeKind
  dateKey: string
  items: readonly T[]
  itemKey: (item: T) => string
  build: (claimed: T[]) => NotifyInput
  now: Date
  settings: NotesSettings
}): Promise<NudgeRunResult> {
  const result: NudgeRunResult = { sent: 0, failed: 0, alreadySent: 0 }
  const claimed: T[] = []
  for (const item of options.items) {
    if (await claimNudge(options.kind, options.itemKey(item), options.dateKey)) claimed.push(item)
    else result.alreadySent += 1
  }
  if (claimed.length === 0) return result

  let delivered = false
  try {
    delivered = wasDelivered(
      await notify(options.build(claimed), { now: options.now, settings: options.settings }),
    )
  } catch (error) {
    console.error(`[Nudges] ${options.kind}: notify failed:`, error)
  }
  if (delivered) {
    result.sent = claimed.length
    return result
  }
  for (const item of claimed) {
    await releaseNudge(options.kind, options.itemKey(item), options.dateKey).catch((error) =>
      console.error(`[Nudges] ${options.kind}: could not release a claim:`, error),
    )
  }
  result.failed = claimed.length
  return result
}

function translator(settings: NotesSettings): { t: ProactiveT; dateLocale: string } {
  const { t, dateLocale } = createTranslator(settings.brief.language)
  return { t, dateLocale }
}

export function describeNudgeRun(result: NudgeRunResult): string {
  return `sent: ${result.sent}, failed: ${result.failed}, already sent: ${result.alreadySent}`
}

// ─── Event reminders ─────────────────────────────────────────────────────────

export interface EventNudge {
  /** "<schedule item id>:<occurrence date>:<days before>". */
  itemKey: string
  event: BriefEventItem
  daysUntil: number
}

/**
 * Occurrences whose distance from today is one of the reminder days stored on
 * their schedule item. Recurring and lunar events are resolved to this year's
 * date first; a multi-day event reminds for its first day only.
 */
export function planEventNudges(
  scheduleItems: readonly ScheduleItemDto[],
  todayKey: string,
  /** "HH:MM" now: an event that started earlier today is no longer worth a reminder. */
  nowTime?: string,
): EventNudge[] {
  const byId = new Map(scheduleItems.map((item) => [item.id, item]))
  let horizon = 0
  for (const item of scheduleItems) {
    for (const days of item.reminderDays) {
      if (Number.isInteger(days) && days > horizon) horizon = days
    }
  }
  horizon = Math.min(horizon, EVENT_REMINDER_MAX_DAYS)

  const out: EventNudge[] = []
  const seen = new Set<string>()
  for (const event of collectEvents(scheduleItems, todayKey, shiftDateKey(todayKey, horizon))) {
    // occurrenceKey is "<kind>:<item id>:<date>".
    const itemId = event.key.split(":")[1] ?? ""
    const item = byId.get(itemId)
    if (!item || (item.kind === "mr" && item.mrStatus === "done")) continue
    if (item.recurrence === "none" && event.dateKey !== item.dateStr) continue
    const daysUntil = daysBetween(todayKey, event.dateKey)
    if (!item.reminderDays.includes(daysUntil)) continue
    if (daysUntil === 0 && nowTime && event.startTime && event.startTime < nowTime) continue
    const itemKey = `${item.id}:${event.dateKey}:${daysUntil}`
    if (seen.has(itemKey)) continue
    seen.add(itemKey)
    out.push({ itemKey, event, daysUntil })
  }
  return out
}

function eventNotification(nudge: EventNudge, t: ProactiveT, dateLocale: string): NotifyInput {
  const { event, daysUntil } = nudge
  const title =
    daysUntil === 0
      ? t("proactive.nudge.event.today", { title: event.title })
      : daysUntil === 1
        ? t("proactive.nudge.event.tomorrow", { title: event.title })
        : t("proactive.nudge.event.days", { title: event.title, days: daysUntil })
  const time = event.startTime
    ? event.endTime
      ? `${event.startTime}–${event.endTime}`
      : event.startTime
    : t("proactive.brief.allDay")
  const body = [formatLongDay(event.dateKey, dateLocale), time, event.location, event.lunarBadge]
    .filter(Boolean)
    .join(" · ")
  return { kind: "event", title, body, url: calendarUrl(event.dateKey) }
}

export async function sendEventNudges(options: {
  now: Date
  settings: NotesSettings
  scheduleItems?: readonly ScheduleItemDto[]
}): Promise<NudgeRunResult> {
  const total: NudgeRunResult = { sent: 0, failed: 0, alreadySent: 0 }
  if (!hasAnyChannel(options.settings)) return total
  const todayKey = zonedNow(options.now).dateKey
  const items = options.scheduleItems ?? (await listScheduleItemsWithPeople())
  const { t, dateLocale } = translator(options.settings)
  // One notification per event: each is its own appointment.
  const local = zonedNow(options.now)
  const nowTime = `${String(Math.floor(local.minutes / 60)).padStart(2, "0")}:${String(local.minutes % 60).padStart(2, "0")}`
  for (const nudge of planEventNudges(items, todayKey, nowTime)) {
    const result = await sendClaimed({
      kind: "event",
      dateKey: todayKey,
      items: [nudge],
      itemKey: (item) => item.itemKey,
      build: ([item]) => eventNotification(item, t, dateLocale),
      now: options.now,
      settings: options.settings,
    })
    total.sent += result.sent
    total.failed += result.failed
    total.alreadySent += result.alreadySent
  }
  return total
}

// ─── Goals and people (one digest each) ──────────────────────────────────────

async function outsideCooldown<T>(
  kind: NudgeKind,
  items: readonly T[],
  itemKey: (item: T) => string,
  todayKey: string,
): Promise<{ fresh: T[]; cooling: number }> {
  const recent = await nudgedSince(
    kind,
    items.map(itemKey),
    shiftDateKey(todayKey, -NUDGE_COOLDOWN_DAYS),
  )
  const fresh = items.filter((item) => !recent.has(itemKey(item)))
  return { fresh, cooling: items.length - fresh.length }
}

function digestBody(lines: string[], t: ProactiveT): string {
  const shown = lines.slice(0, DIGEST_LINES).map((line) => `• ${line}`)
  if (lines.length > DIGEST_LINES) {
    shown.push(t("proactive.brief.more", { count: lines.length - DIGEST_LINES }))
  }
  return shown.join("\n")
}

export function goalNotification(goals: readonly BriefGoalItem[], t: ProactiveT): NotifyInput {
  if (goals.length === 1) {
    const [goal] = goals
    return {
      kind: "goal",
      title:
        goal.reason === "at_risk"
          ? t("proactive.nudge.goal.atRisk", { title: goal.title })
          : t("proactive.nudge.goal.stale", { title: goal.title }),
      body: t("proactive.nudge.goal.body"),
      url: goal.url,
    }
  }
  return {
    kind: "goal",
    title: t("proactive.nudge.goal.many", { count: goals.length }),
    body: digestBody(
      goals.map((goal) =>
        goal.reason === "at_risk"
          ? `${goal.title} · ${t("proactive.brief.goalAtRisk")}`
          : `${goal.title} · ${t("proactive.brief.goalStale", { days: goal.daysSinceTouch ?? 0 })}`,
      ),
      t,
    ),
    url: "/notes?view=goals",
  }
}

export async function sendGoalNudges(options: {
  now: Date
  settings: NotesSettings
  goals?: readonly GoalSummaryDto[]
}): Promise<NudgeRunResult> {
  if (!hasAnyChannel(options.settings)) return { sent: 0, failed: 0, alreadySent: 0 }
  const todayKey = zonedNow(options.now).dateKey
  const goals = options.goals ?? (await listGoals({ excludeDropped: true }))
  const due = collectGoalsNeedingAttention(goals, todayKey)
  const { fresh, cooling } = await outsideCooldown("goal", due, (goal) => goal.goalId, todayKey)
  const { t } = translator(options.settings)
  const result = await sendClaimed({
    kind: "goal",
    dateKey: todayKey,
    items: fresh,
    itemKey: (goal) => goal.goalId,
    build: (claimed) => goalNotification(claimed, t),
    now: options.now,
    settings: options.settings,
  })
  return { ...result, alreadySent: result.alreadySent + cooling }
}

function personLine(person: BriefPersonItem, t: ProactiveT): string {
  return person.daysSinceContact === null
    ? t("proactive.brief.personNever")
    : t("proactive.brief.personSince", { days: person.daysSinceContact })
}

export function peopleNotification(people: readonly BriefPersonItem[], t: ProactiveT): NotifyInput {
  if (people.length === 1) {
    const [person] = people
    return {
      kind: "people",
      title: t("proactive.nudge.people.one", { name: person.name }),
      body: `${personLine(person, t)} · ${t("proactive.brief.personCadence", { days: person.cadenceDays })}`,
      url: person.url,
    }
  }
  return {
    kind: "people",
    title: t("proactive.nudge.people.many", { count: people.length }),
    body: digestBody(
      people.map((person) => `${person.name} · ${personLine(person, t)}`),
      t,
    ),
    url: "/notes?view=people",
  }
}

export async function sendPeopleNudges(options: {
  now: Date
  settings: NotesSettings
  people?: readonly PersonSummaryDto[]
}): Promise<NudgeRunResult> {
  if (!hasAnyChannel(options.settings)) return { sent: 0, failed: 0, alreadySent: 0 }
  const todayKey = zonedNow(options.now).dateKey
  const people = options.people ?? (await listPeople())
  const due = collectOverduePeople(people, todayKey)
  const { fresh, cooling } = await outsideCooldown(
    "people",
    due,
    (person) => person.personId,
    todayKey,
  )
  const { t } = translator(options.settings)
  const result = await sendClaimed({
    kind: "people",
    dateKey: todayKey,
    items: fresh,
    itemKey: (person) => person.personId,
    build: (claimed) => peopleNotification(claimed, t),
    now: options.now,
    settings: options.settings,
  })
  return { ...result, alreadySent: result.alreadySent + cooling }
}
