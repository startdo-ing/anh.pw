import { describe, expect, test } from "bun:test"
import { loadTestEnv } from "../../test/loadEnv"

loadTestEnv()

const { SESSION_AUTH_KEY, SESSION_COOKIE_NAME } = await import("./constants")
const { decodeSession, encodeSession } = await import("./session")

describe("session encode/decode", () => {
  test("round-trips auth user id", () => {
    const userId = "11111111-2222-3333-4444-555555555555"
    const encoded = encodeSession({ [SESSION_AUTH_KEY]: { userId } })
    expect(encoded.includes(".")).toBe(true)
    const decoded = decodeSession(encoded)
    expect(decoded[SESSION_AUTH_KEY]?.userId).toBe(userId)
  })

  test("rejects tampered cookie value", () => {
    const encoded = encodeSession({ [SESSION_AUTH_KEY]: { userId: "abc" } })
    const tampered = `${encoded.slice(0, -2)}xx`
    expect(decodeSession(tampered)).toEqual({})
  })

  test("cookie name is stable", () => {
    expect(SESSION_COOKIE_NAME).toBe("anh_session")
  })
})
