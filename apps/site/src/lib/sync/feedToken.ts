/**
 * The token of the private calendar feed. Server only.
 *
 * 32 random bytes, shown once. Only its SHA-256 is stored, and a presented
 * token is compared in constant time, so neither the database nor response
 * timing gives the address away.
 */
import { createHash, randomBytes, timingSafeEqual } from "node:crypto"
import { db } from "@anh-pw/db"
import { calendarFeedTokens } from "@anh-pw/db/schema"
import { eq, sql } from "drizzle-orm"
import type { FeedStatusDto } from "./model"

export const FEED_TOKEN_BYTES = 32
const FEED_ROW_ID = "default"
/** 32 bytes as base64url: 43 characters, no padding. */
const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/

export function generateFeedToken(): string {
  return randomBytes(FEED_TOKEN_BYTES).toString("base64url")
}

export function isFeedTokenShaped(token: unknown): token is string {
  return typeof token === "string" && TOKEN_RE.test(token)
}

export function hashFeedToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex")
}

/** Constant-time comparison of a presented token with a stored hash. */
export function feedTokenMatches(presented: string, storedHash: string): boolean {
  const a = Buffer.from(hashFeedToken(presented), "hex")
  const b = Buffer.from(storedHash, "hex")
  // Both are 32 bytes unless the stored value is damaged; never compare different lengths.
  if (a.length !== b.length || a.length === 0) return false
  return timingSafeEqual(a, b)
}

export function feedPath(token: string): string {
  return `/calendar/feed/${token}.ics`
}

type FeedRow = typeof calendarFeedTokens.$inferSelect

function toStatus(row: FeedRow | undefined): FeedStatusDto {
  if (!row) return { active: false, hint: "", createdAt: null, lastUsedAt: null, useCount: 0 }
  return {
    active: true,
    hint: row.tokenHint,
    createdAt: row.createdAt.toISOString(),
    lastUsedAt: row.lastUsedAt ? row.lastUsedAt.toISOString() : null,
    useCount: row.useCount,
  }
}

async function readRow(): Promise<FeedRow | undefined> {
  const rows = await db
    .select()
    .from(calendarFeedTokens)
    .where(eq(calendarFeedTokens.id, FEED_ROW_ID))
    .limit(1)
  return rows[0]
}

export async function getFeedStatus(): Promise<FeedStatusDto> {
  return toStatus(await readRow())
}

/**
 * Creates the feed address, or replaces it: the old address stops working at
 * once. The token is returned here and can never be read again.
 */
export async function rotateFeedToken(now: Date = new Date()): Promise<{
  token: string
  status: FeedStatusDto
}> {
  const token = generateFeedToken()
  const values = {
    id: FEED_ROW_ID,
    tokenHash: hashFeedToken(token),
    tokenHint: token.slice(-4),
    createdAt: now,
    lastUsedAt: null,
    useCount: 0,
  }
  const [row] = await db
    .insert(calendarFeedTokens)
    .values(values)
    .onConflictDoUpdate({ target: calendarFeedTokens.id, set: values })
    .returning()
  return { token, status: toStatus(row) }
}

/** Switches the feed off. Returns false when there was none. */
export async function revokeFeedToken(): Promise<boolean> {
  const removed = await db
    .delete(calendarFeedTokens)
    .where(eq(calendarFeedTokens.id, FEED_ROW_ID))
    .returning({ id: calendarFeedTokens.id })
  return removed.length > 0
}

/** True when `presented` is the current token. Counts the use. */
export async function verifyFeedToken(
  presented: unknown,
  now: Date = new Date(),
): Promise<boolean> {
  if (!isFeedTokenShaped(presented)) return false
  const row = await readRow()
  if (!row || !feedTokenMatches(presented, row.tokenHash)) return false
  await db
    .update(calendarFeedTokens)
    .set({ lastUsedAt: now, useCount: sql`${calendarFeedTokens.useCount} + 1` })
    .where(eq(calendarFeedTokens.id, FEED_ROW_ID))
    .catch(() => {})
  return true
}
