import type { AiStreamEvent, AiStreamStage } from "./streamResponse"

export type { AiStreamStage } from "./streamResponse"

/** A refused AI action. `code` ("ai_consent", "locked_space"…) lets the UI offer the way out. */
export class AiActionError extends Error {
  readonly code: string | null
  constructor(message: string, code: string | null = null) {
    super(message)
    this.name = "AiActionError"
    this.code = code
  }
}

function friendlyHttpError(status: number, rawBody: string, fallback: string): string {
  if (status === 504) {
    return "The server timed out waiting for the AI response (504). Please try again."
  }
  if (status === 502 || status === 503) {
    return `The server is temporarily unavailable (${status}). Please try again.`
  }
  const trimmed = rawBody.trim()
  if (trimmed && !trimmed.startsWith("<")) {
    return trimmed
  }
  return fallback
}

/**
 * Parse an NDJSON stream of `AiStreamEvent`s from a `ReadableStream<Uint8Array>`,
 * forwarding stage updates and returning the final result payload.
 */
export async function consumeAiNdjsonStream<T extends Record<string, unknown>>(
  body: ReadableStream<Uint8Array>,
  options?: {
    onStage?: (stage: AiStreamStage) => void
    fallbackErrorMessage?: string
  },
): Promise<T & { ok: true }> {
  const fallback = options?.fallbackErrorMessage ?? "AI request failed."
  const reader = body.getReader()
  const decoder = new TextDecoder("utf-8")
  let buffer = ""
  let finalResult: (T & { ok: true }) | null = null

  const processLine = (line: string) => {
    const trimmed = line.trim()
    if (!trimmed) return
    const event = JSON.parse(trimmed) as AiStreamEvent<T>
    if (event.type === "stage") {
      options?.onStage?.(event.stage)
    } else if (event.type === "error") {
      throw new Error(event.error || fallback)
    } else if (event.type === "result") {
      const { type: _eventType, ...payload } = event
      finalResult = payload as T & { ok: true }
    }
  }

  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      if (!value) continue
      buffer += decoder.decode(value, { stream: true })
      let newlineIdx = buffer.indexOf("\n")
      while (newlineIdx !== -1) {
        const line = buffer.slice(0, newlineIdx)
        buffer = buffer.slice(newlineIdx + 1)
        processLine(line)
        newlineIdx = buffer.indexOf("\n")
      }
    }
    buffer += decoder.decode()
    if (buffer.trim()) {
      processLine(buffer)
    }
  } finally {
    reader.releaseLock()
  }

  if (!finalResult) {
    throw new Error(fallback)
  }

  return finalResult
}

/**
 * Call a dashboard AI endpoint using NDJSON keepalive streaming (falling back
 * cleanly to JSON or text error handling if an intermediary returns non-NDJSON).
 */
export async function fetchAiAction<T extends Record<string, unknown>>(
  url: string,
  payload: Record<string, unknown>,
  options?: {
    signal?: AbortSignal
    onStage?: (stage: AiStreamStage) => void
    fallbackErrorMessage?: string
  },
): Promise<T & { ok: true }> {
  const fallback = options?.fallbackErrorMessage ?? "AI request failed."
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/x-ndjson, application/json",
    },
    body: JSON.stringify(payload),
    signal: options?.signal,
  })

  const contentType = (res.headers.get("content-type") || "").toLowerCase()
  if (contentType.includes("application/x-ndjson") && res.body) {
    return await consumeAiNdjsonStream<T>(res.body, {
      onStage: options?.onStage,
      fallbackErrorMessage: fallback,
    })
  }

  const rawText = await res.text().catch(() => "")
  let parsed: (Partial<T> & { ok?: boolean; error?: string; code?: string }) | null = null
  if (rawText) {
    try {
      parsed = JSON.parse(rawText) as Partial<T> & { ok?: boolean; error?: string; code?: string }
    } catch {
      parsed = null
    }
  }

  if (!res.ok || !parsed || parsed.ok !== true) {
    const message = parsed?.error || friendlyHttpError(res.status, rawText, fallback)
    throw new AiActionError(message, typeof parsed?.code === "string" ? parsed.code : null)
  }

  return parsed as T & { ok: true }
}
