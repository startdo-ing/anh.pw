import { describe, expect, test } from "bun:test"
import { registerUnlockAttempt, retryAfterMinutes } from "./unlockThrottle"

function from(ip: string): Request {
  return new Request("https://anh.pw/notes/x", {
    method: "POST",
    headers: { "x-forwarded-for": ip },
  })
}

describe("unlock throttle", () => {
  test("blocks a visitor after 8 wrong guesses on one item", () => {
    const item = `item-${crypto.randomUUID()}`
    const now = 1_000_000
    for (let i = 0; i < 8; i++) {
      expect(registerUnlockAttempt(from("203.0.113.10"), item, null, now + i).allowed).toBe(true)
    }
    const blocked = registerUnlockAttempt(from("203.0.113.10"), item, null, now + 10)
    expect(blocked.allowed).toBe(false)
    expect(retryAfterMinutes(blocked.retryAfterMs)).toBe(10)
    // Another visitor and another item are unaffected.
    expect(registerUnlockAttempt(from("203.0.113.11"), item, null, now + 10).allowed).toBe(true)
    expect(
      registerUnlockAttempt(from("203.0.113.10"), `item-${crypto.randomUUID()}`, null, now + 10)
        .allowed,
    ).toBe(true)
  })

  test("a spoofed CF-Connecting-IP header does not buy more guesses", () => {
    const item = `item-${crypto.randomUUID()}`
    const now = 2_000_000
    let allowed = 0
    for (let i = 0; i < 20; i++) {
      const request = new Request("https://anh.pw/notes/x", {
        method: "POST",
        headers: { "x-forwarded-for": "203.0.113.20", "cf-connecting-ip": `10.0.0.${i}` },
      })
      if (registerUnlockAttempt(request, item, null, now + i).allowed) allowed += 1
    }
    expect(allowed).toBe(8)
  })

  test("a correct password clears the visitor's counter", () => {
    const item = `item-${crypto.randomUUID()}`
    const now = 3_000_000
    for (let i = 0; i < 7; i++) registerUnlockAttempt(from("203.0.113.30"), item, null, now + i)
    registerUnlockAttempt(from("203.0.113.30"), item, null, now + 8).succeeded()
    for (let i = 0; i < 8; i++) {
      expect(registerUnlockAttempt(from("203.0.113.30"), item, null, now + 20 + i).allowed).toBe(
        true,
      )
    }
  })

  test("distributed guessing against one item is capped", () => {
    const item = `item-${crypto.randomUUID()}`
    const now = 4_000_000
    let allowed = 0
    for (let i = 0; i < 200; i++) {
      const ip = `198.51.${Math.floor(i / 250)}.${(i % 250) + 1}`
      if (registerUnlockAttempt(from(ip), item, null, now + i).allowed) allowed += 1
    }
    expect(allowed).toBe(60)
  })
})
