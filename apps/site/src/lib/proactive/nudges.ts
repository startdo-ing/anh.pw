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
 *
 * Document reminders (the vault) have one more rule: the title of a document
 * is shown only inside the app. What goes to Telegram and web push names the
 * type of document and the days left, nothing else.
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
import { listVaultRemindersDue } from "../vault/model"
import {
  calendarUrl,
  collectEvents,
  collectGoalsNeedingAttention,
  collectOverduePeople,
  daysBetween,
} from "./items"
import { documentTypeLabel, formatLongDay, type ProactiveT } from "./render"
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

export type NudgeKind = "goal" | "event" | "people" | "document"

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

// ─── Documents in the vault ──────────────────────────────────────────────────

/** Where the reminder that leaves the app points: the list, not one document. */
export const DOCUMENTS_LIST_URL = "/notes?view=money&m_tab=documents"

/** The fields of a due reminder that are used. `VaultReminder` rows satisfy it. */
export interface DocumentNudge {
  documentId: string
  title: string
  docType: string
  expiryDateKey: string
  /** Days until the document expires; 0 = today. */
  daysLeft: number
  /** Same-origin address of the document inside the app. */
  url: string
}

function documentHeadline(name: string, daysLeft: number, t: ProactiveT): string {
  if (daysLeft <= 0) return t("proactive.nudge.document.today", { title: name })
  if (daysLeft === 1) return t("proactive.nudge.document.tomorrow", { title: name })
  return t("proactive.nudge.document.days", { title: name, days: daysLeft })
}

/** For the in-app centre only: names the document by its own title. */
export function documentInAppNotification(
  nudge: DocumentNudge,
  t: ProactiveT,
  dateLocale: string,
): NotifyInput {
  return {
    kind: "renewal",
    title: documentHeadline(nudge.title, nudge.daysLeft, t),
    body: [documentTypeLabel(t, nudge.docType), formatLongDay(nudge.expiryDateKey, dateLocale)]
      .filter(Boolean)
      .join(" · "),
    url: nudge.url,
    channels: ["inapp"],
  }
}

/**
 * For Telegram and web push: the type of document and the days left, for
 * example "Passport expires in 30 days". It is built without the title, the
 * holder, the date or the document's own address, so none of them can leak.
 */
export function documentOutboundNotification(
  nudge: Pick<DocumentNudge, "docType" | "daysLeft">,
  t: ProactiveT,
): NotifyInput {
  return {
    kind: "renewal",
    title: documentHeadline(documentTypeLabel(t, nudge.docType), nudge.daysLeft, t),
    body: t("proactive.nudge.document.private"),
    url: DOCUMENTS_LIST_URL,
    channels: ["telegram", "webpush"],
  }
}

/**
 * Sends the document reminders that are due today (`listVaultRemindersDue`):
 * one per document and day. Each is sent twice, because `notify()` gives every
 * channel the same text: once to the in-app centre with the title, once to
 * Telegram and web push without it.
 */
export async function sendDocumentNudges(options: {
  now: Date
  settings: NotesSettings
  /** Tests: the reminders to send instead of reading the vault. */
  reminders?: readonly DocumentNudge[]
}): Promise<NudgeRunResult> {
  const total: NudgeRunResult = { sent: 0, failed: 0, alreadySent: 0 }
  const { now, settings } = options
  if (!hasAnyChannel(settings)) return total
  const todayKey = zonedNow(now).dateKey
  const reminders = options.reminders ?? (await listVaultRemindersDue(todayKey))
  if (reminders.length === 0) return total

  const { t, dateLocale } = translator(settings)
  const channels = settings.notifications.channels
  // A failed attempt gives its claim back and is tried again in the next
  // half-hour period; the period in the key lets that attempt through.
  const attempt = intervalPeriodDue(now, NUDGE_INTERVAL_MINUTES)

  for (const reminder of reminders) {
    if (!(await claimNudge("document", reminder.documentId, todayKey))) {
      total.alreadySent += 1
      continue
    }
    const keyBase = `nudge.document:${reminder.documentId}:${todayKey}:${attempt}`
    let delivered = false
    try {
      if (channels.inapp) {
        const result = await notify(
          { ...documentInAppNotification(reminder, t, dateLocale), dedupeKey: `${keyBase}:app` },
          { now, settings },
        )
        delivered = wasDelivered(result) || delivered
      }
      if (channels.telegram || channels.webpush) {
        const result = await notify(
          { ...documentOutboundNotification(reminder, t), dedupeKey: `${keyBase}:out` },
          { now, settings },
        )
        delivered = wasDelivered(result) || delivered
      }
    } catch (error) {
      // The error may quote what was being sent: log only that it failed.
      console.error("[Nudges] document: notify failed:", (error as Error)?.name ?? "error")
    }
    if (delivered) {
      total.sent += 1
      continue
    }
    await releaseNudge("document", reminder.documentId, todayKey).catch(() =>
      console.error("[Nudges] document: could not release a claim"),
    )
    total.failed += 1
  }
  return total
}
