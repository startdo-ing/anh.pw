import { db } from "@anh-pw/db"
import { contentItems, contentTranslations, knowledgeLinks, memos } from "@anh-pw/db/schema"
import { and, asc, desc, eq, ilike, inArray, isNull, ne, or, sql } from "drizzle-orm"
import { getBodyExcerpt } from "../contentDisplay"
import {
  deriveMemoTitleAndDescription,
  isMemoMaturity,
  type KnowledgeEntityType,
  type MemoMaturity,
  parseUniqueKnowledgeRefs,
} from "../knowledge/refs"

export interface ResolvedKnowledgeRef {
  targetType: KnowledgeEntityType
  targetId: string
  status: "active" | "removed" | "unavailable"
  title: string
  description: string
  href: string | null
  slug: string | null
  contentType: string | null
  maturity: MemoMaturity | null
  updatedAt: string | null
}

export interface BacklinkItem {
  sourceType: KnowledgeEntityType
  sourceId: string
  title: string
  description: string
  href: string
  contentType: string | null
  maturity: MemoMaturity | null
  updatedAt: string
}

export interface KnowledgeSearchCandidate {
  type: KnowledgeEntityType
  id: string
  title: string
  description: string
  slug: string | null
  contentType: string | null
  maturity: MemoMaturity | null
  visibility: string | null
  status: string | null
}

const PUBLIC_CONTENT_STATUSES = new Set(["published", "public"])
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function escapeIlikePattern(value: string): string {
  return value.replace(/[\\%_]/g, "\\$&")
}

function isContentPubliclyVisible(status: string): boolean {
  return PUBLIC_CONTENT_STATUSES.has(status)
}

function buildContentHref(type: string, slug: string): string {
  if (type === "quote") return `/quotes/${slug}`
  return `/posts/${slug}`
}

function contentDescription(
  item: {
    summary?: string | null
    seoDescription?: string | null
    body?: string | null
  },
  resolvedTitles?: ReadonlyMap<string, string>,
): string {
  const raw =
    item.summary?.trim() ||
    item.seoDescription?.trim() ||
    getBodyExcerpt(item.body ?? "", 180, resolvedTitles) ||
    ""
  return raw.slice(0, 220)
}

/**
 * Sync outgoing `knowledge_links` rows whenever a content item or memo is created/updated.
 * Preserves removed-target flags for dangling references and snapshots current title/description.
 */
