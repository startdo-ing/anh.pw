/**
 * Browser client for the assistant's API. Every function resolves (never
 * throws) with `{ ok: true, … }` or `{ ok: false, status, message }`.
 */
import type {
  AssistantErrorCode,
  AssistantStatusDto,
  AssistantStreamEvent,
  ConversationDto,
  MemoryDto,
  ProposalDto,
  ThreadActionDto,
  ThreadTurnDto,
} from "./types"

export type ApiFailure = { ok: false; status: number; message: string; code?: string }
export type ApiResult<T> = ({ ok: true } & T) | ApiFailure

const BASE = "/api/notes/assistant"

async function request<T>(
  path: string,
  init: { method?: string; body?: unknown; signal?: AbortSignal } = {},
): Promise<ApiResult<T>> {
  try {
    const res = await fetch(path, {
      method: init.method ?? "GET",
      headers: {
        Accept: "application/json",
        ...(init.body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      signal: init.signal,
    })
    const data = (await res.json().catch(() => null)) as
      | (Record<string, unknown> & { ok?: boolean; message?: string; code?: string })
      | null
    if (!res.ok || !data || data.ok !== true) {
      return {
        ok: false,
        status: res.status,
        message: typeof data?.message === "string" ? data.message : "",
        code: typeof data?.code === "string" ? data.code : undefined,
        ...(data ?? {}),
      } as ApiFailure
    }
    return data as unknown as ApiResult<T>
  } catch {
    return { ok: false, status: 0, message: "" }
  }
}

export const assistantApi = {
  status: () => request<{ status: AssistantStatusDto }>(`${BASE}/status`),

  listConversations: (offset = 0) =>
    request<{ conversations: ConversationDto[]; total: number }>(
      `${BASE}/conversations?limit=50&offset=${Math.max(0, Math.round(offset))}`,
    ),
  createConversation: () =>
    request<{ conversation: ConversationDto }>(`${BASE}/conversations`, {
      method: "POST",
      body: {},
    }),
  getThread: (id: string, signal?: AbortSignal) =>
    request<{ conversation: ConversationDto; turns: ThreadTurnDto[] }>(
      `${BASE}/conversations/${encodeURIComponent(id)}`,
      { signal },
    ),
  renameConversation: (id: string, title: string) =>
    request<{ conversation: ConversationDto }>(`${BASE}/conversations/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: { title },
    }),
  deleteConversation: (id: string) =>
    request<Record<never, never>>(`${BASE}/conversations/${encodeURIComponent(id)}`, {
      method: "DELETE",
    }),
  deleteAllConversations: () =>
    request<{ deleted: number }>(`${BASE}/conversations`, {
      method: "DELETE",
      body: { confirm: "all" },
    }),

  confirmProposal: (id: string) =>
    request<{ proposal: ProposalDto; action: ThreadActionDto | null }>(
      `${BASE}/proposals/${encodeURIComponent(id)}/confirm`,
      { method: "POST" },
    ),
  declineProposal: (id: string) =>
    request<{ proposal: ProposalDto }>(`${BASE}/proposals/${encodeURIComponent(id)}/decline`, {
      method: "POST",
    }),
  /** The shared undo endpoint of the action log. */
  undoAction: (id: string) =>
    request<{ action: ThreadActionDto }>(`/api/notes/actions/${encodeURIComponent(id)}/undo`, {
      method: "POST",
    }),

  listMemories: () =>
    request<{ memories: MemoryDto[]; limit: number; maxLength: number }>(`${BASE}/memories`),
  createMemory: (text: string) =>
    request<{ memory: MemoryDto }>(`${BASE}/memories`, { method: "POST", body: { text } }),
  updateMemory: (id: string, patch: { text?: string; enabled?: boolean }) =>
    request<{ memory: MemoryDto }>(`${BASE}/memories/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: patch,
    }),
  deleteMemory: (id: string) =>
    request<Record<never, never>>(`${BASE}/memories/${encodeURIComponent(id)}`, {
      method: "DELETE",
    }),
}

export type SendOutcome =
  | { ok: true; turn: ThreadTurnDto | null; conversation: ConversationDto; stopped: boolean }
  | {
      ok: false
      code: AssistantErrorCode | "network" | "aborted"
      retryAfterSeconds?: number
      turn?: ThreadTurnDto | null
      conversation?: ConversationDto
    }

/**
 * Sends one message and reads the NDJSON stream of the turn. `onEvent` gets the
 * progress events (`stage`, `tool`). Aborting `signal` stops the turn on the server.
 */
export async function sendAssistantMessage(
  conversationId: string,
  text: string,
  locale: string,
  options: { signal?: AbortSignal; onEvent?: (event: AssistantStreamEvent) => void } = {},
): Promise<SendOutcome> {
  let res: Response
  try {
    res = await fetch(`${BASE}/conversations/${encodeURIComponent(conversationId)}/messages`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/x-ndjson" },
      body: JSON.stringify({ text, locale }),
      signal: options.signal,
    })
  } catch {
    return { ok: false, code: options.signal?.aborted ? "aborted" : "network" }
  }

  const contentType = (res.headers.get("content-type") ?? "").toLowerCase()
  if (!contentType.includes("application/x-ndjson") || !res.body) {
    if (res.status === 429) {
      const retry = Number(res.headers.get("retry-after") ?? "")
      return {
        ok: false,
        code: "rate_limited",
        ...(Number.isFinite(retry) && retry > 0 ? { retryAfterSeconds: retry } : {}),
      }
    }
    if (res.status === 404) return { ok: false, code: "not_found" }
    if (res.status === 400 || res.status === 413) return { ok: false, code: "invalid" }
    return { ok: false, code: "failed" }
  }

  const reader = res.body.getReader()
  const decoder = new TextDecoder("utf-8")
  let buffer = ""
  let outcome: SendOutcome | null = null
  const handle = (line: string) => {
    if (!line.trim()) return
    let event: AssistantStreamEvent
    try {
      event = JSON.parse(line) as AssistantStreamEvent
    } catch {
      return
    }
    if (event.type === "result") {
      outcome = {
        ok: true,
        turn: event.turn,
        conversation: event.conversation,
        stopped: event.stopped,
      }
    } else if (event.type === "error") {
      outcome = {
        ok: false,
        code: event.code,
        retryAfterSeconds: event.retryAfterSeconds,
        turn: event.turn,
        conversation: event.conversation,
      }
    } else {
      options.onEvent?.(event)
    }
  }
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      let newline = buffer.indexOf("\n")
      while (newline !== -1) {
        handle(buffer.slice(0, newline))
        buffer = buffer.slice(newline + 1)
        newline = buffer.indexOf("\n")
      }
    }
    handle(buffer + decoder.decode())
  } catch {
    return { ok: false, code: options.signal?.aborted ? "aborted" : "network" }
  }
  return outcome ?? { ok: false, code: options.signal?.aborted ? "aborted" : "network" }
}
