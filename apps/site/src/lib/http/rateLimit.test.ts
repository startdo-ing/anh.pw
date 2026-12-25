import { describe, expect, test } from "bun:test"
import { createRateLimiter, retryAfterSeconds } from "./rateLimit"

describe("createRateLimiter", () => {
  test("allows up to max hits per window, then blocks", () => {
    const limiter = createRateLimiter({ max: 3, windowMs: 1000 })
    expect(limiter.hit("a", 0).allowed).toBe(true)
    expect(limiter.hit("a", 10).allowed).toBe(true)
    const third = limiter.hit("a", 20)
    expect(third.allowed).toBe(true)
    expect(third.remaining).toBe(0)
    const fourth = limiter.hit("a", 30)
    expect(fourth.allowed).toBe(false)
    expect(fourth.retryAfterMs).toBe(970)
    expect(retryAfterSeconds(fourth)).toBe("1")
  })

  test("keys are independent and windows reset", () => {
    const limiter = createRateLimiter({ max: 1, windowMs: 1000 })
    expect(limiter.hit("a", 0).allowed).toBe(true)
    expect(limiter.hit("a", 1).allowed).toBe(false)
    expect(limiter.hit("b", 1).allowed).toBe(true)
    expect(limiter.hit("a", 1000).allowed).toBe(true)
  })

  test("peek does not count and reset forgets a key", () => {
    const limiter = createRateLimiter({ max: 1, windowMs: 1000 })
    expect(limiter.peek("a", 0).allowed).toBe(true)
    expect(limiter.peek("a", 0).allowed).toBe(true)
    limiter.hit("a", 0)
    expect(limiter.peek("a", 1).allowed).toBe(false)
    limiter.reset("a")
    expect(limiter.hit("a", 2).allowed).toBe(true)
  })

  test("memory stays bounded under a flood of distinct keys", () => {
    const limiter = createRateLimiter({ max: 5, windowMs: 60_000, maxBuckets: 100 })
    for (let i = 0; i < 10_000; i++) limiter.hit(`ip-${i}`, i)
    expect(limiter.size).toBeLessThanOrEqual(100)
  })

  test("expired buckets are swept before live ones are evicted", () => {
    const limiter = createRateLimiter({ max: 1, windowMs: 100, maxBuckets: 3 })
    limiter.hit("old-1", 0)
    limiter.hit("old-2", 0)
    limiter.hit("live", 150)
    limiter.hit("new", 160)
    // "live" is still inside its window and must still be limited.
    expect(limiter.hit("live", 170).allowed).toBe(false)
  })
})
