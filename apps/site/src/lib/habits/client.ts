/**
 * Browser calls to the habits API. Also exports the small JSON request helper
 * the Money and vault views use.
 */

import { offlineFetch } from "../offline/client"
import type { HabitDayItem, HabitInput, HabitSummary } from "./habits"

export type ApiResult<T> =
  | { ok: true; data: T }
  | { ok: false; status: number; message: string; code: string | null }

/** A JSON request that never throws; a network failure comes back as status 0. */
export async function lifeRequest<T>(url: string, init: RequestInit = {}): Promise<ApiResult<T>> {
  let response: Response
  try {
    response = await offlineFetch(url, {
      ...init,
      headers: { Accept: "application/json", ...init.headers },
    })
  } catch {
    return { ok: false, status: 0, message: "", code: null }
  }
  let body: Record<string, unknown> = {}
  try {
    const parsed: unknown = await response.json()
    if (parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)) {
      body = parsed as Record<string, unknown>
    }
  } catch {
    // Not JSON: handled as a failure below unless the status says otherwise.
  }
  if (!response.ok || body.ok === false) {
    return {
      ok: false,
      status: response.status,
      message: typeof body.message === "string" ? body.message : "",
      code: typeof body.code === "string" ? body.code : null,
    }
  }
  return { ok: true, data: body as T }
}

function json(method: string, body: unknown): RequestInit {
  return { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }
}

export function fetchHabits(includeArchived: boolean) {
  return lifeRequest<{ todayKey: string; habits: HabitSummary[] }>(
    `/api/notes/habits${includeArchived ? "?archived=1" : ""}`,
  )
}

export function fetchHabitsToday() {
  return lifeRequest<{ todayKey: string; enabled: boolean; habits: HabitDayItem[] }>(
    "/api/notes/habits/today",
  )
}

export function createHabitRequest(input: HabitInput) {
  return lifeRequest<{ habit: HabitSummary }>("/api/notes/habits", json("POST", input))
}

export function updateHabitRequest(id: string, input: HabitInput) {
  return lifeRequest<{ habit: HabitSummary }>(`/api/notes/habits/${id}`, json("PUT", input))
}

export function archiveHabitRequest(id: string, archived: boolean) {
  return lifeRequest<{ habit: HabitSummary }>(`/api/notes/habits/${id}`, json("PUT", { archived }))
}

export function deleteHabitRequest(id: string) {
  return lifeRequest<Record<string, never>>(`/api/notes/habits/${id}`, { method: "DELETE" })
}

export function setCheckinRequest(id: string, dateKey: string, count: number) {
  return lifeRequest<{ todayKey: string; habit: HabitSummary }>(
    `/api/notes/habits/${id}/checkins`,
    json("PUT", { dateKey, count }),
  )
}