export async function syncOutgoingKnowledgeLinks(
  sourceType: KnowledgeEntityType,
  sourceId: string,
  markdownTexts: Array<string | null | undefined>,
): Promise<void> {
  const parsed = parseUniqueKnowledgeRefs(...markdownTexts).filter(
    (ref) => !(ref.targetType === sourceType && ref.targetId === sourceId),
  )

  const existing = await db
    .select()
    .from(knowledgeLinks)
    .where(and(eq(knowledgeLinks.sourceType, sourceType), eq(knowledgeLinks.sourceId, sourceId)))

  const nextKeys = new Set(parsed.map((r) => `${r.targetType}:${r.targetId}`))

  // Delete links that were removed from the source document
  const toDeleteIds = existing
    .filter((row) => !nextKeys.has(`${row.targetType}:${row.targetId}`))
    .map((row) => row.id)

  if (toDeleteIds.length > 0) {
    await db.delete(knowledgeLinks).where(inArray(knowledgeLinks.id, toDeleteIds))
  }

  if (parsed.length === 0) return

  const contentIds = parsed.filter((r) => r.targetType === "content").map((r) => r.targetId)
  const memoIds = parsed.filter((r) => r.targetType === "memo").map((r) => r.targetId)

  const [foundContents, foundMemos] = await Promise.all([
    contentIds.length > 0
      ? db
          .select({
            id: contentItems.id,
            slug: contentItems.slug,
            title: contentItems.title,
            summary: contentItems.summary,
            seoDescription: contentItems.seoDescription,
            body: contentItems.body,
          })
          .from(contentItems)
          .where(inArray(contentItems.id, contentIds))
      : Promise.resolve([]),
    memoIds.length > 0
      ? db
          .select({
            id: memos.id,
            content: memos.content,
            deletedAt: memos.deletedAt,
          })
          .from(memos)
          .where(inArray(memos.id, memoIds))
      : Promise.resolve([]),
  ])

  const contentById = new Map(foundContents.map((c) => [c.id, c]))
  const memoById = new Map(foundMemos.map((m) => [m.id, m]))
  const existingByKey = new Map(existing.map((row) => [`${row.targetType}:${row.targetId}`, row]))

  const now = new Date()
  const upsertRows: Array<typeof knowledgeLinks.$inferInsert> = []

  for (const ref of parsed) {
    const key = `${ref.targetType}:${ref.targetId}`
    const prev = existingByKey.get(key)

    let title = prev?.targetSnapshotTitle ?? ""
    let description = prev?.targetSnapshotDescription ?? ""
    let slug: string | null = prev?.targetSlug ?? null
    let isRemoved = true

    if (ref.targetType === "content") {
      const target = contentById.get(ref.targetId)
      if (target) {
        title = target.title
        description = contentDescription(target)
        slug = target.slug
        isRemoved = false
      }
    } else {
      const target = memoById.get(ref.targetId)
      if (target && !target.deletedAt) {
        const derived = deriveMemoTitleAndDescription(target.content)
        title = derived.title
        description = derived.description
        slug = null
        isRemoved = false
      } else if (target) {
        const derived = deriveMemoTitleAndDescription(target.content)
        title = title || derived.title
        description = description || derived.description
        isRemoved = true
      }
    }

    upsertRows.push({
      sourceType,
      sourceId,
      targetType: ref.targetType,
      targetId: ref.targetId,
      targetSnapshotTitle: title,
      targetSnapshotDescription: description,
      targetSlug: slug,
      isTargetRemoved: isRemoved,
      createdAt: prev?.createdAt ?? now,
      updatedAt: now,
    })
  }

  if (upsertRows.length > 0) {
    await db
      .insert(knowledgeLinks)
      .values(upsertRows)
      .onConflictDoUpdate({
        target: [
          knowledgeLinks.sourceType,
          knowledgeLinks.sourceId,
          knowledgeLinks.targetType,
          knowledgeLinks.targetId,
        ],
        set: {
          targetSnapshotTitle: sql`excluded.target_snapshot_title`,
          targetSnapshotDescription: sql`excluded.target_snapshot_description`,
          targetSlug: sql`excluded.target_slug`,
          isTargetRemoved: sql`excluded.is_target_removed`,
          updatedAt: sql`excluded.updated_at`,
        },
      })
  }
}

/**
 * Auto-sync incoming `knowledge_links` snapshots whenever a target article or note is updated/restored.
 */
export async function syncIncomingTargetMetadata(
  targetType: KnowledgeEntityType,
  targetId: string,
  snapshot: {
    title: string
    description: string
    slug?: string | null
    isRemoved?: boolean
  },
): Promise<void> {
  await db
    .update(knowledgeLinks)
    .set({
      targetSnapshotTitle: snapshot.title,
      targetSnapshotDescription: snapshot.description,
      targetSlug: snapshot.slug ?? null,
      isTargetRemoved: snapshot.isRemoved ?? false,
      updatedAt: new Date(),
    })
    .where(and(eq(knowledgeLinks.targetType, targetType), eq(knowledgeLinks.targetId, targetId)))
}

/**
 * Mark all incoming references to a deleted (or soft-deleted) target as removed,
 * preserving its last known title/description snapshot.
 */
export async function markKnowledgeTargetRemoved(
  targetType: KnowledgeEntityType,
  targetId: string,
): Promise<void> {
  await db
    .update(knowledgeLinks)
    .set({
      isTargetRemoved: true,
      updatedAt: new Date(),
    })
    .where(and(eq(knowledgeLinks.targetType, targetType), eq(knowledgeLinks.targetId, targetId)))
}

/**
 * Delete outgoing links when a source document is permanently removed.
 */
