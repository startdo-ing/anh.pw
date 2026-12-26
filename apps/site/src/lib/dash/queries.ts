/**
 * Read-only queries for the dash console. Nothing here writes.
 *
 * The models' list functions return whole rows (including bodies); these select only the
 * columns a list or a counter needs and push filtering, sorting and paging into SQL.
 */
import { db } from "@anh-pw/db"
import {
  commentors,
  comments,
  contentItems,
  contentTags,
  contentTranslations,
  mediaAssets,
  memos,
  tags,
} from "@anh-pw/db/schema"
import {
  and,
  asc,
  count,
  desc,
  eq,
  gte,
  ilike,
  inArray,
  isNotNull,
  or,
  type SQL,
  sql,
} from "drizzle-orm"
import type { ContentStatus, ContentType } from "../models/content"
import { activeMemoConditions } from "../models/memos"
import type { CommentSort, CommentStatusFilter, PostSort, PostStatusFilter } from "./listParams"

// ── Content ─────────────────────────────────────────────────────────────────

export interface ContentStatusCounts {
  all: number
  public: number
  scheduled: number
  draft: number
  unlisted: number
  protected: number
}

/** Rows per status. The legacy "published" status is folded into "public". */
export async function getContentStatusCounts(): Promise<ContentStatusCounts> {
  const rows = await db
    .select({ status: contentItems.status, value: count() })
    .from(contentItems)
    .groupBy(contentItems.status)

  const counts: ContentStatusCounts = {
    all: 0,
    public: 0,
    scheduled: 0,
    draft: 0,
    unlisted: 0,
    protected: 0,
  }
  for (const row of rows) {
    const value = Number(row.value)
    counts.all += value
    const key = row.status === "published" ? "public" : row.status
    counts[key] += value
  }
  return counts
}

export interface DashContentRow {
  id: string
  type: ContentType
  slug: string
  title: string
  status: ContentStatus
  publishedAt: Date | null
  scheduledAt: Date | null
  createdAt: Date
  updatedAt: Date
  tagNames: string[]
}

const contentRowColumns = {
  id: contentItems.id,
  type: contentItems.type,
  slug: contentItems.slug,
  title: contentItems.title,
  status: contentItems.status,
  publishedAt: contentItems.publishedAt,
  scheduledAt: contentItems.scheduledAt,
  createdAt: contentItems.createdAt,
  updatedAt: contentItems.updatedAt,
}

async function attachTagNames<T extends { id: string }>(
  rows: T[],
): Promise<Array<T & { tagNames: string[] }>> {
  if (rows.length === 0) return []
  const tagRows = await db
    .select({ contentItemId: contentTags.contentItemId, name: tags.name })
    .from(contentTags)
    .innerJoin(tags, eq(contentTags.tagId, tags.id))
    .where(
      inArray(
        contentTags.contentItemId,
        rows.map((row) => row.id),
      ),
    )
    .orderBy(asc(tags.name))

  const byItem = new Map<string, string[]>()
  for (const row of tagRows) {
    const names = byItem.get(row.contentItemId)
    if (names) names.push(row.name)
    else byItem.set(row.contentItemId, [row.name])
  }
  return rows.map((row) => ({ ...row, tagNames: byItem.get(row.id) ?? [] }))
}

function statusCondition(status: PostStatusFilter): SQL | undefined {
  if (status === "all") return undefined
  if (status === "public") return inArray(contentItems.status, ["public", "published"])
  return eq(contentItems.status, status)
}

export interface ContentListFilter {
  status: PostStatusFilter
  type: ContentType | "all"
  q: string
  tag: string
}

function contentConditions(filter: Omit<ContentListFilter, "status">): SQL[] {
  const conditions: SQL[] = []
  if (filter.type !== "all") conditions.push(eq(contentItems.type, filter.type))

  const q = filter.q.trim()
  if (q) {
    const pattern = `%${q.replace(/[\\%_]/g, "\\$&")}%`
    const match = or(
      ilike(contentItems.title, pattern),
      ilike(contentItems.slug, pattern),
      ilike(contentItems.summary, pattern),
      ilike(contentItems.body, pattern),
      sql`EXISTS (
        SELECT 1 FROM ${contentTranslations}
        WHERE ${contentTranslations.contentItemId} = ${contentItems.id}
          AND (${ilike(contentTranslations.title, pattern)} OR ${ilike(contentTranslations.body, pattern)})
      )`,
    )
    if (match) conditions.push(match)
  }

  const tag = filter.tag.trim()
  if (tag) {
    conditions.push(
      sql`EXISTS (
        SELECT 1 FROM ${contentTags}
        INNER JOIN ${tags} ON ${tags.id} = ${contentTags.tagId}
        WHERE ${contentTags.contentItemId} = ${contentItems.id}
          AND (${tags.slug} = ${tag.toLowerCase()} OR lower(${tags.name}) = ${tag.toLowerCase()})
      )`,
    )
  }
  return conditions
}

