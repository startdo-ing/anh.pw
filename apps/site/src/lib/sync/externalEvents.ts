/**
 * External events for the calendar and the "upcoming" lists: stored events of
 * the visible subscriptions, expanded inside one window and turned into the
 * occurrence shape the calendar already draws. Server only, read only.
 */
import { db } from "@anh-pw/db"
import { calendarSubscriptions, externalEvents } from "@anh-pw/db/schema"
import { and, asc, eq, gt, inArray, isNull, lt, ne, or } from "drizzle-orm"
import { DEFAULT_NOTES_TIMEZONE } from "../notes/metadata"
import { createExpandBudget, expandCalendar } from "./ics/recurrence"
import {
  DAY_MS,
  dateKeyToWall,
  instantToWall,
  wallDateKey,
  wallTimeLabel,
  wallToInstant,
} from "./ics/time"
import type { IcsEvent, IcsOccurrence } from "./ics/types"
import type { ExternalCalendarRef, ExternalOccurrence } from "./model"

/** The longest window one request may ask for, in days. */
export const EXTERNAL_WINDOW_MAX_DAYS = 120
/** Occurrences returned for one window, across all subscriptions. */
export const EXTERNAL_MAX_OCCURRENCES = 3_000
const ROW_LIMIT = 6_000

export interface ExternalWindow {
  /** First and last day, inclusive, as YYYY-MM-DD in the notes timezone. */
  fromDateStr: string
  toDateStr: string
}

export interface ExternalEventsResult {
  calendars: ExternalCalendarRef[]
  occurrences: ExternalOccurrence[]
}

/**
 * One calendar occurrence for one expanded instance. Pure.
 *
 * All-day events keep their days as written. Timed events land on the day they
 * start in `zone`; one that runs for a day or longer is drawn as a span.
 */
export function toExternalOccurrence(
  occurrence: IcsOccurrence,
  calendar: ExternalCalendarRef,
  window: ExternalWindow,
  zone: string = DEFAULT_NOTES_TIMEZONE,
): ExternalOccurrence | null {
  const event = occurrence.event
  let spanStartDateStr: string
  let spanEndDateStr: string
  let startTime: string | null = null
  let endTime: string | null = null
  let isAllDay = occurrence.allDay

  if (occurrence.allDay) {
    spanStartDateStr = wallDateKey(occurrence.wallStart)
    spanEndDateStr = wallDateKey(occurrence.wallStart + Math.max(DAY_MS, event.durationMs) - DAY_MS)
  } else {
    const startWall = instantToWall(occurrence.start, zone)
    const endWall = instantToWall(occurrence.end, zone)
    spanStartDateStr = wallDateKey(startWall)
    if (occurrence.end - occurrence.start >= DAY_MS) {
      // Ends at midnight: the last day is the one before.
      isAllDay = true
      spanEndDateStr = wallDateKey(endWall - 1)
    } else {
      spanEndDateStr = spanStartDateStr
      startTime = wallTimeLabel(startWall)
      endTime = occurrence.end > occurrence.start ? wallTimeLabel(endWall) : null
    }
  }
  if (spanEndDateStr < window.fromDateStr || spanStartDateStr > window.toDateStr) return null

  // An event already under way shows on the first day of the window.
  const occurrenceDateStr =
    isAllDay && spanStartDateStr < window.fromDateStr ? window.fromDateStr : spanStartDateStr
  const instance = occurrence.allDay ? `d${spanStartDateStr}` : `t${occurrence.start}`

  return {
    occurrenceKey: `external:${calendar.id}:${event.uid}:${instance}`,
    source: "event",
    scheduleItemId: null,
    personId: null,
    title: event.summary,
    occurrenceDateStr,
    startTime,
    endTime,
    mrStatus: null,
    recurrence: "none",
    location: event.location || null,
    // The calendar shows `agenda` nowhere for external events; the text travels in `external`.
    agenda: "",
    lunarBadge: null,
    yearsCount: null,
    attendees: [],
    isAllDay,
    spanStartDateStr,
    spanEndDateStr,
    color: calendar.color,
    external: {
      subscriptionId: calendar.id,
      calendarName: calendar.name,
      description: event.description,
      url: event.url,
      tentative: event.status === "tentative",
    },
  }
}

function isIcsEvent(value: unknown): value is IcsEvent {
  if (!value || typeof value !== "object") return false
  const event = value as Partial<IcsEvent>
  return (
    typeof event.uid === "string" &&
    typeof event.summary === "string" &&
    typeof event.durationMs === "number" &&
    Boolean(event.start) &&
    typeof event.start?.wall === "number" &&
    Array.isArray(event.rdates) &&
    Array.isArray(event.exdates)
  )
}

export function clampExternalWindow(fromDateStr: string, toDateStr: string): ExternalWindow | null {
  const from = dateKeyToWall(fromDateStr)
  const to = dateKeyToWall(toDateStr)
  if (from === null || to === null || to < from) return null
  const last = Math.min(to, from + (EXTERNAL_WINDOW_MAX_DAYS - 1) * DAY_MS)
  return { fromDateStr, toDateStr: wallDateKey(last) }
}