export async function removeKnowledgeLinksForSource(
  sourceType: KnowledgeEntityType,
  sourceId: string,
): Promise<void> {
  await db
    .delete(knowledgeLinks)
    .where(and(eq(knowledgeLinks.sourceType, sourceType), eq(knowledgeLinks.sourceId, sourceId)))
}

/** Batch-mark incoming references to deleted targets as removed. */
export async function markManyKnowledgeTargetsRemoved(
  targetType: KnowledgeEntityType,
  targetIds: string[],
): Promise<void> {
  if (targetIds.length === 0) return
  await db
    .update(knowledgeLinks)
    .set({ isTargetRemoved: true, updatedAt: new Date() })
    .where(
      and(eq(knowledgeLinks.targetType, targetType), inArray(knowledgeLinks.targetId, targetIds)),
    )
}

/** Batch-delete outgoing links for permanently deleted source documents. */
export async function removeManyKnowledgeLinksForSources(
  sourceType: KnowledgeEntityType,
  sourceIds: string[],
): Promise<void> {
  if (sourceIds.length === 0) return
  await db
    .delete(knowledgeLinks)
    .where(
      and(eq(knowledgeLinks.sourceType, sourceType), inArray(knowledgeLinks.sourceId, sourceIds)),
    )
}

/**
 * Resolve a batch of `[[...]]` references to live metadata + visibility-safe states.
 */
