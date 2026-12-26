/**
 * The queue of writes made offline: what may be queued, and how it is sent.
 * Pure apart from the store and `fetch` it is given, so the page and the
 * service worker run the same code.
 */

import { extractMemoTasks } from "../notes/taskList"
import type { OfflineStore } from "./store"
import {
  cleanTaskStatusPatch,
  IDEMPOTENCY_HEADER,
  type NewOutboxItem,
  OFFLINE_LIMITS,
  type OfflineSnapshot,
  type OutboxItem,
  type OutboxKind,
} from "./types"

export type QueueRefusal =
  /** Not one of the writes that work offline. */
  | "unsupported"
  /** The Space is locked, or not known to this device. */
  | "space"
  /** The note is not part of the offline copy. */
  | "not_in_copy"
  /** A password would have to be stored. */
  | "protected"
  | "too_large"

export type QueueDecision = { ok: true; item: NewOutboxItem } | { ok: false; reason: QueueRefusal }

const NOTE_PATH_RE = /^\/api\/notes\/([0-9a-f-]{36})$/i
const CHECKIN_PATH_RE = /^\/api\/notes\/habits\/([0-9a-f-]{36})\/checkins$/i
const LABEL_LENGTH = 120

function labelOf(text: string): string {
  const line = text.split("\n").find((part) => part.trim()) ?? ""
  return line
    .replace(/^[\s#>*+-]+/, "")
    .replace(/^\[[ xX]\]\s*/, "")
    .trim()
    .slice(0, LABEL_LENGTH)
}

/** Which kind of queueable write a request is, or null. Looks at the shape only. */
export function classifyWrite(
  method: string,
  pathname: string,
  body: Record<string, unknown>,
): OutboxKind | null {
  if (method === "POST" && pathname === "/api/notes") {
    return typeof body.content === "string" ? "note.create" : null
  }
  if (method === "POST" && pathname === "/api/notes/inbox") {
    return typeof body.text === "string" ? "inbox.create" : null
  }
  if (method === "PUT" && CHECKIN_PATH_RE.test(pathname)) return "habit.checkin"
  if (method === "PATCH" && NOTE_PATH_RE.test(pathname)) {
    if (typeof body.taskIndex === "number" && typeof body.taskCompleted === "boolean") {
      return "task.toggle"
    }
    if (body.taskPatch !== undefined && cleanTaskStatusPatch(body.taskPatch)) return "task.status"
  }
  return null
}

/**
 * Turns a request into a queued write, or says why it cannot wait.
 * `snapshot` must already include the writes queued before this one. A note
 * that is not in it could be in a locked Space, so it is refused: queued
 * writes are stored on the device.
 */
export function planQueuedWrite(
  request: { id: string; method: string; pathname: string; body: Record<string, unknown> },
  snapshot: OfflineSnapshot | null,
  now: number = Date.now(),
): QueueDecision {
  const { id, method, pathname, body } = request
  const kind = classifyWrite(method, pathname, body)
  if (!kind) return { ok: false, reason: "unsupported" }

  let label = ""
  let stored: Record<string, unknown> = body
  const writtenAt = new Date(now).toISOString()

  if (kind === "note.create") {
    if (body.visibility === "protected" || body.password) return { ok: false, reason: "protected" }
    const space = typeof body.space === "string" ? body.space.trim() : ""
    if (space && !snapshot?.spaces.includes(space)) return { ok: false, reason: "space" }
    label = labelOf(String(body.content))
    stored = { ...body, writtenAt }
  } else if (kind === "inbox.create") {
    label = labelOf(String(body.text))
    stored = { text: body.text, writtenAt }
  } else if (kind === "habit.checkin") {
    const habitId = CHECKIN_PATH_RE.exec(pathname)?.[1]
    label = snapshot?.habits.find((habit) => habit.id === habitId)?.name ?? ""
    stored = { dateKey: body.dateKey, count: body.count }
  } else {
    const memoId = NOTE_PATH_RE.exec(pathname)?.[1]
    const memo = snapshot?.notes.find((note) => note.id === memoId)
    if (!memo) return { ok: false, reason: "not_in_copy" }
    if (kind === "task.toggle") {
      const task = extractMemoTasks(memo.content)[body.taskIndex as number]
      if (!task) return { ok: false, reason: "not_in_copy" }
      label = labelOf(task.text)
      stored = { taskIndex: task.index, taskCompleted: body.taskCompleted, taskText: task.text }
    } else {
      label = labelOf(memo.content)
      stored = { taskPatch: cleanTaskStatusPatch(body.taskPatch) }
    }
  }

  if (JSON.stringify(stored).length > OFFLINE_LIMITS.outboxBodyBytes) {
    return { ok: false, reason: "too_large" }
  }
  return {
    ok: true,
    item: {
      id,
      kind,
      url: pathname,
      method: method as NewOutboxItem["method"],
      body: stored,
      label,
      createdAt: now,
      attempts: 0,
      nextAttemptAt: 0,
      state: "waiting",
      error: "",
    },
  }
}

// ─── Sending ─────────────────────────────────────────────────────────────────

const BASE_DELAY_MS = 2_000
const MAX_DELAY_MS = 5 * 60_000
/** A server that keeps failing on one write must not hold up the others for ever. */
export const MAX_SERVER_FAILURES = 6
const REQUEST_TIMEOUT_MS = 20_000

/** 2 s, 4 s, 8 s … up to five minutes, plus up to 20 % so tabs do not march in step. */
export function backoffDelay(attempts: number, random: number = Math.random()): number {
  const base = Math.min(MAX_DELAY_MS, BASE_DELAY_MS * 2 ** Math.max(0, attempts - 1))
  return Math.round(base * (1 + 0.2 * random))
}

/** A fetch answer that means "you are not signed in": the API redirects to the login page. */
export function isSessionLost(response: Response): boolean {
  return response.type === "opaqueredirect" || response.status === 401
}

export interface FlushResult {
  sent: number
  /** Why it stopped: everything handled, nothing reachable, waiting for a retry, signed out. */
  stopped: "done" | "network" | "backoff" | "session"
}

export interface FlushOptions {
  store: OfflineStore
  fetcher: (url: string, init: RequestInit) => Promise<Response>
  now?: () => number
  random?: () => number
  /** "Try now": ignore the waiting time. */
  force?: boolean
}

/**
 * Sends the queue in order. A write that may still succeed (no connection, a
 * server error, "too many requests") stops the run, so later writes never
 * overtake it. A write the server refuses is marked failed and skipped.
 */
export async function flushOutbox(options: FlushOptions): Promise<FlushResult> {
  const { store, fetcher, now = Date.now, random = Math.random, force = false } = options
  let sent = 0
  const tried = new Set<string>()

  while (true) {
    const item = (await store.listOutbox())
      .sort((a, b) => a.seq - b.seq)
      .find((entry) => entry.state === "waiting" && !tried.has(entry.id))
    if (!item) return { sent, stopped: "done" }
    if (!force && item.nextAttemptAt > now()) return { sent, stopped: "backoff" }
    tried.add(item.id)

    const retryLater = async (countsAsFailure: boolean, retryAfterMs = 0) => {
      const attempts = item.attempts + 1
      const givenUp = countsAsFailure && attempts >= MAX_SERVER_FAILURES
      await store.updateOutbox({
        ...item,
        attempts,
        nextAttemptAt: now() + Math.max(retryAfterMs, backoffDelay(attempts, random())),
        state: givenUp ? "failed" : "waiting",
      })
      return givenUp
    }

    let response: Response
    try {
      response = await fetcher(item.url, {
        method: item.method,
        headers: { "Content-Type": "application/json", [IDEMPOTENCY_HEADER]: item.id },
        body: JSON.stringify(item.body),
        credentials: "same-origin",
        redirect: "manual",
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      })
    } catch {
      await retryLater(false)
      return { sent, stopped: "network" }
    }

    if (response.ok) {
      await store.removeOutbox(item.id)
      sent += 1
      continue
    }
    if (isSessionLost(response)) return { sent, stopped: "session" }

    const answer = (await response.json().catch(() => null)) as {
      code?: unknown
      message?: unknown
    } | null
    const busy =
      response.status === 429 || (response.status === 409 && answer?.code === "in_progress")
    if (busy || response.status === 408 || response.status >= 500) {
      const seconds = Number(response.headers.get("Retry-After"))
      const retryAfterMs = Number.isFinite(seconds) ? Math.min(seconds * 1000, MAX_DELAY_MS) : 0
      if (await retryLater(!busy, retryAfterMs)) continue
      return { sent, stopped: "backoff" }
    }
    await store.updateOutbox({
      ...item,
      attempts: item.attempts + 1,
      state: "failed",
      error: typeof answer?.message === "string" ? answer.message.slice(0, 300) : "",
    })
  }
}

/** Puts a failed write back in line. Its key stays, so it still cannot be written twice. */
export function retried(item: OutboxItem): OutboxItem {
  return { ...item, state: "waiting", attempts: 0, nextAttemptAt: 0, error: "" }
}
