import { createHash, randomBytes } from "node:crypto"

export const API_TOKEN_PREFIX = "anh_"

export type ApiTokenStatus = "active" | "revoked" | "expired"

export function hashApiToken(rawToken: string): string {
  return createHash("sha256").update(rawToken).digest("hex")
}

export function generateApiTokenSecret(): {
  rawToken: string
  tokenPrefix: string
  tokenHash: string
} {
  const secret = randomBytes(32).toString("base64url")
  const rawToken = `${API_TOKEN_PREFIX}${secret}`
  const tokenPrefix = rawToken.slice(0, 12)
  const tokenHash = hashApiToken(rawToken)
  return { rawToken, tokenPrefix, tokenHash }
}

export function computeTokenStatus(
  row: { revokedAt: Date | null; expiresAt: Date | null },
  now = new Date(),
): ApiTokenStatus {
  if (row.revokedAt) return "revoked"
  if (row.expiresAt && row.expiresAt.getTime() <= now.getTime()) return "expired"
  return "active"
}

/** Extract bearer token from Authorization: Bearer ... or X-API-Key header. */
export function extractAgentBearerToken(request: Request): string {
  const authHeader = request.headers.get("authorization") ?? ""
  const bearerMatch = /^Bearer\s+(.+)$/i.exec(authHeader)
  if (bearerMatch?.[1]) {
    return bearerMatch[1].trim()
  }
  const apiKeyHeader = request.headers.get("x-api-key") ?? ""
  return apiKeyHeader.trim()
}
