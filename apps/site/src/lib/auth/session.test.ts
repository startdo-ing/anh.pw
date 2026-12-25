import { describe, expect, test } from "bun:test"
import { loadTestEnv } from "../../test/loadEnv"

loadTestEnv()

const {
  ADMIN_SESSION_ABSOLUTE_MAX_AGE,
  KEYCLOAK_SESSION_KEY,
  READER_AUTH_KEY,
  SESSION_AUTH_KEY,
  SESSION_COOKIE_NAME,
  SESSION_MAX_AGE,
} = await import("./constants")
const { createAdminAuth, decodeSession, encodeSession, readSession } = await import("./session")
const { signValue } = await import("./secret")

const USER_ID = "11111111-2222-3333-4444-555555555555"
const NOW = Date.UTC(2026, 11, 25, 9, 0, 0)
const DAY_MS = 24 * 60 * 60 * 1000

describe("session encode/decode", () => {
  test("round-trips auth user id", () => {
    const encoded = encodeSession({ [SESSION_AUTH_KEY]: createAdminAuth(USER_ID, NOW) }, NOW)
    expect(encoded.includes(".")).toBe(true)
    const decoded = decodeSession(encoded, NOW)
    expect(decoded[SESSION_AUTH_KEY]?.userId).toBe(USER_ID)
  })

  test("rejects tampered cookie value", () => {
    const encoded = encodeSession({ [SESSION_AUTH_KEY]: createAdminAuth("abc", NOW) }, NOW)
    const tampered = `${encoded.slice(0, -2)}xx`
    expect(decodeSession(tampered, NOW)).toEqual({})
  })

  test("cookie name is stable", () => {
    expect(SESSION_COOKIE_NAME).toBe("anh_session")
  })
})

describe("session expiry is enforced by the server", () => {
  test("a cookie idle for longer than SESSION_MAX_AGE is rejected", () => {
    const encoded = encodeSession({ [SESSION_AUTH_KEY]: createAdminAuth(USER_ID, NOW) }, NOW)
    const justInside = NOW + SESSION_MAX_AGE * 1000 - 1000
    const justOutside = NOW + SESSION_MAX_AGE * 1000 + 2000
    expect(decodeSession(encoded, justInside)[SESSION_AUTH_KEY]?.userId).toBe(USER_ID)
    expect(decodeSession(encoded, justOutside)).toEqual({})
  })

  test("re-signing slides the idle window", () => {
    const first = encodeSession({ [SESSION_AUTH_KEY]: createAdminAuth(USER_ID, NOW) }, NOW)
    const tenDaysLater = NOW + 10 * DAY_MS
    const refreshed = encodeSession(decodeSession(first, tenDaysLater), tenDaysLater)
    const twentyDaysLater = NOW + 20 * DAY_MS
    expect(decodeSession(first, twentyDaysLater)).toEqual({})
    expect(decodeSession(refreshed, twentyDaysLater)[SESSION_AUTH_KEY]?.userId).toBe(USER_ID)
  })

  test("an admin login expires after the absolute cap even when kept active", () => {
    const auth = createAdminAuth(USER_ID, NOW)
    const later = NOW + ADMIN_SESSION_ABSOLUTE_MAX_AGE * 1000 + 5000
    // Signed just now, but the login itself is older than the cap.
    const encoded = encodeSession(
      {
        [SESSION_AUTH_KEY]: auth,
        [KEYCLOAK_SESSION_KEY]: { idToken: "id-token" },
        [READER_AUTH_KEY]: { sub: "reader", displayName: "Reader" },
      },
      later,
    )
    const decoded = decodeSession(encoded, later)
    expect(decoded[SESSION_AUTH_KEY]).toBeUndefined()
    expect(decoded[KEYCLOAK_SESSION_KEY]).toBeUndefined()
    // Reader identity is independent of the admin login.
    expect(decoded[READER_AUTH_KEY]?.sub).toBe("reader")
  })

  test("admin auth without a login timestamp is dropped", () => {
    const encoded = encodeSession({ [SESSION_AUTH_KEY]: { userId: USER_ID } }, NOW)
    expect(decodeSession(encoded, NOW)[SESSION_AUTH_KEY]).toBeUndefined()
  })

  test("a correctly signed payload without _iat is rejected", () => {
    const b64 = Buffer.from(
      JSON.stringify({ [SESSION_AUTH_KEY]: createAdminAuth(USER_ID, NOW) }),
    ).toString("base64url")
    const forgedLegacy = `${b64}.${signValue("session/v2", b64)}`
    expect(decodeSession(forgedLegacy, NOW)).toEqual({})
  })

  test("a caller cannot pre-set _iat to extend a session", () => {
    const encoded = encodeSession(
      {
        _iat: Math.floor(NOW / 1000) + 10 * 365 * 24 * 3600,
        [SESSION_AUTH_KEY]: createAdminAuth(USER_ID, NOW),
      },
      NOW,
    )
    expect(decodeSession(encoded, NOW)._iat).toBe(Math.floor(NOW / 1000))
  })

  test("cookies signed with a key for another purpose are rejected", () => {
    const b64 = Buffer.from(
      JSON.stringify({
        _iat: Math.floor(NOW / 1000),
        [SESSION_AUTH_KEY]: createAdminAuth(USER_ID, NOW),
      }),
    ).toString("base64url")
    expect(decodeSession(`${b64}.${signValue("unlock/v1", b64)}`, NOW)).toEqual({})
    expect(decodeSession(`${b64}.${signValue("preview/v1", b64)}`, NOW)).toEqual({})
  })

  test("non-object payloads decode to empty state", () => {
    for (const value of ["null", "[]", '"text"', "42"]) {
      const b64 = Buffer.from(value).toString("base64url")
      expect(decodeSession(`${b64}.${signValue("session/v2", b64)}`, NOW)).toEqual({})
    }
  })
})

describe("readSession", () => {
  test("ignores malformed cookie encoding instead of throwing", () => {
    const request = new Request("https://anh.pw/", {
      headers: { cookie: `${SESSION_COOKIE_NAME}=%E0%A4%A; other=1` },
    })
    expect(readSession(request)).toEqual({})
  })

  test("reads the session cookie among others", () => {
    const value = encodeURIComponent(
      encodeSession({ [SESSION_AUTH_KEY]: createAdminAuth(USER_ID) }),
    )
    const request = new Request("https://anh.pw/", {
      headers: { cookie: `theme=dark; flag; ${SESSION_COOKIE_NAME}=${value}; lang=vi` },
    })
    expect(readSession(request)[SESSION_AUTH_KEY]?.userId).toBe(USER_ID)
  })
})
