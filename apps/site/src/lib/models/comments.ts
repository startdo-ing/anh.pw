import { db } from "@anh-pw/db"
import { commentors, comments, contentItems } from "@anh-pw/db/schema"
import { and, desc, eq, sql } from "drizzle-orm"
import { TRUST_THRESHOLD } from "../auth/constants"

export interface Comment {
  id: string
  contentItemId: string
  contentSlug?: string
  commentorSub: string
  body: string
  status: "pending" | "approved" | "spam"
  autoApproved: boolean
  createdAt: Date
  commentor: {
    displayName: string
    avatarUrl: string | null
    isTrusted: boolean
  }
}

/** Get approved comments for a post */
export async function getApprovedComments(contentItemId: string): Promise<Comment[]> {
  const rows = await db
    .select({
      id: comments.id,
      contentItemId: comments.contentItemId,
      commentorSub: comments.commentorSub,
      body: comments.body,
      status: comments.status,
      autoApproved: comments.autoApproved,
      createdAt: comments.createdAt,
      displayName: commentors.displayName,
      avatarUrl: commentors.avatarUrl,
      isTrusted: commentors.isTrusted,
    })
    .from(comments)
    .innerJoin(commentors, eq(comments.commentorSub, commentors.keycloakSub))
    .where(and(eq(comments.contentItemId, contentItemId), eq(comments.status, "approved")))
    .orderBy(desc(comments.createdAt))

  return rows.map((r) => ({
    id: r.id,
    contentItemId: r.contentItemId,
    commentorSub: r.commentorSub,
    body: r.body,
    status: r.status,
    autoApproved: r.autoApproved,
    createdAt: r.createdAt,
    commentor: {
      displayName: r.displayName,
      avatarUrl: r.avatarUrl,
      isTrusted: r.isTrusted,
    },
  }))
}

