import { db } from "@anh-pw/db"
import {
  contentItems,
  contentTags,
  contentTranslations,
  mediaAssets,
  memos,
  tags,
} from "@anh-pw/db/schema"
import { and, desc, eq, gt, ilike, inArray, isNotNull, isNull, lt, lte, or, sql } from "drizzle-orm"
import { firstMarkdownImage, getBodyExcerpt } from "../contentDisplay"
import { getQuoteExcerpt } from "../contentExcerpt"
import { resolveContentLocalization } from "../i18n/content"
import { listContentMediaForMany } from "./contentMedia"
import { indexContentEmbeddings, purgeEntityEmbeddings } from "./knowledgeEmbeddings"
import {
  markKnowledgeTargetRemoved,
  removeKnowledgeLinksForSource,
  syncIncomingTargetMetadata,
  syncOutgoingKnowledgeLinks,
} from "./knowledgeLinks"

export type ContentType = "post" | "article" | "image" | "link" | "code" | "video" | "quote"
export type ContentStatus =
  | "draft"
  | "scheduled"
  | "public"
  | "unlisted"
  | "protected"
  | "published"

export function isPublicContent(status: ContentStatus): boolean {
  return status === "public" || status === "published"
}

export interface ContentItem {
  id: string
  type: ContentType
  slug: string
  title: string
  summary: string | null
  body: string
  seoTitle: string | null
  seoDescription: string | null
  externalUrl: string | null
  coverMediaAssetId: string | null
  status: ContentStatus
  passwordHash: string | null
  publishedAt: Date | null
  scheduledAt: Date | null
  posseChannels: { x?: boolean; facebook?: boolean; zalo?: boolean; linkedin?: boolean } | null
  primaryLanguage: string
  allowedLanguages: string[]
  languageFallbacks: Record<string, string>
  createdAt: Date
  updatedAt: Date
  tagNames: string[]
}

export interface ContentTranslation {
  id: string
  contentItemId: string
  locale: string
  title: string
  summary: string | null
  body: string
  seoTitle: string | null
  seoDescription: string | null
  createdAt: Date
  updatedAt: Date
}

export type FeedPreviewImage = {
  url: string
  thumbnailUrl: string | null
  width?: number | null
  height?: number | null
  alt?: string
}

export interface FeedItem {
  id: string
  type: ContentType
  slug: string
  title: string
  summary: string | null
  externalUrl: string | null
  publishedAt: Date | null
  tagNames: string[]
  previewImages: FeedPreviewImage[]
  excerpt: string | null
  readingMinutes: number
  videoThumbnail: string | null
}

const PAGE_SIZE = 20

function extractYoutubeThumb(url: string | null): string | null {
  if (!url) return null
  try {
    const u = new URL(url)
    const host = u.hostname.replace(/^www\./, "")
    let videoId = ""
    if (host === "youtu.be") {
      videoId = u.pathname.slice(1).split("/")[0] ?? ""
    } else if (host === "youtube.com" || host === "m.youtube.com") {
      videoId =
        u.searchParams.get("v") ||
        u.pathname.split("/embed/")[1]?.split("/")[0] ||
        u.pathname.split("/shorts/")[1]?.split("/")[0] ||
        ""
    }
    return videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : null
  } catch {
    return null
  }
}

function estimateReadingMinutes(body: string, summary: string | null): number {
  const text = `${summary ?? ""} ${body}`.trim()
  if (!text) return 1
  const words = text.split(/\s+/).filter(Boolean).length
  return Math.max(1, Math.round(words / 200))
}