/**
 * External events between two days (inclusive). Subscriptions hidden from the
 * calendar are listed in `calendars` but contribute no occurrences.
 */
export async function listExternalOccurrences(
  range: ExternalWindow,
  options: { zone?: string; includeHidden?: boolean } = {},
): Promise<ExternalEventsResult> {
  const zone = options.zone ?? DEFAULT_NOTES_TIMEZONE
  const window = clampExternalWindow(range.fromDateStr, range.toDateStr)
  const subscriptions = await db
    .select({
      id: calendarSubscriptions.id,
      name: calendarSubscriptions.name,
      color: calendarSubscriptions.color,
      showInCalendar: calendarSubscriptions.showInCalendar,
    })
    .from(calendarSubscriptions)
    .orderBy(asc(calendarSubscriptions.createdAt))
  const calendars: ExternalCalendarRef[] = subscriptions
  const visible = calendars.filter((calendar) => options.includeHidden || calendar.showInCalendar)
  if (!window || visible.length === 0) return { calendars, occurrences: [] }

  const from = wallToInstant(dateKeyToWall(window.fromDateStr) ?? 0, zone)
  const to = wallToInstant((dateKeyToWall(window.toDateStr) ?? 0) + DAY_MS, zone)
  const visibleIds = visible.map((calendar) => calendar.id)

  const rows = await db
    .select({
      subscriptionId: externalEvents.subscriptionId,
      uid: externalEvents.uid,
      recurrenceKey: externalEvents.recurrenceKey,
      isRecurring: externalEvents.isRecurring,
      data: externalEvents.data,
    })
    .from(externalEvents)
    .where(
      and(
        inArray(externalEvents.subscriptionId, visibleIds),
        lt(externalEvents.firstStart, new Date(to + DAY_MS)),
        or(isNull(externalEvents.lastEnd), gt(externalEvents.lastEnd, new Date(from - DAY_MS))),
      ),
    )
    .orderBy(asc(externalEvents.firstStart))
    .limit(ROW_LIMIT)

  // A series in the window needs all of its overrides, wherever they moved to.
  const have = new Set(rows.map((row) => `${row.subscriptionId}|${row.uid}|${row.recurrenceKey}`))
  const recurringUids = [...new Set(rows.filter((row) => row.isRecurring).map((row) => row.uid))]
  for (let index = 0; index < recurringUids.length; index += 500) {
    const overrides = await db
      .select({
        subscriptionId: externalEvents.subscriptionId,
        uid: externalEvents.uid,
        recurrenceKey: externalEvents.recurrenceKey,
        isRecurring: externalEvents.isRecurring,
        data: externalEvents.data,
      })
      .from(externalEvents)
      .where(
        and(
          inArray(externalEvents.subscriptionId, visibleIds),
          inArray(externalEvents.uid, recurringUids.slice(index, index + 500)),
          ne(externalEvents.recurrenceKey, ""),
        ),
      )
      .limit(ROW_LIMIT)
    for (const row of overrides) {
      const key = `${row.subscriptionId}|${row.uid}|${row.recurrenceKey}`
      if (have.has(key)) continue
      have.add(key)
      rows.push(row)
    }
  }

  const eventsBySubscription = new Map<string, IcsEvent[]>()
  for (const row of rows) {
    if (!isIcsEvent(row.data)) continue
    const list = eventsBySubscription.get(row.subscriptionId)
    if (list) list.push(row.data)
    else eventsBySubscription.set(row.subscriptionId, [row.data])
  }

  const occurrences: ExternalOccurrence[] = []
  // Each calendar has its own budget, so one hostile feed cannot hide the others; the time limit is shared.
  const deadline = performance.now() + 2_000
  for (const calendar of visible) {
    const events = eventsBySubscription.get(calendar.id)
    if (!events) continue
    for (const occurrence of expandCalendar(
      events,
      { from, to },
      { defaultZone: zone, budget: createExpandBudget(deadline) },
    )) {
      const mapped = toExternalOccurrence(occurrence, calendar, window, zone)
      if (mapped) occurrences.push(mapped)
      if (occurrences.length >= EXTERNAL_MAX_OCCURRENCES) break
    }
    if (occurrences.length >= EXTERNAL_MAX_OCCURRENCES) break
  }

  occurrences.sort(
    (a, b) =>
      a.occurrenceDateStr.localeCompare(b.occurrenceDateStr) ||
      Number(b.isAllDay) - Number(a.isAllDay) ||
      (a.startTime ?? "").localeCompare(b.startTime ?? "") ||
      a.title.localeCompare(b.title),
  )
  return { calendars, occurrences }
}

/** Number of stored rows for one subscription (tests and diagnostics). */
export async function countStoredEvents(subscriptionId: string): Promise<number> {
  const rows = await db
    .select({ id: externalEvents.id })
    .from(externalEvents)
    .where(eq(externalEvents.subscriptionId, subscriptionId))
  return rows.length
}
