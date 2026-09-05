import { describe, expect, it } from "bun:test"
import {
  createUnlockToken,
  getUnlockCookieName,
  hashPostPassword,
  verifyPostPassword,
  verifyUnlockToken,
} from "./postPassword"

describe("postPassword", () => {
  it("hashes and verifies a password correctly", async () => {
    const password = "my-secret-post-password"
    const hash = await hashPostPassword(password)
    expect(hash).not.toBe(password)
    expect(hash.startsWith("$argon2id$")).toBe(true)

    const isMatch = await verifyPostPassword(password, hash)
    expect(isMatch).toBe(true)

    const isWrong = await verifyPostPassword("wrong-password", hash)
    expect(isWrong).toBe(false)
  })

  it("creates and verifies 24h unlock tokens", () => {
    const contentId = "c0ffee00-1111-2222-3333-444455556666"
    const token = createUnlockToken(contentId)
    expect(typeof token).toBe("string")
    expect(token.length).toBeGreaterThan(10)

    expect(verifyUnlockToken(contentId, token)).toBe(true)
    expect(verifyUnlockToken("another-content-id", token)).toBe(false)
    expect(verifyUnlockToken(contentId, "invalid.token")).toBe(false)
  })

  it("derives safe cookie name", () => {
    const contentId = "test-123"
    expect(getUnlockCookieName(contentId)).toBe("pw_unlocked_test-123")
  })
})
