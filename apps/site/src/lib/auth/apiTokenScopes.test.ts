import { describe, expect, test } from "bun:test"
import {
  API_TOKEN_PREFIX,
  computeTokenStatus,
  extractAgentBearerToken,
  generateApiTokenSecret,
  hashApiToken,
} from "./apiTokenCrypto"
import { hasTokenScope, normalizeScopes } from "./apiTokenScopes"

describe("apiTokenScopes", () => {
  test("normalizeScopes defaults to full wildcard access", () => {
    expect(normalizeScopes(undefined)).toEqual(["*"])
    expect(normalizeScopes([])).toEqual(["*"])
    expect(normalizeScopes(["notes:read", "*"])).toEqual(["*"])
  })

  test("normalizeScopes deduplicates and discards unknown scopes", () => {
    expect(normalizeScopes(["notes:read", "bogus:scope", "notes:read", "content:write"])).toEqual([
      "notes:read",
      "content:write",
    ])
  })

  test("hasTokenScope handles wildcard and write-implies-read", () => {
    expect(hasTokenScope(["*"], "content:write")).toBe(true)
    expect(hasTokenScope(["notes:write"], "notes:read")).toBe(true)
    expect(hasTokenScope(["notes:write"], "notes:write")).toBe(true)
    expect(hasTokenScope(["notes:read"], "notes:write")).toBe(false)
    expect(hasTokenScope(["notes:read"], "content:read")).toBe(false)
    expect(hasTokenScope(["notes:read"], undefined)).toBe(true)
  })
})

describe("extractAgentBearerToken", () => {
  test("reads Bearer authorization header case-insensitively", () => {
    const req = new Request("https://anh.pw/api/agent/help", {
      headers: { Authorization: "bearer anh_test_secret_123" },
    })
    expect(extractAgentBearerToken(req)).toBe("anh_test_secret_123")
  })

  test("falls back to X-API-Key header", () => {
    const req = new Request("https://anh.pw/api/agent/help", {
      headers: { "X-API-Key": "anh_key_456" },
    })
    expect(extractAgentBearerToken(req)).toBe("anh_key_456")
  })

  test("returns empty string when missing", () => {
    const req = new Request("https://anh.pw/api/agent/help")
    expect(extractAgentBearerToken(req)).toBe("")
  })
})

describe("apiTokenCrypto", () => {
  test("generateApiTokenSecret produces prefixed token with matching SHA-256 hash", () => {
    const secret = generateApiTokenSecret()
    expect(secret.rawToken.startsWith(API_TOKEN_PREFIX)).toBe(true)
    expect(secret.rawToken.length).toBeGreaterThan(32)
    expect(secret.tokenPrefix).toBe(secret.rawToken.slice(0, 12))
    expect(secret.tokenHash).toBe(hashApiToken(secret.rawToken))
    expect(secret.tokenHash).toHaveLength(64)
  })

  test("computeTokenStatus detects active, expired, and revoked", () => {
    const now = new Date("2026-12-03T12:00:00Z")
    expect(computeTokenStatus({ revokedAt: null, expiresAt: null }, now)).toBe("active")
    expect(
      computeTokenStatus({ revokedAt: null, expiresAt: new Date("2026-12-04T00:00:00Z") }, now),
    ).toBe("active")
    expect(
      computeTokenStatus({ revokedAt: null, expiresAt: new Date("2026-12-03T11:59:59Z") }, now),
    ).toBe("expired")
    expect(
      computeTokenStatus({ revokedAt: new Date("2026-12-03T10:00:00Z"), expiresAt: null }, now),
    ).toBe("revoked")
  })
})