export async function resolveKnowledgeRefsMap(
  refs: Array<{ targetType: KnowledgeEntityType; targetId: string }>,
  options: { viewerIsAdmin?: boolean; locale?: string } = {},
): Promise<Map<string, ResolvedKnowledgeRef>> {
  const result = new Map<string, ResolvedKnowledgeRef>()
  if (refs.length === 0) return result

  const viewerIsAdmin = options.viewerIsAdmin === true
  const locale = options.locale

  const contentIds = [
    ...new Set(refs.filter((r) => r.targetType === "content").map((r) => r.targetId)),
  ]
  const memoIds = [...new Set(refs.filter((r) => r.targetType === "memo").map((r) => r.targetId))]

  const [foundContents, foundTranslations, foundMemos, snapshotRows] = await Promise.all([
    contentIds.length > 0
      ? db
          .select({
            id: contentItems.id,
            type: contentItems.type,
            slug: contentItems.slug,
            title: contentItems.title,
            summary: contentItems.summary,
            seoDescription: contentItems.seoDescription,
            body: contentItems.body,
            status: contentItems.status,
            updatedAt: contentItems.updatedAt,
          })
          .from(contentItems)
          .where(inArray(contentItems.id, contentIds))
      : Promise.resolve([]),
    contentIds.length > 0 && locale
      ? db
          .select({
            contentItemId: contentTranslations.contentItemId,
            title: contentTranslations.title,
            summary: contentTranslations.summary,
            seoDescription: contentTranslations.seoDescription,
            body: contentTranslations.body,
          })
          .from(contentTranslations)
          .where(
            and(
              inArray(contentTranslations.contentItemId, contentIds),
              eq(contentTranslations.locale, locale),
            ),
          )
      : Promise.resolve([]),
    memoIds.length > 0
      ? db
          .select({
            id: memos.id,
            content: memos.content,
            visibility: memos.visibility,
            maturity: memos.maturity,
            isArchived: memos.isArchived,
            deletedAt: memos.deletedAt,
            updatedAt: memos.updatedAt,
          })
          .from(memos)
          .where(inArray(memos.id, memoIds))
      : Promise.resolve([]),
    viewerIsAdmin
      ? db
          .select({
            targetType: knowledgeLinks.targetType,
            targetId: knowledgeLinks.targetId,
            targetSnapshotTitle: knowledgeLinks.targetSnapshotTitle,
            targetSnapshotDescription: knowledgeLinks.targetSnapshotDescription,
            targetSlug: knowledgeLinks.targetSlug,
          })
          .from(knowledgeLinks)
          .where(
            or(
              contentIds.length > 0
                ? and(
                    eq(knowledgeLinks.targetType, "content"),
                    inArray(knowledgeLinks.targetId, contentIds),
                  )
                : undefined,
              memoIds.length > 0
                ? and(
                    eq(knowledgeLinks.targetType, "memo"),
                    inArray(knowledgeLinks.targetId, memoIds),
                  )
                : undefined,
            ),
          )
          .orderBy(asc(knowledgeLinks.updatedAt))
      : Promise.resolve([]),
  ])

  const contentById = new Map(foundContents.map((c) => [c.id, c]))
  const transByContentId = new Map(foundTranslations.map((t) => [t.contentItemId, t]))
  const memoById = new Map(foundMemos.map((m) => [m.id, m]))
  const snapshotByKey = new Map(snapshotRows.map((s) => [`${s.targetType}:${s.targetId}`, s]))

  for (const ref of refs) {
    const key = `${ref.targetType}:${ref.targetId}`
    if (result.has(key)) continue
    const snap = snapshotByKey.get(key)

    if (ref.targetType === "content") {
      const item = contentById.get(ref.targetId)
      if (!item) {
        result.set(key, {
          targetType: "content",
          targetId: ref.targetId,
          status: "removed",
          title:
            viewerIsAdmin && snap?.targetSnapshotTitle
              ? snap.targetSnapshotTitle
              : "Removed article",
          description: viewerIsAdmin ? snap?.targetSnapshotDescription || "" : "",
          href: null,
          slug: viewerIsAdmin ? (snap?.targetSlug ?? null) : null,
          contentType: null,
          maturity: null,
          updatedAt: null,
        })
        continue
      }

      if (!viewerIsAdmin && !isContentPubliclyVisible(item.status)) {
        result.set(key, {
          targetType: "content",
          targetId: ref.targetId,
          status: "unavailable",
          title: "Private article",
          description: "",
          href: null,
          slug: null,
          contentType: null,
          maturity: null,
          updatedAt: null,
        })
        continue
      }

      const tr = transByContentId.get(item.id)
      const title = tr?.title?.trim() || item.title
      const description = contentDescription(tr ?? item)
      result.set(key, {
        targetType: "content",
        targetId: item.id,
        status: "active",
        title,
        description,
        href: buildContentHref(item.type, item.slug),
        slug: item.slug,
        contentType: item.type,
        maturity: null,
        updatedAt: item.updatedAt.toISOString(),
      })
    } else {
      const memo = memoById.get(ref.targetId)
      if (!memo || memo.deletedAt) {
        result.set(key, {
          targetType: "memo",
          targetId: ref.targetId,
          status: "removed",
          title:
            viewerIsAdmin && snap?.targetSnapshotTitle ? snap.targetSnapshotTitle : "Removed note",
          description: viewerIsAdmin ? snap?.targetSnapshotDescription || "" : "",
          href: null,
          slug: null,
          contentType: null,
          maturity: null,
          updatedAt: null,
        })
        continue
      }

      const isPublic = memo.visibility === "public" && !memo.isArchived
      if (!viewerIsAdmin && !isPublic) {
        result.set(key, {
          targetType: "memo",
          targetId: ref.targetId,
          status: "unavailable",
          title: "Private note",
          description: "",
          href: null,
          slug: null,
          contentType: null,
          maturity: null,
          updatedAt: null,
        })
        continue
      }

      const derived = deriveMemoTitleAndDescription(memo.content)
      result.set(key, {
        targetType: "memo",
        targetId: memo.id,
        status: "active",
        title: derived.title,
        description: derived.description,
        href: `/notes/${memo.id}`,
        slug: null,
        contentType: null,
        maturity: isMemoMaturity(memo.maturity) ? memo.maturity : "seedling",
        updatedAt: memo.updatedAt.toISOString(),
      })
    }
  }

  return result
}

/**
 * Fetch incoming backlinks ("Referenced by") for a given article or note,
 * enforcing visibility rules for public visitors.
 */