function toFeedItem(row: {
  id: string
  type: ContentType
  slug: string
  title: string
  summary: string | null
  body: string
  externalUrl: string | null
  coverMediaAssetId: string | null
  publishedAt: Date | null
}): FeedItem & { coverMediaAssetId: string | null } {
  const quoteExcerpt = row.type === "quote" ? getQuoteExcerpt(row.body) || null : null
  const summary =
    row.summary ??
    (row.type === "quote" ? quoteExcerpt : null) ??
    (row.type === "article" || row.type === "post" || row.type === "code"
      ? getBodyExcerpt(row.body) || null
      : null)

  const excerpt =
    row.type === "quote"
      ? quoteExcerpt
      : row.type === "article" || row.type === "post" || row.type === "code"
        ? row.summary || getBodyExcerpt(row.body) || null
        : null

  const previewImages: FeedPreviewImage[] = []
  // Explicit cover is applied in enrichFeedItems; markdown fallback for article/post.
  if (!row.coverMediaAssetId && (row.type === "article" || row.type === "post")) {
    const cover = firstMarkdownImage(row.body)
    if (cover) previewImages.push({ url: cover, thumbnailUrl: null })
  }

  return {
    id: row.id,
    type: row.type,
    slug: row.slug,
    title: row.title,
    summary,
    externalUrl: row.externalUrl,
    coverMediaAssetId: row.coverMediaAssetId,
    publishedAt: row.publishedAt,
    tagNames: [],
    previewImages,
    excerpt,
    readingMinutes: estimateReadingMinutes(row.body, row.summary),
    videoThumbnail: row.type === "video" ? extractYoutubeThumb(row.externalUrl) : null,
  }
}

async function enrichFeedItems(
  items: (FeedItem & { coverMediaAssetId?: string | null })[],
): Promise<FeedItem[]> {
  const withTags = await enrichWithTags(items)
  const imageIds = withTags.filter((i) => i.type === "image").map((i) => i.id)
  const mediaMap = await listContentMediaForMany(imageIds)

  const coverIds = [
    ...new Set(
      withTags
        .map((i) => i.coverMediaAssetId)
        .filter((id): id is string => typeof id === "string" && id.length > 0),
    ),
  ]
  const coverMap = new Map<string, FeedPreviewImage>()
  if (coverIds.length > 0) {
    const rows = await db
      .select({
        id: mediaAssets.id,
        cdnUrl: mediaAssets.cdnUrl,
        thumbnailUrl: mediaAssets.thumbnailUrl,
        width: mediaAssets.width,
        height: mediaAssets.height,
        filename: mediaAssets.filename,
      })
      .from(mediaAssets)
      .where(inArray(mediaAssets.id, coverIds))
    for (const row of rows) {
      coverMap.set(row.id, {
        url: row.cdnUrl,
        thumbnailUrl: row.thumbnailUrl,
        width: row.width,
        height: row.height,
        alt: row.filename,
      })
    }
  }

  return withTags.map((item) => {
    const { coverMediaAssetId, ...rest } = item
    const cover = coverMediaAssetId ? coverMap.get(coverMediaAssetId) : undefined

    if (item.type === "image") {
      const media = mediaMap.get(item.id) ?? []
      return {
        ...rest,
        previewImages: media.map((m) => ({
          url: m.cdnUrl,
          thumbnailUrl: m.thumbnailUrl,
          width: m.width,
          height: m.height,
          alt: m.filename,
        })),
      }
    }

    if (cover) {
      return { ...rest, previewImages: [cover] }
    }

    return rest
  })
}

