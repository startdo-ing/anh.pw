/**
 * What the browser sees of calendar sync. Pure (no database imports): safe to
 * import from Svelte components.
 */
import { CALENDAR_EVENT_HUES } from "../notes/calendarLayout"
import type { ProjectedScheduleOccurrence } from "../relationships/scheduleResolver"

export const SUBSCRIPTION_MAX_COUNT = 20
export const SUBSCRIPTION_NAME_MAX = 60
export const SUBSCRIPTION_REFRESH_CHOICES = [15, 30, 60, 180, 720, 1440] as const
export const SUBSCRIPTION_DEFAULT_REFRESH = 30
export const SUBSCRIPTION_COLOR_COUNT = CALENDAR_EVENT_HUES.length

/** Reason codes stored with a failed refresh. The page turns them into sentences. */
export type SubscriptionErrorCode =
  | "invalid_url"
  | "unsafe_url"
  | "http"
  | "timeout"
  | "too_large"
  | "redirects"
  | "network"
  | "not_calendar"
  | "empty"
  | "failed"

export interface SubscriptionDto {
  id: string
  name: string
  /** Index into `CALENDAR_EVENT_HUES`. */
  color: number
  /** Host of the address, and its last characters. The address itself never leaves the server. */
  host: string
  hint: string
  /** false = paused. */
  enabled: boolean
  showInCalendar: boolean
  refreshMinutes: number
  lastAttemptAt: string | null
  lastSuccessAt: string | null
  lastStatus: "ok" | "not_modified" | "error" | null
  lastErrorCode: SubscriptionErrorCode | null
  /** HTTP status of the last failure, when the host answered. */
  lastErrorStatus: number | null
  eventCount: number
  createdAt: string
}

/** The part of a subscription the calendar needs for its legend. */
export interface ExternalCalendarRef {
  id: string
  name: string
  color: number
  showInCalendar: boolean
}

/**
 * An event from a subscription, in the shape the calendar already draws.
 * `external` marks it read-only: it has no schedule item and no person.
 */
export interface ExternalOccurrence extends ProjectedScheduleOccurrence {
  external: {
    subscriptionId: string
    /** Name of the subscription, as the owner typed it. */
    calendarName: string
    /** Untrusted text from the feed: render as text only. */
    description: string
    url: string
    tentative: boolean
  }
}

export function isExternalOccurrence(
  occurrence: ProjectedScheduleOccurrence,
): occurrence is ExternalOccurrence {
  return "external" in occurrence && Boolean((occurrence as ExternalOccurrence).external)
}

export interface ExternalEventsResponse {
  ok: boolean
  /** false while calendar sync is switched off in settings. */
  enabled: boolean
  calendars: ExternalCalendarRef[]
  occurrences: ExternalOccurrence[]
}

/** State of the private feed, as settings shows it. Never the token. */
export interface FeedStatusDto {
  active: boolean
  hint: string
  createdAt: string | null
  lastUsedAt: string | null
  useCount: number
}

export function sanitizeSubscriptionName(raw: unknown): string {
  if (typeof raw !== "string") return ""
  return (
    raw
      // biome-ignore lint/suspicious/noControlCharactersInRegex: stripping control characters is the point
      .replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, SUBSCRIPTION_NAME_MAX)
      .trim()
  )
}

export function sanitizeSubscriptionColor(raw: unknown, fallback = 0): number {
  return typeof raw === "number" &&
    Number.isInteger(raw) &&
    raw >= 0 &&
    raw < SUBSCRIPTION_COLOR_COUNT
    ? raw
    : fallback
}

export function sanitizeRefreshMinutes(
  raw: unknown,
  fallback = SUBSCRIPTION_DEFAULT_REFRESH,
): number {
  if (typeof raw !== "number" || !Number.isFinite(raw)) return fallback
  return Math.min(1440, Math.max(5, Math.round(raw)))
}

/** "calendar.google.com/…c.ics": enough to recognise an address, not enough to use it. */
export function maskedAddress(host: string, hint: string): string {
  return hint ? `${host}/…${hint}` : host
}