export async function getBacklinksForEntity(
  targetType: KnowledgeEntityType,
  targetId: string,
  options: { viewerIsAdmin?: boolean; locale?: string } = {},
): Promise<BacklinkItem[]> {
  const viewerIsAdmin = options.viewerIsAdmin === true
  const locale = options.locale

  const linkRows = await db
    .select({
      sourceType: knowledgeLinks.sourceType,
      sourceId: knowledgeLinks.sourceId,
    })
    .from(knowledgeLinks)
    .where(and(eq(knowledgeLinks.targetType, targetType), eq(knowledgeLinks.targetId, targetId)))

  if (linkRows.length === 0) return []

  const contentSourceIds = linkRows.filter((r) => r.sourceType === "content").map((r) => r.sourceId)
  const memoSourceIds = linkRows.filter((r) => r.sourceType === "memo").map((r) => r.sourceId)

  const [foundContents, foundTranslations, foundMemos] = await Promise.all([
    contentSourceIds.length > 0
      ? db
          .select({
            id: contentItems.id,
            type: contentItems.type,
            slug: contentItems.slug,
            title: contentItems.title,
            summary: contentItems.summary,
            seoDescription: contentItems.seoDescription,
            body: contentItems.body,
            status: contentItems.status,
            updatedAt: contentItems.updatedAt,
          })
          .from(contentItems)
          .where(inArray(contentItems.id, contentSourceIds))
      : Promise.resolve([]),
    contentSourceIds.length > 0 && locale
      ? db
          .select({
            contentItemId: contentTranslations.contentItemId,
            title: contentTranslations.title,
            summary: contentTranslations.summary,
            seoDescription: contentTranslations.seoDescription,
            body: contentTranslations.body,
          })
          .from(contentTranslations)
          .where(
            and(
              inArray(contentTranslations.contentItemId, contentSourceIds),
              eq(contentTranslations.locale, locale),
            ),
          )
      : Promise.resolve([]),
    memoSourceIds.length > 0
      ? db
          .select({
            id: memos.id,
            content: memos.content,
            visibility: memos.visibility,
            maturity: memos.maturity,
            isArchived: memos.isArchived,
            deletedAt: memos.deletedAt,
            updatedAt: memos.updatedAt,
          })
          .from(memos)
          .where(inArray(memos.id, memoSourceIds))
      : Promise.resolve([]),
  ])

  const transByContentId = new Map(foundTranslations.map((t) => [t.contentItemId, t]))

  // Filter visible sources first so we only resolve nested refs for visible backlinks
  const visibleContents = foundContents.filter(
    (item) => viewerIsAdmin || isContentPubliclyVisible(item.status),
  )
  const visibleMemos = foundMemos.filter((memo) => {
    if (memo.deletedAt || memo.isArchived) return false
    const isPublic = memo.visibility === "public"
    return viewerIsAdmin || isPublic
  })

  // Batch-resolve any [[article:...]] / [[note:...]] tokens inside backlink source bodies
  // so "Referenced by" cards display clean resolved titles instead of raw UUID tokens.
  const nestedBodies: Array<string | null | undefined> = []
  for (const item of visibleContents) {
    const tr = transByContentId.get(item.id)
    const active = tr ?? item
    if (!active.summary?.trim() && !active.seoDescription?.trim()) {
      nestedBodies.push(active.body)
    }
  }
  for (const memo of visibleMemos) {
    nestedBodies.push(memo.content)
  }

  const nestedRefs = parseUniqueKnowledgeRefs(...nestedBodies)
  const resolvedTitles = new Map<string, string>()
  if (nestedRefs.length > 0) {
    const resolvedMap = await resolveKnowledgeRefsMap(nestedRefs, { viewerIsAdmin, locale })
    for (const [key, ref] of resolvedMap) {
      if (ref.status === "active" && ref.title) {
        resolvedTitles.set(key, ref.title)
      }
    }
  }

  const backlinks: BacklinkItem[] = []

  for (const item of visibleContents) {
    const tr = transByContentId.get(item.id)
    backlinks.push({
      sourceType: "content",
      sourceId: item.id,
      title: tr?.title?.trim() || item.title,
      description: contentDescription(tr ?? item, resolvedTitles),
      href: buildContentHref(item.type, item.slug),
      contentType: item.type,
      maturity: null,
      updatedAt: item.updatedAt.toISOString(),
    })
  }

  for (const memo of visibleMemos) {
    const derived = deriveMemoTitleAndDescription(memo.content, resolvedTitles)
    backlinks.push({
      sourceType: "memo",
      sourceId: memo.id,
      title: derived.title,
      description: derived.description,
      href: `/notes/${memo.id}`,
      contentType: null,
      maturity: isMemoMaturity(memo.maturity) ? memo.maturity : "seedling",
      updatedAt: memo.updatedAt.toISOString(),
    })
  }

  backlinks.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  return backlinks
}