/** Public feed — cursor-paginated, published only */
export async function getFeedPage(opts: {
  type?: ContentType
  tag?: string
  date?: string
  q?: string
  limit?: number
  before?: Date
  cursor?: string
  locale?: string
}): Promise<{ items: FeedItem[]; nextCursor: string | null }> {
  const pageSize = Math.min(Math.max(opts.limit ?? PAGE_SIZE, 1), 50)
  const conditions = [inArray(contentItems.status, ["public", "published"])]

  if (opts.type) conditions.push(eq(contentItems.type, opts.type))

  const searchQ = opts.q?.trim()
  if (searchQ && searchQ.length >= 2) {
    const pattern = `%${searchQ}%`
    const searchCond = or(
      ilike(contentItems.title, pattern),
      ilike(contentItems.summary, pattern),
      ilike(contentItems.body, pattern),
      sql`EXISTS (
        SELECT 1 FROM ${contentTranslations}
        WHERE ${contentTranslations.contentItemId} = ${contentItems.id}
          AND (
            ${ilike(contentTranslations.title, pattern)}
            OR ${ilike(contentTranslations.summary, pattern)}
            OR ${ilike(contentTranslations.body, pattern)}
          )
      )`,
    )
    if (searchCond) conditions.push(searchCond)
  }

  if (opts.date && /^\d{4}-\d{2}-\d{2}$/.test(opts.date)) {
    conditions.push(
      sql`DATE(${contentItems.publishedAt} AT TIME ZONE 'Asia/Ho_Chi_Minh') = ${opts.date}`,
    )
  }

  if (opts.cursor) {
    try {
      const cursorDate = new Date(opts.cursor)
      if (!Number.isNaN(cursorDate.getTime())) {
        conditions.push(lt(contentItems.publishedAt, cursorDate))
      }
    } catch {
      // ignore bad cursor
    }
  } else if (opts.before) {
    conditions.push(lt(contentItems.publishedAt, opts.before))
  }

  if (opts.tag) {
    const tagRow = await db
      .select({ id: tags.id })
      .from(tags)
      .where(eq(tags.slug, opts.tag))
      .limit(1)
    if (!tagRow[0]) return { items: [], nextCursor: null }
    const taggedIds = await db
      .select({ contentItemId: contentTags.contentItemId })
      .from(contentTags)
      .where(eq(contentTags.tagId, tagRow[0].id))
    const ids = taggedIds.map((r) => r.contentItemId)
    if (ids.length === 0) return { items: [], nextCursor: null }
    conditions.push(inArray(contentItems.id, ids))
  }

  const rows = await db
    .select({
      id: contentItems.id,
      type: contentItems.type,
      slug: contentItems.slug,
      title: contentItems.title,
      summary: contentItems.summary,
      body: contentItems.body,
      externalUrl: contentItems.externalUrl,
      coverMediaAssetId: contentItems.coverMediaAssetId,
      publishedAt: contentItems.publishedAt,
      primaryLanguage: contentItems.primaryLanguage,
      allowedLanguages: contentItems.allowedLanguages,
      languageFallbacks: contentItems.languageFallbacks,
    })
    .from(contentItems)
    .where(and(...conditions))
    .orderBy(desc(contentItems.publishedAt))
    .limit(pageSize + 1)

  const hasMore = rows.length > pageSize
  const page = rows.slice(0, pageSize)

  const translationsMap =
    opts.locale && page.length > 0
      ? await listTranslationsForMany(page.map((r) => r.id))
      : new Map<string, ContentTranslation[]>()

  const localizedPage = page.map((row) => {
    if (!opts.locale) return row
    const resolved = resolveContentLocalization(row, translationsMap.get(row.id) ?? [], opts.locale)
    return {
      ...row,
      title: resolved.activeContent.title,
      summary: resolved.activeContent.summary,
      body: resolved.activeContent.body || row.body,
    }
  })

  return {
    items: await enrichFeedItems(localizedPage.map(toFeedItem)),
    nextCursor: hasMore ? (page[page.length - 1]?.publishedAt?.toISOString() ?? null) : null,
  }
}

/** Public counts by content type for homepage sidebar badges */
export async function getPublicTypeCounts(): Promise<{
  total: number
  byType: Record<ContentType, number>
}> {
  const rows = await db
    .select({
      type: contentItems.type,
      count: sql<number>`COUNT(*)::int`,
    })
    .from(contentItems)
    .where(inArray(contentItems.status, ["public", "published"]))
    .groupBy(contentItems.type)

  const byType: Record<ContentType, number> = {
    post: 0,
    article: 0,
    image: 0,
    link: 0,
    code: 0,
    video: 0,
    quote: 0,
  }
  let total = 0
  for (const row of rows) {
    const n = Number(row.count)
    byType[row.type] = n
    total += n
  }
  return { total, byType }
}

