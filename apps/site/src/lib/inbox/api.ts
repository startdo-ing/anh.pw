/** Small pieces the Inbox and capture routes share. */
import { AiProviderError } from "../ai/client"
import { AiConsentError, AiRateLimitError } from "../ai/guard"
import { jsonError } from "../api/jsonResponse"

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Distinct, valid ids from a request body, capped. */
export function readIdList(raw: unknown, max: number): string[] {
  if (!Array.isArray(raw)) return []
  const out: string[] = []
  for (const entry of raw) {
    if (typeof entry !== "string" || !UUID_RE.test(entry)) continue
    const id = entry.toLowerCase()
    if (!out.includes(id)) out.push(id)
    if (out.length >= max) break
  }
  return out
}

/**
 * A response for a failed AI call that says what to do next and never leaks the
 * provider's own message. `code` lets the UI pick translated copy.
 */
export function aiErrorResponse(error: unknown): Response {
  const body = (code: string, message: string, status: number, headers?: Record<string, string>) =>
    Response.json(
      { ok: false, code, message },
      { status, headers: { "Cache-Control": "private, no-store", ...headers } },
    )
  if (error instanceof AiConsentError) {
    return body("ai_consent", "Allow AI to read private notes in settings first.", 403)
  }
  if (error instanceof AiRateLimitError) {
    return body("ai_rate_limit", "Too many AI requests. Try again in a few minutes.", 429, {
      "Retry-After": String(Math.max(1, Math.ceil(error.retryAfterMs / 1000))),
    })
  }
  if (error instanceof AiProviderError) {
    if (error.kind === "not_configured") {
      return body("ai_not_configured", "The AI provider is not configured.", 503)
    }
    return body("ai_failed", "The AI provider did not answer. Try again later.", 502)
  }
  console.error("[Inbox] unexpected AI error:", error)
  return jsonError("Something went wrong.", { status: 500 })
}