/** Get all comments for dash moderation */
export async function getAllComments(status?: "pending" | "approved" | "spam"): Promise<Comment[]> {
  const conditions = status ? [eq(comments.status, status)] : []
  const rows = await db
    .select({
      id: comments.id,
      contentItemId: comments.contentItemId,
      contentSlug: contentItems.slug,
      commentorSub: comments.commentorSub,
      body: comments.body,
      status: comments.status,
      autoApproved: comments.autoApproved,
      createdAt: comments.createdAt,
      displayName: commentors.displayName,
      avatarUrl: commentors.avatarUrl,
      isTrusted: commentors.isTrusted,
    })
    .from(comments)
    .innerJoin(commentors, eq(comments.commentorSub, commentors.keycloakSub))
    .leftJoin(contentItems, eq(comments.contentItemId, contentItems.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(comments.createdAt))

  return rows.map((r) => ({
    id: r.id,
    contentItemId: r.contentItemId,
    contentSlug: r.contentSlug ?? undefined,
    commentorSub: r.commentorSub,
    body: r.body,
    status: r.status,
    autoApproved: r.autoApproved,
    createdAt: r.createdAt,
    commentor: {
      displayName: r.displayName,
      avatarUrl: r.avatarUrl,
      isTrusted: r.isTrusted,
    },
  }))
}

/** Create a new comment. Auto-approves if commentor is trusted or posting as site owner. */
export async function createComment(data: {
  contentItemId: string
  commentorSub: string
  displayName: string
  avatarUrl?: string
  body: string
  asOwner?: boolean
}): Promise<{ comment: Comment; autoApproved: boolean }> {
  // Upsert commentor
  await db
    .insert(commentors)
    .values({
      keycloakSub: data.commentorSub,
      displayName: data.displayName,
      avatarUrl: data.avatarUrl ?? null,
      isTrusted: data.asOwner ? true : undefined,
    })
    .onConflictDoUpdate({
      target: commentors.keycloakSub,
      set: {
        displayName: data.displayName,
        avatarUrl: data.avatarUrl ?? null,
        ...(data.asOwner ? { isTrusted: true } : {}),
      },
    })

  const commentorRow = await db
    .select()
    .from(commentors)
    .where(eq(commentors.keycloakSub, data.commentorSub))
    .limit(1)

  const commentor = commentorRow[0]
  if (!commentor) throw new Error("Commentor not found after upsert")
  const autoApproved = data.asOwner || commentor.isTrusted

  const rows = await db
    .insert(comments)
    .values({
      contentItemId: data.contentItemId,
      commentorSub: data.commentorSub,
      body: data.body,
      status: autoApproved ? "approved" : "pending",
      autoApproved,
    })
    .returning()

  const comment = rows[0]
  if (!comment) throw new Error("Failed to insert comment")
  return {
    comment: {
      ...comment,
      commentor: {
        displayName: commentor.displayName,
        avatarUrl: commentor.avatarUrl,
        isTrusted: commentor.isTrusted,
      },
    },
    autoApproved,
  }
}

/** Approve a comment. Updates trust count. */
export async function approveComment(id: string): Promise<void> {
  const rows = await db
    .update(comments)
    .set({ status: "approved" })
    .where(eq(comments.id, id))
    .returning()

  const comment = rows[0]
  if (!comment) return

  // Increment approved count and check trust threshold
  await db
    .update(commentors)
    .set({
      approvedCount: sql`${commentors.approvedCount} + 1`,
      isTrusted: sql`(${commentors.approvedCount} + 1) >= ${TRUST_THRESHOLD}`,
    })
    .where(eq(commentors.keycloakSub, comment.commentorSub))
}

/** Reject/spam a comment */
export async function rejectComment(id: string, spam = false): Promise<void> {
  await db
    .update(comments)
    .set({ status: spam ? "spam" : "pending" })
    .where(eq(comments.id, id))
}

/** Delete a comment */
export async function deleteComment(id: string): Promise<void> {
  await db.delete(comments).where(eq(comments.id, id))
}

export interface ReaderCommentActivity {
  id: string
  body: string
  status: "pending" | "approved" | "spam"
  createdAt: Date
  content: {
    id: string
    type: string
    slug: string
    title: string
    url: string
  }
}

export interface ReaderCommentedPost {
  id: string
  type: string
  slug: string
  title: string
  url: string
  commentCount: number
  latestCommentedAt: Date
}

/** Comments left by a reader (any status), newest first. */
export async function getCommentsByCommentor(
  commentorSub: string,
  limit = 40,
): Promise<ReaderCommentActivity[]> {
  const rows = await db
    .select({
      id: comments.id,
      body: comments.body,
      status: comments.status,
      createdAt: comments.createdAt,
      contentId: contentItems.id,
      contentType: contentItems.type,
      contentSlug: contentItems.slug,
      contentTitle: contentItems.title,
    })
    .from(comments)
    .innerJoin(contentItems, eq(comments.contentItemId, contentItems.id))
    .where(eq(comments.commentorSub, commentorSub))
    .orderBy(desc(comments.createdAt))
    .limit(limit)

  return rows.map((row) => ({
    id: row.id,
    body: row.body,
    status: row.status,
    createdAt: row.createdAt,
    content: {
      id: row.contentId,
      type: row.contentType,
      slug: row.contentSlug,
      title: row.contentTitle,
      url: `/posts/${row.contentSlug}`,
    },
  }))
}

/** Distinct published posts a reader has commented on. */
export async function getCommentedPostsByCommentor(
  commentorSub: string,
  limit = 40,
): Promise<ReaderCommentedPost[]> {
  const rows = await db
    .select({
      id: contentItems.id,
      type: contentItems.type,
      slug: contentItems.slug,
      title: contentItems.title,
      commentCount: sql<number>`COUNT(${comments.id})::int`,
      latestCommentedAt: sql<Date>`MAX(${comments.createdAt})`,
    })
    .from(comments)
    .innerJoin(contentItems, eq(comments.contentItemId, contentItems.id))
    .where(and(eq(comments.commentorSub, commentorSub), eq(contentItems.status, "published")))
    .groupBy(contentItems.id, contentItems.type, contentItems.slug, contentItems.title)
    .orderBy(desc(sql`MAX(${comments.createdAt})`))
    .limit(limit)

  return rows.map((row) => ({
    id: row.id,
    type: row.type,
    slug: row.slug,
    title: row.title,
    url: `/posts/${row.slug}`,
    commentCount: Number(row.commentCount),
    latestCommentedAt: new Date(row.latestCommentedAt),
  }))
}