/** Heatmap data: count of public items and public notes grouped by date (past 3 months). */
export async function getHeatmapData(): Promise<{ date: string; count: number }[]> {
  const threeMonthsAgo = new Date()
  threeMonthsAgo.setMonth(threeMonthsAgo.getMonth() - 3)

  const contentDateExpr = sql<string>`DATE(${contentItems.publishedAt} AT TIME ZONE 'Asia/Ho_Chi_Minh')`
  const memoDateExpr = sql<string>`DATE(${memos.createdAt} AT TIME ZONE 'Asia/Ho_Chi_Minh')`

  const [contentRows, memoRows] = await Promise.all([
    db
      .select({
        date: contentDateExpr,
        count: sql<number>`COUNT(*)::int`,
      })
      .from(contentItems)
      .where(
        and(
          inArray(contentItems.status, ["public", "published"]),
          gt(contentItems.publishedAt, threeMonthsAgo),
        ),
      )
      .groupBy(contentDateExpr),
    db
      .select({
        date: memoDateExpr,
        count: sql<number>`COUNT(*)::int`,
      })
      .from(memos)
      .where(
        and(
          // This feeds a public, cacheable endpoint: private notes must not be counted.
          eq(memos.visibility, "public"),
          eq(memos.isArchived, false),
          isNull(memos.deletedAt),
          gt(memos.createdAt, threeMonthsAgo),
        ),
      )
      .groupBy(memoDateExpr),
  ])

  const byDate = new Map<string, number>()
  for (const row of [...contentRows, ...memoRows]) {
    byDate.set(row.date, (byDate.get(row.date) ?? 0) + Number(row.count))
  }

  return Array.from(byDate.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, count]) => ({ date, count }))
}

/** All published items on a given calendar date (Asia/Ho_Chi_Minh), any type */
export async function getContentByDate(date: string, locale?: string): Promise<ContentItem[]> {
  const rows = await db
    .select()
    .from(contentItems)
    .where(
      and(
        inArray(contentItems.status, ["public", "published"]),
        sql`DATE(${contentItems.publishedAt} AT TIME ZONE 'Asia/Ho_Chi_Minh') = ${date}`,
      ),
    )
    .orderBy(desc(contentItems.publishedAt))

  const enriched = await enrichWithTags(rows)
  if (!locale || enriched.length === 0) return enriched

  const translationsMap = await listTranslationsForMany(enriched.map((r) => r.id))
  return enriched.map((row) => {
    const resolved = resolveContentLocalization(row, translationsMap.get(row.id) ?? [], locale)
    return {
      ...row,
      title: resolved.activeContent.title,
      summary: resolved.activeContent.summary,
      body: resolved.activeContent.body || row.body,
      seoTitle: resolved.activeContent.seoTitle,
      seoDescription: resolved.activeContent.seoDescription,
    }
  })
}

/** Get a single published or accessible post by slug (public, unlisted, protected) */
export async function getPublishedBySlug(slug: string): Promise<ContentItem | null> {
  const rows = await db
    .select()
    .from(contentItems)
    .where(
      and(
        eq(contentItems.slug, slug),
        inArray(contentItems.status, ["public", "published", "unlisted", "protected"]),
      ),
    )
    .limit(1)

  const item = rows[0]
  if (!item) return null
  const [withTags] = await enrichWithTags([item])
  return { ...item, tagNames: withTags?.tagNames ?? [] }
}

/** Get a single item by slug regardless of status — only for verified preview links */
export async function getBySlugAnyStatus(slug: string): Promise<ContentItem | null> {
  const rows = await db.select().from(contentItems).where(eq(contentItems.slug, slug)).limit(1)

  const item = rows[0]
  if (!item) return null
  const [withTags] = await enrichWithTags([item])
  return { ...item, tagNames: withTags?.tagNames ?? [] }
}

/** Get a single item by id regardless of status (dash / agent) */
export async function getContentById(id: string): Promise<ContentItem | null> {
  const rows = await db.select().from(contentItems).where(eq(contentItems.id, id)).limit(1)

  const item = rows[0]
  if (!item) return null
  const [withTags] = await enrichWithTags([item])
  return { ...item, tagNames: withTags?.tagNames ?? [] }
}

