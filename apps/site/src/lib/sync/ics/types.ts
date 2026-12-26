/**
 * The calendar model shared by the ICS reader, the recurrence expander and the
 * feed writer. Pure types: safe to import anywhere, and what is stored as JSON
 * for each external event.
 *
 * Times are kept the way the file wrote them. `wall` is the clock reading
 * packed with `Date.UTC`, so date arithmetic never depends on the server's own
 * timezone; `kind` says how to turn it into a real instant.
 */

export type IcsTimeKind =
  /** A whole day (`VALUE=DATE`): no time, no timezone. */
  | "date"
  /** An instant written in UTC (`…Z`). */
  | "utc"
  /** A clock reading in the zone named by `tz`. */
  | "zoned"
  /** A clock reading with no zone: read in the viewer's zone. */
  | "floating"

export interface IcsTime {
  wall: number
  kind: IcsTimeKind
  /** An IANA zone name, or a fixed offset such as "+07:00". Only for `zoned`. */
  tz?: string
}

export type IcsFrequency = "DAILY" | "WEEKLY" | "MONTHLY" | "YEARLY"

/** One `BYDAY` entry: weekday 0 (Sunday) … 6 (Saturday), with an optional ordinal ("2TU", "-1FR"). */
export interface IcsByDay {
  weekday: number
  ordinal: number | null
}

export interface IcsRule {
  freq: IcsFrequency
  interval: number
  count: number | null
  until: IcsTime | null
  byDay: IcsByDay[]
  byMonthDay: number[]
  byMonth: number[]
  bySetPos: number[]
  /** First day of the week, 0 (Sunday) … 6 (Saturday). */
  weekStart: number
}

export type IcsEventStatus = "confirmed" | "tentative" | "cancelled"

export interface IcsEvent {
  uid: string
  /** Set on an override of one instance of a recurring event. */
  recurrenceId: IcsTime | null
  summary: string
  description: string
  location: string
  url: string
  status: IcsEventStatus
  allDay: boolean
  start: IcsTime
  /** Length on the clock. All-day events: whole days, at least one. */
  durationMs: number
  rule: IcsRule | null
  rdates: IcsTime[]
  exdates: IcsTime[]
  sequence: number
}

export interface IcsCalendar {
  /** `X-WR-CALNAME`, when the file carries one. */
  name: string
  events: IcsEvent[]
  /** VEVENTs that could not be used (no UID, no start, unreadable date). */
  skipped: number
  /** True when the file held more events than the reader keeps. */
  truncated: boolean
}

/** One concrete occurrence inside a queried window. */
export interface IcsOccurrence {
  event: IcsEvent
  /** Real instants, in ms. All-day: local midnights in the viewer's zone. */
  start: number
  end: number
  allDay: boolean
  /** The start on the event's own clock. All-day: midnight of the first day. */
  wallStart: number
}
