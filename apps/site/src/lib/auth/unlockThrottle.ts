import { getClientIp } from "../http/clientIp"
import { createRateLimiter, type RateLimitResult } from "../http/rateLimit"

/**
 * Throttle password guesses on protected posts and notes.
 *
 * Without it the unlock form accepted unlimited attempts: an online brute force
 * of short shared passwords, and — since every guess runs Argon2id (19 MiB) — a
 * cheap way to exhaust server memory and CPU.
 */

/** One visitor guessing at one item. */
const perClientPerItem = createRateLimiter({ max: 8, windowMs: 10 * 60 * 1000 })
/** Everyone guessing at one item (distributed guessing). */
const perItem = createRateLimiter({ max: 60, windowMs: 60 * 60 * 1000 })

export interface UnlockAttempt {
  allowed: boolean
  retryAfterMs: number
  /** Call after a correct password so the visitor's own counter is cleared. */
  succeeded(): void
}

/** Count one unlock attempt for `itemId` from this request. */
export function registerUnlockAttempt(
  request: Request,
  itemId: string,
  clientAddress?: string | null,
  now = Date.now(),
): UnlockAttempt {
  const clientKey = `${itemId}|${getClientIp(request, clientAddress)}`
  const client: RateLimitResult = perClientPerItem.hit(clientKey, now)
  const item: RateLimitResult = client.allowed ? perItem.hit(itemId, now) : client
  const blocked = !client.allowed ? client : !item.allowed ? item : null

  return {
    allowed: blocked === null,
    retryAfterMs: blocked?.retryAfterMs ?? 0,
    succeeded() {
      perClientPerItem.reset(clientKey)
    },
  }
}

/** Minutes to show in the "try again in N minutes" message (at least 1). */
export function retryAfterMinutes(retryAfterMs: number): number {
  return Math.max(1, Math.ceil(retryAfterMs / 60_000))
}

/** Cookie options for a successful unlock. */
export function unlockCookieOptions() {
  return {
    path: "/",
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    maxAge: 24 * 60 * 60,
  }
}