/** List all content for dash — with filters */
export async function listAllContent(opts?: {
  type?: ContentType
  status?: ContentStatus
  tag?: string
  q?: string
  limit?: number
  offset?: number
}): Promise<ContentItem[]> {
  const conditions = []
  if (opts?.type) conditions.push(eq(contentItems.type, opts.type))
  if (opts?.status) {
    if (opts.status === "public" || opts.status === "published") {
      conditions.push(inArray(contentItems.status, ["public", "published"]))
    } else {
      conditions.push(eq(contentItems.status, opts.status))
    }
  }
  const searchQ = opts?.q?.trim()
  if (searchQ && searchQ.length >= 2) {
    const pattern = `%${searchQ}%`
    conditions.push(
      or(
        ilike(contentItems.title, pattern),
        ilike(contentItems.summary, pattern),
        ilike(contentItems.body, pattern),
        sql`EXISTS (
          SELECT 1 FROM ${contentTranslations}
          WHERE ${contentTranslations.contentItemId} = ${contentItems.id}
            AND (
              ${ilike(contentTranslations.title, pattern)}
              OR ${ilike(contentTranslations.summary, pattern)}
              OR ${ilike(contentTranslations.body, pattern)}
            )
        )`,
      ),
    )
  }
  if (opts?.tag?.trim()) {
    const cleanTag = opts.tag.trim().toLowerCase()
    const tagRow = await db
      .select({ id: tags.id })
      .from(tags)
      .where(or(eq(tags.slug, cleanTag), ilike(tags.name, opts.tag.trim())))
      .limit(1)
    if (!tagRow[0]) return []
    const taggedIds = await db
      .select({ contentItemId: contentTags.contentItemId })
      .from(contentTags)
      .where(eq(contentTags.tagId, tagRow[0].id))
    const ids = taggedIds.map((r) => r.contentItemId)
    if (ids.length === 0) return []
    conditions.push(inArray(contentItems.id, ids))
  }

  const baseQuery = db
    .select()
    .from(contentItems)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(contentItems.updatedAt))

  const rows =
    opts?.limit !== undefined
      ? await baseQuery.limit(opts.limit).offset(opts.offset ?? 0)
      : await baseQuery

  return enrichWithTags(rows)
}

/**
 * Agent/admin search — full content rows + tags (drafts and published).
 * Not the public UI card search; callers should serialize actionable payloads.
 */
export async function searchContentForAgent(opts: {
  q: string
  type?: ContentType
  status?: ContentStatus | "all"
  limit?: number
}): Promise<ContentItem[]> {
  const q = opts.q.trim()
  if (q.length < 2) return []

  const pattern = `%${q}%`
  const status = opts.status ?? "all"
  const limit = opts.limit ?? 25

  const conditions = [
    or(
      ilike(contentItems.title, pattern),
      ilike(contentItems.body, pattern),
      ilike(contentItems.summary, pattern),
      sql`EXISTS (
        SELECT 1 FROM ${contentTranslations}
        WHERE ${contentTranslations.contentItemId} = ${contentItems.id}
          AND (
            ${ilike(contentTranslations.title, pattern)}
            OR ${ilike(contentTranslations.summary, pattern)}
            OR ${ilike(contentTranslations.body, pattern)}
          )
      )`,
    ),
  ]
  if (status !== "all") {
    if (status === "public" || status === "published") {
      conditions.push(inArray(contentItems.status, ["public", "published"]))
    } else {
      conditions.push(eq(contentItems.status, status))
    }
  }
  if (opts.type) {
    conditions.push(eq(contentItems.type, opts.type))
  }

  const rows = await db
    .select()
    .from(contentItems)
    .where(and(...conditions))
    .orderBy(desc(contentItems.updatedAt))
    .limit(limit)

  return enrichWithTags(rows)
}

