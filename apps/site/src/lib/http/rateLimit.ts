/**
 * Small in-memory fixed-window rate limiter (single-process deployments).
 *
 * Bounded: expired buckets are swept when the map is full, and the oldest bucket
 * is evicted if it is still full afterwards, so a flood of distinct keys cannot
 * grow memory without limit.
 */
export interface RateLimitOptions {
  /** Maximum hits per window for one key. */
  max: number
  windowMs: number
  /** Upper bound on tracked keys. */
  maxBuckets?: number
}

export interface RateLimitResult {
  allowed: boolean
  remaining: number
  /** Milliseconds until the current window resets. */
  retryAfterMs: number
}

export interface RateLimiter {
  /** Count one hit for `key` and report whether it is within the limit. */
  hit(key: string, now?: number): RateLimitResult
  /** Report without counting. */
  peek(key: string, now?: number): RateLimitResult
  /** Forget a key (e.g. after a successful password attempt). */
  reset(key: string): void
  readonly size: number
}

export function createRateLimiter(options: RateLimitOptions): RateLimiter {
  const { max, windowMs } = options
  const maxBuckets = options.maxBuckets ?? 5_000
  const buckets = new Map<string, { count: number; resetAt: number }>()

  function sweep(now: number) {
    if (buckets.size < maxBuckets) return
    for (const [key, bucket] of buckets) {
      if (bucket.resetAt <= now) buckets.delete(key)
    }
    while (buckets.size >= maxBuckets) {
      const oldest = buckets.keys().next().value
      if (oldest === undefined) break
      buckets.delete(oldest)
    }
  }

  function describe(
    bucket: { count: number; resetAt: number } | undefined,
    now: number,
  ): RateLimitResult {
    if (!bucket || bucket.resetAt <= now) {
      return { allowed: true, remaining: max, retryAfterMs: 0 }
    }
    return {
      allowed: bucket.count < max,
      remaining: Math.max(0, max - bucket.count),
      retryAfterMs: bucket.resetAt - now,
    }
  }

  return {
    hit(key, now = Date.now()) {
      const existing = buckets.get(key)
      if (!existing || existing.resetAt <= now) {
        sweep(now)
        buckets.set(key, { count: 1, resetAt: now + windowMs })
        return { allowed: true, remaining: max - 1, retryAfterMs: windowMs }
      }
      if (existing.count >= max) {
        return { allowed: false, remaining: 0, retryAfterMs: existing.resetAt - now }
      }
      existing.count += 1
      return {
        allowed: true,
        remaining: max - existing.count,
        retryAfterMs: existing.resetAt - now,
      }
    },
    peek(key, now = Date.now()) {
      return describe(buckets.get(key), now)
    },
    reset(key) {
      buckets.delete(key)
    },
    get size() {
      return buckets.size
    },
  }
}

/** `Retry-After` header value (whole seconds, at least 1). */
export function retryAfterSeconds(result: RateLimitResult): string {
  return String(Math.max(1, Math.ceil(result.retryAfterMs / 1000)))
}
