/** Browser calls to the Inbox and capture API. Every function resolves; none throws. */
import type { CaptureStatus } from "../capture/status"
import { offlineFetch } from "../offline/client"
import type { FilingDecision } from "./decision"
import type { FilingResult } from "./filing"
import type { InboxItemDto, InboxListing } from "./service"
import type { InboxSuggestion } from "./triage"

export type { CaptureStatus, FilingResult, InboxItemDto, InboxListing }

export type InboxListResponse = InboxListing & { status: CaptureStatus }

export type ApiResult<T> =
  | ({ ok: true } & T)
  | { ok: false; status: number; code: string; message: string }

async function request<T>(url: string, init?: RequestInit): Promise<ApiResult<T>> {
  try {
    const response = await offlineFetch(url, {
      credentials: "same-origin",
      ...init,
      headers: { Accept: "application/json", ...(init?.headers ?? {}) },
    })
    const data = (await response.json().catch(() => null)) as Record<string, unknown> | null
    if (!response.ok || !data || data.ok === false) {
      return {
        ok: false,
        status: response.status,
        code: typeof data?.code === "string" ? data.code : "",
        message: typeof data?.message === "string" ? data.message : "",
      }
    }
    return { ...(data as T), ok: true }
  } catch {
    return { ok: false, status: 0, code: "network", message: "" }
  }
}

function postJson<T>(url: string, body: unknown): Promise<ApiResult<T>> {
  return request<T>(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })
}

export function fetchInbox(options: { source: string; q: string; limit: number }) {
  const search = new URLSearchParams({ limit: String(options.limit) })
  if (options.source && options.source !== "all") search.set("source", options.source)
  if (options.q) search.set("q", options.q)
  return request<InboxListResponse>(`/api/notes/inbox?${search.toString()}`)
}

export function addInboxNote(text: string) {
  return postJson<{ item: InboxItemDto; inInbox: boolean; actionId: string }>("/api/notes/inbox", {
    text,
  })
}

export function fileInboxItems(items: { id: string; decision: FilingDecision }[]) {
  return postJson<{ results: FilingResult[] }>("/api/notes/inbox/file", { items })
}

export function trashInboxItems(ids: string[]) {
  return postJson<{ results: FilingResult[] }>("/api/notes/inbox/trash", { ids })
}

export function undoInbox(actionIds: string[]) {
  return postJson<Record<string, never>>("/api/notes/inbox/undo", { actionIds })
}

export function askAiSuggestion(id: string) {
  return postJson<{ id: string; suggestion: InboxSuggestion }>("/api/notes/inbox/suggest", { id })
}

export interface MediaCaptureResponse {
  item: InboxItemDto
  inInbox: boolean
  actionId: string
  transcript?: "done" | "off" | "limited" | "failed"
  stored?: boolean
  ocr?: string
}

export function uploadCapture(kind: "voice" | "photo", file: Blob, filename: string, note = "") {
  const form = new FormData()
  form.append("file", file, filename)
  if (note.trim()) form.append("note", note.trim())
  return request<MediaCaptureResponse>(`/api/notes/capture/${kind}`, { method: "POST", body: form })
}

export function fetchCaptureStatus() {
  return request<{ status: CaptureStatus }>("/api/notes/capture/status")
}