/** Create a new content item */
export async function createContent(data: {
  type: ContentType
  slug: string
  title: string
  summary?: string
  body?: string
  seoTitle?: string | null
  seoDescription?: string | null
  externalUrl?: string
  coverMediaAssetId?: string | null
  status?: ContentStatus
  passwordHash?: string | null
  scheduledAt?: Date | null
  posseChannels?: ContentItem["posseChannels"]
  primaryLanguage?: string
  allowedLanguages?: string[]
  languageFallbacks?: Record<string, string>
  tagNames?: string[]
}): Promise<ContentItem> {
  const status = data.status ?? "draft"
  const isNowPublished = status !== "draft" && status !== "scheduled"
  const scheduledAt = status === "scheduled" ? (data.scheduledAt ?? null) : null
  if (status === "scheduled" && !scheduledAt) {
    throw new Error("scheduledAt is required for scheduled content")
  }
  const rows = await db
    .insert(contentItems)
    .values({
      type: data.type,
      slug: data.slug,
      title: data.title,
      summary: data.summary ?? null,
      body: data.body ?? "",
      seoTitle: data.seoTitle ?? null,
      seoDescription: data.seoDescription ?? null,
      externalUrl: data.externalUrl ?? null,
      coverMediaAssetId: data.coverMediaAssetId ?? null,
      status,
      passwordHash: data.passwordHash ?? null,
      publishedAt: isNowPublished ? new Date() : null,
      scheduledAt,
      posseChannels: data.posseChannels ?? null,
      primaryLanguage: data.primaryLanguage ?? "vi",
      allowedLanguages: data.allowedLanguages ?? ["vi", "en", "zh"],
      languageFallbacks: data.languageFallbacks ?? {},
    })
    .returning()

  const item = rows[0]
  if (!item) throw new Error("Failed to insert content item")
  if (data.tagNames?.length) {
    await syncTags(item.id, data.tagNames)
  }
  await syncOutgoingKnowledgeLinks("content", item.id, [item.body]).catch((err) => {
    console.error("[KnowledgeLinks] Failed syncing content outgoing links on create:", err)
  })
  void indexContentEmbeddings(item.id).catch((err) => {
    console.error("[Embeddings] Failed indexing content on create:", err)
  })
  return { ...item, tagNames: data.tagNames ?? [] } as ContentItem
}

/** Update an existing content item */
export async function updateContent(
  id: string,
  data: Partial<{
    title: string
    summary: string | null
    body: string
    seoTitle: string | null
    seoDescription: string | null
    externalUrl: string | null
    coverMediaAssetId: string | null
    slug: string
    type: ContentType
    status: ContentStatus
    passwordHash: string | null
    scheduledAt: Date | null
    posseChannels: ContentItem["posseChannels"]
    primaryLanguage: string
    allowedLanguages: string[]
    languageFallbacks: Record<string, string>
    tagNames: string[]
  }>,
): Promise<ContentItem | null> {
  const { tagNames, ...fields } = data
  const updateFields: Record<string, unknown> = { ...fields, updatedAt: new Date() }

  if (fields.status === "scheduled") {
    updateFields.publishedAt = null
  } else if (fields.status === "draft") {
    updateFields.publishedAt = null
    updateFields.scheduledAt = null
  } else if (fields.status) {
    updateFields.publishedAt = sql`COALESCE(${contentItems.publishedAt}, NOW())`
    updateFields.scheduledAt = null
  }

  const rows = await db
    .update(contentItems)
    .set(updateFields)
    .where(eq(contentItems.id, id))
    .returning()

  const item = rows[0]
  if (!item) return null

  if (tagNames !== undefined) {
    await syncTags(id, tagNames)
  }

  const translations = await listTranslations(id)
  const allBodies = [item.body, ...translations.map((tr) => tr.body)]
  const description =
    item.summary?.trim() || item.seoDescription?.trim() || getBodyExcerpt(item.body, 180) || ""

  await Promise.all([
    syncOutgoingKnowledgeLinks("content", id, allBodies),
    syncIncomingTargetMetadata("content", id, {
      title: item.title,
      description,
      slug: item.slug,
      isRemoved: false,
    }),
  ]).catch((err) => {
    console.error("[KnowledgeLinks] Failed syncing content links on update:", err)
  })
  void indexContentEmbeddings(id).catch((err) => {
    console.error("[Embeddings] Failed indexing content on update:", err)
  })

  const [withTags] = await enrichWithTags([item])
  return { ...item, tagNames: withTags?.tagNames ?? [] }
}