function contentOrder(sort: PostSort): SQL[] {
  switch (sort) {
    case "oldest":
      return [asc(contentItems.updatedAt), asc(contentItems.id)]
    case "published":
      return [sql`${contentItems.publishedAt} DESC NULLS LAST`, desc(contentItems.updatedAt)]
    case "title":
      return [sql`lower(${contentItems.title}) ASC`, asc(contentItems.id)]
    default:
      return [desc(contentItems.updatedAt), desc(contentItems.id)]
  }
}

/** Counts per status for the current type/search/tag filter (drives the status tabs). */
export async function countContentByStatus(
  filter: Omit<ContentListFilter, "status">,
): Promise<ContentStatusCounts> {
  const conditions = contentConditions(filter)
  const rows = await db
    .select({ status: contentItems.status, value: count() })
    .from(contentItems)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .groupBy(contentItems.status)

  const counts: ContentStatusCounts = {
    all: 0,
    public: 0,
    scheduled: 0,
    draft: 0,
    unlisted: 0,
    protected: 0,
  }
  for (const row of rows) {
    const value = Number(row.value)
    counts.all += value
    counts[row.status === "published" ? "public" : row.status] += value
  }
  return counts
}

export async function listContentForDash(
  filter: ContentListFilter,
  options: { sort: PostSort; limit: number; offset: number },
): Promise<DashContentRow[]> {
  const conditions = contentConditions(filter)
  const status = statusCondition(filter.status)
  if (status) conditions.push(status)

  const rows = await db
    .select(contentRowColumns)
    .from(contentItems)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(...contentOrder(options.sort))
    .limit(options.limit)
    .offset(options.offset)

  return attachTagNames(rows)
}

export async function listRecentContent(limit: number): Promise<DashContentRow[]> {
  const rows = await db
    .select(contentRowColumns)
    .from(contentItems)
    .orderBy(desc(contentItems.updatedAt))
    .limit(limit)
  return attachTagNames(rows)
}

/** Every scheduled item, soonest first (there are never many). */
export async function listScheduledContent(): Promise<
  Array<{ id: string; title: string; slug: string; scheduledAt: Date | null }>
> {
  return db
    .select({
      id: contentItems.id,
      title: contentItems.title,
      slug: contentItems.slug,
      scheduledAt: contentItems.scheduledAt,
    })
    .from(contentItems)
    .where(eq(contentItems.status, "scheduled"))
    .orderBy(sql`${contentItems.scheduledAt} ASC NULLS FIRST`)
    .limit(200)
}

/** Every draft's id, title and last edit, oldest first. */
export async function listDraftAges(): Promise<
  Array<{ id: string; title: string; updatedAt: Date }>
> {
  return db
    .select({ id: contentItems.id, title: contentItems.title, updatedAt: contentItems.updatedAt })
    .from(contentItems)
    .where(eq(contentItems.status, "draft"))
    .orderBy(asc(contentItems.updatedAt))
    .limit(500)
}

/** Publish timestamps of everything that went live since `since` (any visibility). */
export async function listPublishDatesSince(since: Date): Promise<Date[]> {
  const rows = await db
    .select({ publishedAt: contentItems.publishedAt })
    .from(contentItems)
    .where(
      and(
        isNotNull(contentItems.publishedAt),
        gte(contentItems.publishedAt, since),
        inArray(contentItems.status, ["public", "published", "unlisted", "protected"]),
      ),
    )
  return rows.map((row) => row.publishedAt).filter((date): date is Date => date instanceof Date)
}

// ── Comments ────────────────────────────────────────────────────────────────

export interface CommentStatusCounts {
  all: number
  pending: number
  approved: number
  spam: number
  oldestPendingAt: Date | null
}

function commentSearch(q: string): SQL | undefined {
  const clean = q.trim()
  if (!clean) return undefined
  const pattern = `%${clean.replace(/[\\%_]/g, "\\$&")}%`
  return or(
    ilike(comments.body, pattern),
    ilike(commentors.displayName, pattern),
    ilike(contentItems.title, pattern),
  )
}

