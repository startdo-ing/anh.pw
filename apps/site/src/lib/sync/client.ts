/** Browser calls for calendar sync. Every function resolves; none throws. */
import { offlineFetch } from "../offline/client"
import type { ProjectedScheduleOccurrence } from "../relationships/scheduleResolver"
import type {
  ExternalCalendarRef,
  ExternalEventsResponse,
  ExternalOccurrence,
  FeedStatusDto,
  SubscriptionDto,
  SubscriptionErrorCode,
} from "./model"

export type ApiResult<T> = ({ ok: true } & T) | { ok: false; error: string; status: number }

export type RefreshResult =
  | { ok: true; status: "ok"; events: number; removed: number; truncated: boolean }
  | { ok: true; status: "not_modified" }
  | { ok: false; code: SubscriptionErrorCode | "not_found"; httpStatus: number | null }

async function call<T>(url: string, init?: RequestInit): Promise<ApiResult<T>> {
  try {
    const res = await fetch(url, {
      ...init,
      headers: {
        Accept: "application/json",
        ...(init?.body ? { "Content-Type": "application/json" } : {}),
      },
    })
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>
    if (!res.ok || data.ok === false) {
      return {
        ok: false,
        error: typeof data.message === "string" ? data.message : "",
        status: res.status,
      }
    }
    return { ...(data as T), ok: true }
  } catch {
    return { ok: false, error: "", status: 0 }
  }
}

export function fetchSubscriptions() {
  return call<{ subscriptions: SubscriptionDto[] }>("/api/notes/sync/subscriptions")
}

export function addSubscription(input: {
  name: string
  url: string
  color: number
  refreshMinutes: number
}) {
  return call<{ subscription: SubscriptionDto; refresh: RefreshResult }>(
    "/api/notes/sync/subscriptions",
    { method: "POST", body: JSON.stringify(input) },
  )
}

export function patchSubscription(
  id: string,
  patch: Partial<
    Pick<SubscriptionDto, "name" | "color" | "enabled" | "showInCalendar" | "refreshMinutes">
  >,
) {
  return call<{ subscription: SubscriptionDto }>(
    `/api/notes/sync/subscriptions/${encodeURIComponent(id)}`,
    { method: "PATCH", body: JSON.stringify(patch) },
  )
}

export function removeSubscription(id: string) {
  return call<object>(`/api/notes/sync/subscriptions/${encodeURIComponent(id)}`, {
    method: "DELETE",
  })
}

export function refreshSubscriptionNow(id: string) {
  return call<{ subscription: SubscriptionDto | null; refresh: RefreshResult }>(
    `/api/notes/sync/subscriptions/${encodeURIComponent(id)}/refresh`,
    { method: "POST" },
  )
}

export function fetchFeedStatus() {
  return call<{ feed: FeedStatusDto }>("/api/notes/sync/feed")
}

/** Creates or replaces the feed address. `path` is shown once and cannot be read again. */
export function rotateFeed() {
  return call<{ feed: FeedStatusDto; path: string }>("/api/notes/sync/feed", { method: "POST" })
}

export function revokeFeed() {
  return call<{ feed: FeedStatusDto }>("/api/notes/sync/feed", { method: "DELETE" })
}

export interface ExternalEventsData {
  enabled: boolean
  calendars: ExternalCalendarRef[]
  occurrences: ExternalOccurrence[]
  /** The call failed: an empty list then says nothing about the calendars. */
  failed?: boolean
}

const FAILED: ExternalEventsData = { enabled: false, calendars: [], occurrences: [], failed: true }

/** External events between two days (inclusive). Empty when sync is off or the call fails (`failed`). */
export async function fetchExternalEvents(
  fromDateStr: string,
  toDateStr: string,
  signal?: AbortSignal,
): Promise<ExternalEventsData> {
  try {
    const res = await offlineFetch(
      `/api/notes/sync/events?from=${encodeURIComponent(fromDateStr)}&to=${encodeURIComponent(toDateStr)}`,
      { headers: { Accept: "application/json" }, signal },
    )
    if (!res.ok) return FAILED
    const data = (await res.json()) as Partial<ExternalEventsResponse>
    return {
      enabled: data.enabled === true,
      calendars: Array.isArray(data.calendars) ? data.calendars : [],
      occurrences: Array.isArray(data.occurrences) ? data.occurrences : [],
    }
  } catch {
    return FAILED
  }
}

/**
 * External events for lists that only know the plain occurrence shape (the
 * "coming up" lists): the calendar's name is added to the title, since those
 * lists have no place for a badge. They stay read-only there: no schedule item
 * and no person to open.
 */
export async function fetchUpcomingExternalOccurrences(
  fromDateStr: string,
  toDateStr: string,
): Promise<ProjectedScheduleOccurrence[]> {
  const data = await fetchExternalEvents(fromDateStr, toDateStr)
  return data.occurrences.map((occurrence) => ({
    ...occurrence,
    title: `${occurrence.title || "—"} · ${occurrence.external.calendarName}`,
  }))
}

/** Own and external occurrences in one list, in the order the calendar uses. */
export function mergeOccurrences(
  own: readonly ProjectedScheduleOccurrence[],
  external: readonly ProjectedScheduleOccurrence[],
): ProjectedScheduleOccurrence[] {
  if (external.length === 0) return own as ProjectedScheduleOccurrence[]
  return [...own, ...external].sort((a, b) => {
    if (a.occurrenceDateStr !== b.occurrenceDateStr) {
      return a.occurrenceDateStr.localeCompare(b.occurrenceDateStr)
    }
    if (a.isAllDay !== b.isAllDay) return a.isAllDay ? -1 : 1
    if (a.startTime && b.startTime && a.startTime !== b.startTime) {
      return a.startTime.localeCompare(b.startTime)
    }
    return a.title.localeCompare(b.title)
  })
}