/** Set status (draft, scheduled, public, unlisted, protected, published) */
export async function setContentStatus(
  id: string,
  status: ContentStatus,
  passwordHash?: string | null,
  scheduledAt?: Date | null,
): Promise<void> {
  const isNowPublished = status !== "draft" && status !== "scheduled"
  const updateData: Record<string, unknown> = {
    status,
    updatedAt: new Date(),
  }
  if (isNowPublished) {
    updateData.publishedAt = sql`COALESCE(${contentItems.publishedAt}, NOW())`
    updateData.scheduledAt = null
  } else if (status === "scheduled") {
    updateData.publishedAt = null
    if (scheduledAt !== undefined) {
      updateData.scheduledAt = scheduledAt
    }
  } else {
    updateData.publishedAt = null
    updateData.scheduledAt = null
  }
  if (passwordHash !== undefined) {
    updateData.passwordHash = passwordHash
  }
  await db.update(contentItems).set(updateData).where(eq(contentItems.id, id))
  void indexContentEmbeddings(id).catch((err) => {
    console.error("[Embeddings] Failed syncing embeddings after setContentStatus:", err)
  })
}

/**
 * Atomically transition any scheduled content items whose scheduledAt <= now to "public".
 * Uses FOR UPDATE SKIP LOCKED so concurrent workers/requests never claim the same row twice.
 */
export async function claimDueScheduledContent(now = new Date()): Promise<ContentItem[]> {
  const updatedRows = await db.transaction(async (tx) => {
    const due = await tx
      .select({ id: contentItems.id })
      .from(contentItems)
      .where(
        and(
          eq(contentItems.status, "scheduled"),
          isNotNull(contentItems.scheduledAt),
          lte(contentItems.scheduledAt, now),
        ),
      )
      .for("update", { skipLocked: true })

    if (due.length === 0) return []
    const ids = due.map((row) => row.id)
    return tx
      .update(contentItems)
      .set({
        status: "public",
        publishedAt: sql`COALESCE(${contentItems.publishedAt}, ${contentItems.scheduledAt}, NOW())`,
        updatedAt: now,
      })
      .where(inArray(contentItems.id, ids))
      .returning()
  })

  if (updatedRows.length === 0) return []
  for (const row of updatedRows) {
    void indexContentEmbeddings(row.id).catch((err) => {
      console.error("[Embeddings] Failed indexing claimed scheduled content:", err)
    })
  }
  return enrichWithTags(updatedRows)
}

/** Toggle publish/unpublish */
export async function setPublished(id: string, published: boolean): Promise<void> {
  await setContentStatus(id, published ? "public" : "draft")
}

/** Delete a content item */
export async function deleteContent(id: string): Promise<void> {
  await db.delete(contentItems).where(eq(contentItems.id, id))
  await Promise.all([
    markKnowledgeTargetRemoved("content", id),
    removeKnowledgeLinksForSource("content", id),
    purgeEntityEmbeddings("content", id),
  ]).catch((err) => {
    console.error("[KnowledgeLinks] Failed updating links on content delete:", err)
  })
}

// ── Internal helpers ────────────────────────────────────────────────────────

async function enrichWithTags<T extends { id: string }>(
  items: T[],
): Promise<(T & { tagNames: string[] })[]> {
  if (items.length === 0) return []

  const ids = items.map((i) => i.id)
  const tagRows = await db
    .select({
      contentItemId: contentTags.contentItemId,
      name: tags.name,
    })
    .from(contentTags)
    .innerJoin(tags, eq(contentTags.tagId, tags.id))
    .where(
      sql`${contentTags.contentItemId} = ANY(${sql.raw(`ARRAY['${ids.join("','")}']::uuid[]`)})`,
    )

  const tagMap = new Map<string, string[]>()
  for (const row of tagRows) {
    if (!tagMap.has(row.contentItemId)) tagMap.set(row.contentItemId, [])
    tagMap.get(row.contentItemId)?.push(row.name)
  }

  return items.map((item) => ({ ...item, tagNames: tagMap.get(item.id) ?? [] }))
}

async function syncTags(contentItemId: string, tagNames: string[]): Promise<void> {
  // Remove existing
  await db.delete(contentTags).where(eq(contentTags.contentItemId, contentItemId))

  if (tagNames.length === 0) return

  // Upsert tags
  const tagRows = await Promise.all(
    tagNames.map(async (name) => {
      const slug = name
        .toLowerCase()
        .replace(/\s+/g, "-")
        .replace(/[^a-z0-9-]/g, "")
      const existing = await db.select().from(tags).where(eq(tags.slug, slug)).limit(1)
      if (existing[0]) return existing[0]
      const inserted = await db.insert(tags).values({ name, slug }).returning()
      return inserted[0]
    }),
  )

  // Insert content_tags
  await db.insert(contentTags).values(
    tagRows
      .filter((tag): tag is NonNullable<typeof tag> => tag != null)
      .map((tag) => ({
        contentItemId,
        tagId: tag.id,
      })),
  )
}