export async function getCommentStatusCounts(q = ""): Promise<CommentStatusCounts> {
  const rows = await db
    .select({
      status: comments.status,
      value: count(),
      oldest: sql<Date | string | null>`MIN(${comments.createdAt})`,
    })
    .from(comments)
    .innerJoin(commentors, eq(comments.commentorSub, commentors.keycloakSub))
    .leftJoin(contentItems, eq(comments.contentItemId, contentItems.id))
    .where(commentSearch(q))
    .groupBy(comments.status)

  const counts: CommentStatusCounts = {
    all: 0,
    pending: 0,
    approved: 0,
    spam: 0,
    oldestPendingAt: null,
  }
  for (const row of rows) {
    const value = Number(row.value)
    counts.all += value
    counts[row.status] += value
    if (row.status === "pending" && row.oldest) counts.oldestPendingAt = new Date(row.oldest)
  }
  return counts
}

export interface DashCommentRow {
  id: string
  body: string
  status: "pending" | "approved" | "spam"
  autoApproved: boolean
  createdAt: Date
  contentItemId: string
  contentSlug: string | null
  contentTitle: string | null
  author: { displayName: string; avatarUrl: string | null; isTrusted: boolean }
}

export async function listCommentsForDash(options: {
  status: CommentStatusFilter
  q?: string
  sort?: CommentSort
  limit: number
  offset?: number
}): Promise<DashCommentRow[]> {
  const conditions: SQL[] = []
  if (options.status !== "all") conditions.push(eq(comments.status, options.status))
  const search = commentSearch(options.q ?? "")
  if (search) conditions.push(search)

  const rows = await db
    .select({
      id: comments.id,
      body: comments.body,
      status: comments.status,
      autoApproved: comments.autoApproved,
      createdAt: comments.createdAt,
      contentItemId: comments.contentItemId,
      contentSlug: contentItems.slug,
      contentTitle: contentItems.title,
      displayName: commentors.displayName,
      avatarUrl: commentors.avatarUrl,
      isTrusted: commentors.isTrusted,
    })
    .from(comments)
    .innerJoin(commentors, eq(comments.commentorSub, commentors.keycloakSub))
    .leftJoin(contentItems, eq(comments.contentItemId, contentItems.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(options.sort === "oldest" ? asc(comments.createdAt) : desc(comments.createdAt))
    .limit(options.limit)
    .offset(options.offset ?? 0)

  return rows.map((row) => ({
    id: row.id,
    body: row.body,
    status: row.status,
    autoApproved: row.autoApproved,
    createdAt: row.createdAt,
    contentItemId: row.contentItemId,
    contentSlug: row.contentSlug,
    contentTitle: row.contentTitle,
    author: {
      displayName: row.displayName,
      avatarUrl: row.avatarUrl,
      isTrusted: row.isTrusted,
    },
  }))
}

/** Cheap counter for the sidebar badge. */
export async function countPendingComments(): Promise<number> {
  const rows = await db
    .select({ value: count() })
    .from(comments)
    .where(eq(comments.status, "pending"))
  return Number(rows[0]?.value ?? 0)
}

// ── Notes and media ─────────────────────────────────────────────────────────

/** Notes in the main stream that are active (not in the trash, archived, or inbox). */
export async function countActiveNotes(): Promise<number> {
  const rows = await db
    .select({ value: count() })
    .from(memos)
    .where(and(...activeMemoConditions(), eq(memos.streamScope, "main")))
  return Number(rows[0]?.value ?? 0)
}

export async function getMediaTotals(): Promise<{ count: number; bytes: number }> {
  const rows = await db
    .select({
      value: count(),
      bytes: sql<string | number | null>`COALESCE(SUM(${mediaAssets.size}), 0)`,
    })
    .from(mediaAssets)
  return { count: Number(rows[0]?.value ?? 0), bytes: Number(rows[0]?.bytes ?? 0) }
}

// ── Health ──────────────────────────────────────────────────────────────────

/** Round-trip a trivial query. Never throws. */
export async function pingDatabase(): Promise<{ ok: boolean; ms: number }> {
  const started = performance.now()
  try {
    await db.execute(sql`SELECT 1`)
    return { ok: true, ms: Math.max(1, Math.round(performance.now() - started)) }
  } catch {
    return { ok: false, ms: Math.round(performance.now() - started) }
  }
}
