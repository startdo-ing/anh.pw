import { db } from "@anh-pw/db"
import { apiTokens } from "@anh-pw/db/schema"
import { and, count, desc, eq, gt, isNull, or } from "drizzle-orm"
import {
  API_TOKEN_PREFIX,
  type ApiTokenStatus,
  computeTokenStatus,
  generateApiTokenSecret,
  hashApiToken,
} from "../auth/apiTokenCrypto"
import { type AgentScope, normalizeScopes } from "../auth/apiTokenScopes"

export {
  API_TOKEN_PREFIX,
  type ApiTokenStatus,
  computeTokenStatus,
  generateApiTokenSecret,
  hashApiToken,
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const LAST_USED_THROTTLE_MS = 60_000

export interface ApiTokenSummary {
  id: string
  name: string
  tokenPrefix: string
  scopes: AgentScope[]
  createdByUserId: string | null
  expiresAt: string | null
  lastUsedAt: string | null
  revokedAt: string | null
  createdAt: string
  status: ApiTokenStatus
}

export function serializeApiToken(
  row: typeof apiTokens.$inferSelect,
  now = new Date(),
): ApiTokenSummary {
  return {
    id: row.id,
    name: row.name,
    tokenPrefix: row.tokenPrefix,
    scopes: normalizeScopes(row.scopes),
    createdByUserId: row.createdByUserId ?? null,
    expiresAt: row.expiresAt ? row.expiresAt.toISOString() : null,
    lastUsedAt: row.lastUsedAt ? row.lastUsedAt.toISOString() : null,
    revokedAt: row.revokedAt ? row.revokedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    status: computeTokenStatus(row, now),
  }
}

export async function createApiToken(input: {
  name: string
  scopes?: unknown
  expiresAt?: Date | null
  expiresInDays?: number | null
  createdByUserId?: string | null
}): Promise<{ token: ApiTokenSummary; plaintextToken: string }> {
  const name = input.name.trim()
  if (!name) {
    throw new Error("Token name is required.")
  }
  if (name.length > 80) {
    throw new Error("Token name must be 80 characters or fewer.")
  }

  let expiresAt: Date | null = input.expiresAt ?? null
  if (!expiresAt && typeof input.expiresInDays === "number" && input.expiresInDays > 0) {
    expiresAt = new Date(Date.now() + input.expiresInDays * 86_400_000)
  }

  const scopes = normalizeScopes(input.scopes)
  const { rawToken, tokenPrefix, tokenHash } = generateApiTokenSecret()

  const [row] = await db
    .insert(apiTokens)
    .values({
      name,
      tokenPrefix,
      tokenHash,
      scopes,
      createdByUserId: input.createdByUserId ?? null,
      expiresAt,
    })
    .returning()

  if (!row) {
    throw new Error("Failed to create API token.")
  }

  return {
    token: serializeApiToken(row),
    plaintextToken: rawToken,
  }
}

export async function listApiTokens(): Promise<ApiTokenSummary[]> {
  const rows = await db.select().from(apiTokens).orderBy(desc(apiTokens.createdAt))
  const now = new Date()
  return rows.map((row) => serializeApiToken(row, now))
}

export async function countActiveApiTokens(now = new Date()): Promise<number> {
  const rows = await db
    .select({ value: count() })
    .from(apiTokens)
    .where(
      and(
        isNull(apiTokens.revokedAt),
        or(isNull(apiTokens.expiresAt), gt(apiTokens.expiresAt, now)),
      ),
    )
  return Number(rows[0]?.value ?? 0)
}

export async function revokeApiToken(id: string): Promise<ApiTokenSummary | null> {
  if (!id || !UUID_REGEX.test(id)) return null
  const [row] = await db
    .update(apiTokens)
    .set({ revokedAt: new Date() })
    .where(and(eq(apiTokens.id, id), isNull(apiTokens.revokedAt)))
    .returning()

  if (row) return serializeApiToken(row)

  const existing = await db.select().from(apiTokens).where(eq(apiTokens.id, id)).limit(1)
  return existing[0] ? serializeApiToken(existing[0]) : null
}

export async function deleteApiToken(id: string): Promise<boolean> {
  if (!id || !UUID_REGEX.test(id)) return false
  const deleted = await db
    .delete(apiTokens)
    .where(eq(apiTokens.id, id))
    .returning({ id: apiTokens.id })
  return deleted.length > 0
}

export type VerifiedDbTokenResult =
  | { status: "valid"; token: ApiTokenSummary }
  | { status: "expired" }
  | { status: "invalid" }

export async function verifyDatabaseApiToken(
  rawToken: string,
  now = new Date(),
): Promise<VerifiedDbTokenResult> {
  const trimmed = rawToken.trim()
  if (!trimmed.startsWith(API_TOKEN_PREFIX) || trimmed.length < 16) {
    return { status: "invalid" }
  }

  const hash = hashApiToken(trimmed)
  const rows = await db.select().from(apiTokens).where(eq(apiTokens.tokenHash, hash)).limit(1)
  const row = rows[0]
  if (!row || row.revokedAt) {
    return { status: "invalid" }
  }

  if (row.expiresAt && row.expiresAt.getTime() <= now.getTime()) {
    return { status: "expired" }
  }

  const shouldTouchLastUsed =
    !row.lastUsedAt || now.getTime() - row.lastUsedAt.getTime() > LAST_USED_THROTTLE_MS
  if (shouldTouchLastUsed) {
    try {
      await db.update(apiTokens).set({ lastUsedAt: now }).where(eq(apiTokens.id, row.id))
    } catch {
      // Non-fatal: never block authenticated requests if last_used_at update fails.
    }
  }

  return { status: "valid", token: serializeApiToken(row, now) }
}
