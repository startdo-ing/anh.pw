/**
 * Shared pieces for the owner-only JSON APIs under /api/notes/*.
 * The middleware already requires a signed-in admin for that prefix and blocks
 * cross-site writes; every route still checks `locals.isAdmin` itself.
 */
import { createRateLimiter, type RateLimiter, retryAfterSeconds } from "../http/rateLimit"
import { jsonError } from "./jsonResponse"

export function unauthorized(): Response {
  return jsonError("Unauthorized", { status: 401 })
}

/** A limiter for one route. The app has a single owner, so one shared bucket is enough. */
export function createOwnerRateLimiter(max: number, windowMs = 60_000): RateLimiter {
  return createRateLimiter({ max, windowMs, maxBuckets: 8 })
}

/** Counts a hit; returns a 429 response when the limit is exceeded, else `null`. */
export function rateLimitResponse(limiter: RateLimiter, key = "owner"): Response | null {
  const result = limiter.hit(key)
  if (result.allowed) return null
  return jsonError("Too many requests. Try again shortly.", {
    status: 429,
    headers: { "Retry-After": retryAfterSeconds(result) },
  })
}

export type JsonBodyResult = { ok: true; value: unknown } | { ok: false; response: Response }

/** Reads a JSON body with a size cap. An empty body parses as `{}`. */
export async function readJsonBody(request: Request, maxBytes = 32_768): Promise<JsonBodyResult> {
  const declared = Number(request.headers.get("content-length") ?? "0")
  if (Number.isFinite(declared) && declared > maxBytes) {
    return { ok: false, response: jsonError("Request body is too large.", { status: 413 }) }
  }
  let text: string
  try {
    text = await request.text()
  } catch {
    return { ok: false, response: jsonError("Could not read the request body.") }
  }
  if (new TextEncoder().encode(text).length > maxBytes) {
    return { ok: false, response: jsonError("Request body is too large.", { status: 413 }) }
  }
  if (!text.trim()) return { ok: true, value: {} }
  try {
    return { ok: true, value: JSON.parse(text) }
  } catch {
    return { ok: false, response: jsonError("Request body is not valid JSON.") }
  }
}

export function asObject(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

/** Clamped integer from a query parameter. */
export function intParam(
  value: string | null,
  options: { min: number; max: number; fallback: number },
): number {
  if (value === null || !/^-?\d+$/.test(value.trim())) return options.fallback
  return Math.min(options.max, Math.max(options.min, Number(value)))
}