/**
 * Search articles and non-deleted notes for the `[[` autocomplete picker (admin only).
 */
export async function searchKnowledgeTargets(
  query: string,
  options: { limit?: number; excludeId?: string } = {},
): Promise<KnowledgeSearchCandidate[]> {
  const limit = Math.min(Math.max(options.limit ?? 12, 1), 30)
  const trimmed = query.trim().slice(0, 120)
  const escaped = trimmed ? `%${escapeIlikePattern(trimmed)}%` : ""
  const safeExcludeId =
    options.excludeId && UUID_RE.test(options.excludeId) ? options.excludeId : undefined
  const half = Math.ceil(limit / 2)

  const contentWhere = [
    safeExcludeId ? ne(contentItems.id, safeExcludeId) : undefined,
    escaped
      ? or(
          ilike(contentItems.title, escaped),
          ilike(contentItems.summary, escaped),
          ilike(contentItems.slug, escaped),
        )
      : undefined,
  ].filter(Boolean)

  const memoWhere = [
    isNull(memos.deletedAt),
    eq(memos.isArchived, false),
    sql`COALESCE(${memos.metadata} @> '{"inbox": true}'::jsonb, false) = false`,
    safeExcludeId ? ne(memos.id, safeExcludeId) : undefined,
    escaped ? ilike(memos.content, escaped) : undefined,
  ].filter(Boolean)

  const [foundContents, foundMemos] = await Promise.all([
    db
      .select({
        id: contentItems.id,
        type: contentItems.type,
        slug: contentItems.slug,
        title: contentItems.title,
        summary: contentItems.summary,
        seoDescription: contentItems.seoDescription,
        body: contentItems.body,
        status: contentItems.status,
        updatedAt: contentItems.updatedAt,
      })
      .from(contentItems)
      .where(contentWhere.length > 0 ? and(...contentWhere) : undefined)
      .orderBy(desc(contentItems.updatedAt))
      .limit(half),
    db
      .select({
        id: memos.id,
        content: memos.content,
        visibility: memos.visibility,
        maturity: memos.maturity,
        updatedAt: memos.updatedAt,
      })
      .from(memos)
      .where(and(...memoWhere))
      .orderBy(desc(memos.updatedAt))
      .limit(half),
  ])

  const results: Array<KnowledgeSearchCandidate & { _sort: number }> = [
    ...foundContents.map((c) => ({
      type: "content" as const,
      id: c.id,
      title: c.title,
      description: contentDescription(c),
      slug: c.slug,
      contentType: c.type,
      maturity: null,
      visibility: null,
      status: c.status,
      _sort: c.updatedAt.getTime(),
    })),
    ...foundMemos.map((m) => {
      const derived = deriveMemoTitleAndDescription(m.content)
      return {
        type: "memo" as const,
        id: m.id,
        title: derived.title,
        description: derived.description,
        slug: null,
        contentType: null,
        maturity: isMemoMaturity(m.maturity) ? m.maturity : "seedling",
        visibility: m.visibility,
        status: null,
        _sort: m.updatedAt.getTime(),
      }
    }),
  ]

  results.sort((a, b) => b._sort - a._sort)
  return results.slice(0, limit).map(({ _sort: _ignored, ...item }) => item)
}
