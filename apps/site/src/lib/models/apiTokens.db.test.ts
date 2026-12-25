import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import { authenticateManagementToken } from "../auth/managementToken"
import {
  countActiveApiTokens,
  createApiToken,
  deleteApiToken,
  listApiTokens,
  revokeApiToken,
} from "./apiTokens"

describe("API tokens model + bearer auth (db)", () => {
  // With no env token and no other active DB token the API answers 503 ("disabled")
  // instead of 401, so the result depended on whatever else was in the database.
  // Pin an env token so a revoked token is always a plain 401.
  const originalEnvToken = process.env.MANAGEMENT_API_TOKEN

  beforeAll(() => {
    process.env.MANAGEMENT_API_TOKEN = `test-env-token-${Date.now()}-not-the-one-under-test`
  })

  afterAll(() => {
    if (originalEnvToken === undefined) delete process.env.MANAGEMENT_API_TOKEN
    else process.env.MANAGEMENT_API_TOKEN = originalEnvToken
  })

  test("creates, authenticates, scopes, revokes, and deletes an API token", async () => {
    const { token, plaintextToken } = await createApiToken({
      name: `test-agent-${Date.now()}`,
      scopes: ["notes:read", "notes:write"],
      expiresInDays: 7,
    })

    try {
      expect(token.status).toBe("active")
      expect(plaintextToken.startsWith("anh_")).toBe(true)
      expect(token.tokenPrefix).toBe(plaintextToken.slice(0, 12))

      const listed = await listApiTokens()
      expect(listed.some((t) => t.id === token.id)).toBe(true)
      expect(await countActiveApiTokens()).toBeGreaterThanOrEqual(1)

      // Allowed scope passes
      const allowed = await authenticateManagementToken(
        new Request("https://anh.pw/api/agent/notes", {
          headers: { Authorization: `Bearer ${plaintextToken}` },
        }),
        "notes:read",
      )
      expect(allowed.ok).toBe(true)

      // Missing scope gets 403
      const forbidden = await authenticateManagementToken(
        new Request("https://anh.pw/api/agent/content", {
          headers: { Authorization: `Bearer ${plaintextToken}` },
        }),
        "content:write",
      )
      expect(forbidden.ok).toBe(false)
      if (!forbidden.ok) {
        expect(forbidden.response.status).toBe(403)
      }

      // Revoked token gets 401
      const revoked = await revokeApiToken(token.id)
      expect(revoked?.status).toBe("revoked")

      const afterRevoke = await authenticateManagementToken(
        new Request("https://anh.pw/api/agent/notes", {
          headers: { Authorization: `Bearer ${plaintextToken}` },
        }),
        "notes:read",
      )
      expect(afterRevoke.ok).toBe(false)
      if (!afterRevoke.ok) {
        expect(afterRevoke.response.status).toBe(401)
      }
    } finally {
      await deleteApiToken(token.id)
    }
  })
})