// ── Translation helpers ──────────────────────────────────────────────────────

export async function listTranslations(contentItemId: string): Promise<ContentTranslation[]> {
  const rows = await db
    .select()
    .from(contentTranslations)
    .where(eq(contentTranslations.contentItemId, contentItemId))
    .orderBy(desc(contentTranslations.updatedAt))

  return rows as ContentTranslation[]
}

export async function listTranslationsForMany(
  contentItemIds: string[],
): Promise<Map<string, ContentTranslation[]>> {
  const map = new Map<string, ContentTranslation[]>()
  if (contentItemIds.length === 0) return map

  const rows = await db
    .select()
    .from(contentTranslations)
    .where(inArray(contentTranslations.contentItemId, contentItemIds))
    .orderBy(desc(contentTranslations.updatedAt))

  for (const row of rows as ContentTranslation[]) {
    const list = map.get(row.contentItemId)
    if (list) list.push(row)
    else map.set(row.contentItemId, [row])
  }
  return map
}

export async function getTranslation(
  contentItemId: string,
  locale: string,
): Promise<ContentTranslation | null> {
  const rows = await db
    .select()
    .from(contentTranslations)
    .where(
      and(
        eq(contentTranslations.contentItemId, contentItemId),
        eq(contentTranslations.locale, locale),
      ),
    )
    .limit(1)

  return (rows[0] as ContentTranslation) ?? null
}

export async function upsertTranslation(data: {
  contentItemId: string
  locale: string
  title: string
  summary?: string | null
  body: string
  seoTitle?: string | null
  seoDescription?: string | null
}): Promise<ContentTranslation> {
  const rows = await db
    .insert(contentTranslations)
    .values({
      contentItemId: data.contentItemId,
      locale: data.locale,
      title: data.title,
      summary: data.summary ?? null,
      body: data.body,
      seoTitle: data.seoTitle ?? null,
      seoDescription: data.seoDescription ?? null,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: [contentTranslations.contentItemId, contentTranslations.locale],
      set: {
        title: data.title,
        summary: data.summary ?? null,
        body: data.body,
        seoTitle: data.seoTitle ?? null,
        seoDescription: data.seoDescription ?? null,
        updatedAt: new Date(),
      },
    })
    .returning()

  const saved = rows[0] as ContentTranslation
  const [parent, allTrs] = await Promise.all([
    getContentById(data.contentItemId),
    listTranslations(data.contentItemId),
  ])
  if (parent) {
    await syncOutgoingKnowledgeLinks("content", data.contentItemId, [
      parent.body,
      ...allTrs.map((t) => t.body),
    ]).catch((err) => {
      console.error("[KnowledgeLinks] Failed syncing links after upsertTranslation:", err)
    })
    void indexContentEmbeddings(data.contentItemId).catch((err) => {
      console.error("[Embeddings] Failed indexing embeddings after upsertTranslation:", err)
    })
  }
  return saved
}

export async function deleteTranslation(contentItemId: string, locale: string): Promise<void> {
  await db
    .delete(contentTranslations)
    .where(
      and(
        eq(contentTranslations.contentItemId, contentItemId),
        eq(contentTranslations.locale, locale),
      ),
    )
  const [parent, allTrs] = await Promise.all([
    getContentById(contentItemId),
    listTranslations(contentItemId),
  ])
  if (parent) {
    await syncOutgoingKnowledgeLinks("content", contentItemId, [
      parent.body,
      ...allTrs.map((t) => t.body),
    ]).catch((err) => {
      console.error("[KnowledgeLinks] Failed syncing links after deleteTranslation:", err)
    })
    void indexContentEmbeddings(contentItemId).catch((err) => {
      console.error("[Embeddings] Failed reindexing after deleteTranslation:", err)
    })
  }
}
