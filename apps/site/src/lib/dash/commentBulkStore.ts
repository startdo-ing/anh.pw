/**
 * Database writes for bulk comment moderation. Callers validate ids and sizes first
 * (commentBulk.ts); every function here is one transaction or one statement.
 */
import { db } from "@anh-pw/db"
import { commentors, comments } from "@anh-pw/db/schema"
import { and, asc, eq, inArray, lte, ne, sql } from "drizzle-orm"
import { TRUST_THRESHOLD } from "../auth/constants"
import { APPROVE_ALL_MAX } from "./commentBulk"

/**
 * Approve the given comments. Comments that are already approved are left alone, so a
 * reader's approval count only grows by what was newly approved. Returns that number.
 * A reader who is already trusted stays trusted.
 */
export async function approveCommentsByIds(ids: readonly string[]): Promise<number> {
  if (ids.length === 0) return 0
  return db.transaction(async (tx) => {
    const approved = await tx
      .update(comments)
      .set({ status: "approved" })
      .where(and(inArray(comments.id, [...ids]), ne(comments.status, "approved")))
      .returning({ commentorSub: comments.commentorSub })

    const perReader = new Map<string, number>()
    for (const row of approved) {
      perReader.set(row.commentorSub, (perReader.get(row.commentorSub) ?? 0) + 1)
    }
    for (const [sub, added] of perReader) {
      await tx
        .update(commentors)
        .set({
          approvedCount: sql`${commentors.approvedCount} + ${added}`,
          isTrusted: sql`${commentors.isTrusted} OR (${commentors.approvedCount} + ${added}) >= ${TRUST_THRESHOLD}`,
        })
        .where(eq(commentors.keycloakSub, sub))
    }
    return approved.length
  })
}

/** Mark the given comments as spam. Returns how many changed. */
export async function markCommentsSpamByIds(ids: readonly string[]): Promise<number> {
  if (ids.length === 0) return 0
  const rows = await db
    .update(comments)
    .set({ status: "spam" })
    .where(and(inArray(comments.id, [...ids]), ne(comments.status, "spam")))
    .returning({ id: comments.id })
  return rows.length
}

/** Permanently delete the given comments. Returns how many existed. */
export async function deleteCommentsByIds(ids: readonly string[]): Promise<number> {
  if (ids.length === 0) return 0
  const rows = await db
    .delete(comments)
    .where(inArray(comments.id, [...ids]))
    .returning({ id: comments.id })
  return rows.length
}

/**
 * Approve pending comments created up to `cutoff`, oldest first, at most
 * APPROVE_ALL_MAX in one call. Returns how many were approved and how many are still
 * pending afterwards (newer than the cutoff, or beyond the cap).
 */
export async function approveAllPendingComments(
  cutoff: Date,
): Promise<{ approved: number; remaining: number }> {
  const batch = await db
    .select({ id: comments.id })
    .from(comments)
    .where(and(eq(comments.status, "pending"), lte(comments.createdAt, cutoff)))
    .orderBy(asc(comments.createdAt))
    .limit(APPROVE_ALL_MAX)

  const approved = await approveCommentsByIds(batch.map((row) => row.id))

  const [left] = await db
    .select({ n: sql<number>`COUNT(*)::int` })
    .from(comments)
    .where(eq(comments.status, "pending"))
  return { approved, remaining: left?.n ?? 0 }
}
