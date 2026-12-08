import { db } from "@anh-pw/db"
import {
  contentItems,
  contentTranslations,
  knowledgeEmbeddings,
  knowledgeLinks,
  memos,
} from "@anh-pw/db/schema"
import { and, eq, inArray, isNull, notInArray, or, sql } from "drizzle-orm"
import {
  chunkDocumentText,
  cosineSimilarity,
  createEmbeddings,
  getEmbeddingConfig,
  hashChunkContent,
} from "../ai/embeddings"
import { DEFAULT_LOCALE, resolveContentLocalization } from "../i18n"
import {
  deriveMemoTitleAndDescription,
  isMemoMaturity,
  type KnowledgeEntityType,
  type MemoMaturity,
} from "../knowledge/refs"

const PUBLIC_CONTENT_STATUSES = new Set(["public", "published"])

export interface SemanticChunkHit {
  entityType: KnowledgeEntityType
  entityId: string
  locale: string
  chunkIndex: number
  title: string
  href: string
  chunkText: string
  score: number
}

export interface RelatedKnowledgeItem {
  entityType: KnowledgeEntityType
  entityId: string
  title: string
  description: string
  href: string
  contentType: string | null
  maturity: MemoMaturity | null
  score: number
}

function buildContentHref(type: string, slug: string): string {
  return type === "quote" ? `/quotes/${slug}` : `/posts/${slug}`
}

async function tryWritePgVector(rowId: string, vector: number[]): Promise<void> {
  if (vector.length !== 1536) return
  try {
    const literal = `[${vector.join(",")}]`
    await db.execute(
      sql`UPDATE knowledge_embeddings SET embedding_vec = ${literal}::vector WHERE id = ${rowId}`,
    )
  } catch {
    // pgvector extension/column not present on this Postgres instance; JSONB column handles fallback.
  }
}

/** Delete all embeddings belonging to an entity (e.g., on delete, unpublish, or private). */
export async function purgeEntityEmbeddings(
  entityType: KnowledgeEntityType,
  entityId: string,
): Promise<void> {
  await db
    .delete(knowledgeEmbeddings)
    .where(
      and(
        eq(knowledgeEmbeddings.entityType, entityType),
        eq(knowledgeEmbeddings.entityId, entityId),
      ),
    )
}

/** Batch-delete embeddings for multiple entities of the same type. */
export async function purgeManyEntityEmbeddings(
  entityType: KnowledgeEntityType,
  entityIds: string[],
): Promise<void> {
  if (entityIds.length === 0) return
  await db
    .delete(knowledgeEmbeddings)
    .where(
      and(
        eq(knowledgeEmbeddings.entityType, entityType),
        inArray(knowledgeEmbeddings.entityId, entityIds),
      ),
    )
}

async function upsertLocaleChunks(params: {
  entityType: KnowledgeEntityType
  entityId: string
  locale: string
  title: string
  href: string
  body: string
}): Promise<number> {
  const chunks = chunkDocumentText(params.title, params.body)
  if (chunks.length === 0) {
    await db
      .delete(knowledgeEmbeddings)
      .where(
        and(
          eq(knowledgeEmbeddings.entityType, params.entityType),
          eq(knowledgeEmbeddings.entityId, params.entityId),
          eq(knowledgeEmbeddings.locale, params.locale),
        ),
      )
    return 0
  }

  const cfg = await getEmbeddingConfig()
  const existing = await db
    .select({
      id: knowledgeEmbeddings.id,
      chunkIndex: knowledgeEmbeddings.chunkIndex,
      contentHash: knowledgeEmbeddings.contentHash,
    })
    .from(knowledgeEmbeddings)
    .where(
      and(
        eq(knowledgeEmbeddings.entityType, params.entityType),
        eq(knowledgeEmbeddings.entityId, params.entityId),
        eq(knowledgeEmbeddings.locale, params.locale),
      ),
    )

  // Always prune trailing stale chunks even if re-embedding fails
  const staleIds = existing.filter((row) => row.chunkIndex >= chunks.length).map((row) => row.id)
  if (staleIds.length > 0) {
    await db.delete(knowledgeEmbeddings).where(inArray(knowledgeEmbeddings.id, staleIds))
  }

  const existingByIdx = new Map(existing.map((e) => [e.chunkIndex, e]))
  const toEmbed: Array<{ index: number; text: string; hash: string }> = []
  const unchangedIds: string[] = []

  for (let i = 0; i < chunks.length; i++) {
    const text = chunks[i] ?? ""
    const hash = hashChunkContent(text, cfg.model)
    const prev = existingByIdx.get(i)
    if (!prev || prev.contentHash !== hash) {
      toEmbed.push({ index: i, text, hash })
    } else {
      unchangedIds.push(prev.id)
    }
  }

  // Always keep denormalized title/href fresh on unchanged chunks
  if (unchangedIds.length > 0) {
    await db
      .update(knowledgeEmbeddings)
      .set({ title: params.title, href: params.href, updatedAt: new Date() })
      .where(inArray(knowledgeEmbeddings.id, unchangedIds))
  }

  if (toEmbed.length > 0) {
    const embedded = await createEmbeddings(toEmbed.map((c) => c.text))
    if (!embedded) return unchangedIds.length

    const now = new Date()
    for (let i = 0; i < toEmbed.length; i++) {
      const target = toEmbed[i]
      const vector = embedded.vectors[i]
      if (!target || !vector) continue

      const [saved] = await db
        .insert(knowledgeEmbeddings)
        .values({
          entityType: params.entityType,
          entityId: params.entityId,
          locale: params.locale,
          chunkIndex: target.index,
          contentHash: target.hash,
          title: params.title,
          href: params.href,
          chunkText: target.text,
          embedding: vector,
          dimensions: embedded.dimensions,
          model: embedded.model,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: [
            knowledgeEmbeddings.entityType,
            knowledgeEmbeddings.entityId,
            knowledgeEmbeddings.locale,
            knowledgeEmbeddings.chunkIndex,
          ],
          set: {
            contentHash: target.hash,
            title: params.title,
            href: params.href,
            chunkText: target.text,
            embedding: vector,
            dimensions: embedded.dimensions,
            model: embedded.model,
            updatedAt: now,
          },
        })
        .returning({ id: knowledgeEmbeddings.id })

      if (saved?.id) {
        await tryWritePgVector(saved.id, vector)
      }
    }
  }

  return chunks.length
}

/** Index a published content item (always primary language + all secondary translations), or purge if non-public. */
export async function indexContentEmbeddings(contentId: string): Promise<number> {
  const [item] = await db.select().from(contentItems).where(eq(contentItems.id, contentId)).limit(1)

  if (!item || !PUBLIC_CONTENT_STATUSES.has(item.status)) {
    await purgeEntityEmbeddings("content", contentId)
    return 0
  }

  const href = buildContentHref(item.type, item.slug)
  const translations = await db
    .select()
    .from(contentTranslations)
    .where(eq(contentTranslations.contentItemId, item.id))

  let totalChunks = 0
  const primaryLocale = item.primaryLanguage || DEFAULT_LOCALE
  const activeLocales = new Set<string>([primaryLocale])

  // Always index the primary language from content_items
  totalChunks += await upsertLocaleChunks({
    entityType: "content",
    entityId: item.id,
    locale: primaryLocale,
    title: item.title,
    href,
    body: [item.summary, item.body].filter(Boolean).join("\n\n"),
  })

  // Also index every secondary translation
  for (const tr of translations) {
    if (tr.locale === primaryLocale) continue
    activeLocales.add(tr.locale)
    totalChunks += await upsertLocaleChunks({
      entityType: "content",
      entityId: item.id,
      locale: tr.locale,
      title: tr.title,
      href,
      body: [tr.summary, tr.body].filter(Boolean).join("\n\n"),
    })
  }

  // Prune any stale locales (e.g., deleted translations or changed primaryLanguage)
  await db
    .delete(knowledgeEmbeddings)
    .where(
      and(
        eq(knowledgeEmbeddings.entityType, "content"),
        eq(knowledgeEmbeddings.entityId, item.id),
        notInArray(knowledgeEmbeddings.locale, [...activeLocales]),
      ),
    )

  return totalChunks
}

/** Index a public non-deleted memo, or purge it if private/protected/archived/deleted. */
export async function indexMemoEmbeddings(memoId: string): Promise<number> {
  const [memo] = await db.select().from(memos).where(eq(memos.id, memoId)).limit(1)
  const isPublic = Boolean(
    memo && memo.visibility === "public" && !memo.isArchived && !memo.deletedAt,
  )

  if (!memo || !isPublic) {
    await purgeEntityEmbeddings("memo", memoId)
    return 0
  }

  const derived = deriveMemoTitleAndDescription(memo.content)
  return upsertLocaleChunks({
    entityType: "memo",
    entityId: memo.id,
    locale: "default",
    title: derived.title,
    href: `/notes/${memo.id}`,
    body: memo.content,
  })
}

let activeReindexPromise: Promise<{
  indexedContents: number
  indexedMemos: number
  totalChunks: number
}> | null = null

/** Reindex all published content items & public notes, pruning orphaned/non-public rows. */
export async function reindexAllPublicKnowledge(): Promise<{
  indexedContents: number
  indexedMemos: number
  totalChunks: number
}> {
  if (activeReindexPromise) return activeReindexPromise

  activeReindexPromise = (async () => {
    const [publicContents, publicMemos] = await Promise.all([
      db
        .select({ id: contentItems.id })
        .from(contentItems)
        .where(inArray(contentItems.status, ["public", "published"])),
      db
        .select({ id: memos.id })
        .from(memos)
        .where(
          and(eq(memos.visibility, "public"), eq(memos.isArchived, false), isNull(memos.deletedAt)),
        ),
    ])

    const publicContentIds = publicContents.map((c) => c.id)
    const publicMemoIds = publicMemos.map((m) => m.id)

    // Prune orphaned / unpublished / newly private rows
    if (publicContentIds.length > 0) {
      await db
        .delete(knowledgeEmbeddings)
        .where(
          and(
            eq(knowledgeEmbeddings.entityType, "content"),
            notInArray(knowledgeEmbeddings.entityId, publicContentIds),
          ),
        )
    } else {
      await db.delete(knowledgeEmbeddings).where(eq(knowledgeEmbeddings.entityType, "content"))
    }

    if (publicMemoIds.length > 0) {
      await db
        .delete(knowledgeEmbeddings)
        .where(
          and(
            eq(knowledgeEmbeddings.entityType, "memo"),
            notInArray(knowledgeEmbeddings.entityId, publicMemoIds),
          ),
        )
    } else {
      await db.delete(knowledgeEmbeddings).where(eq(knowledgeEmbeddings.entityType, "memo"))
    }

    let totalChunks = 0
    for (const c of publicContents) {
      totalChunks += await indexContentEmbeddings(c.id)
    }
    for (const m of publicMemos) {
      totalChunks += await indexMemoEmbeddings(m.id)
    }

    return {
      indexedContents: publicContents.length,
      indexedMemos: publicMemos.length,
      totalChunks,
    }
  })()

  try {
    return await activeReindexPromise
  } finally {
    activeReindexPromise = null
  }
}

/** Verify semantic hits against live public tables so unpublished/deleted items never leak. */
async function filterLivePublicHits(hits: SemanticChunkHit[]): Promise<SemanticChunkHit[]> {
  if (hits.length === 0) return []
  const contentIds = [
    ...new Set(hits.filter((h) => h.entityType === "content").map((h) => h.entityId)),
  ]
  const memoIds = [...new Set(hits.filter((h) => h.entityType === "memo").map((h) => h.entityId))]

  const [liveContents, liveMemos] = await Promise.all([
    contentIds.length > 0
      ? db
          .select({ id: contentItems.id })
          .from(contentItems)
          .where(
            and(
              inArray(contentItems.id, contentIds),
              inArray(contentItems.status, ["public", "published"]),
            ),
          )
      : Promise.resolve([]),
    memoIds.length > 0
      ? db
          .select({ id: memos.id })
          .from(memos)
          .where(
            and(
              inArray(memos.id, memoIds),
              eq(memos.visibility, "public"),
              eq(memos.isArchived, false),
              isNull(memos.deletedAt),
            ),
          )
      : Promise.resolve([]),
  ])

  const liveContentSet = new Set(liveContents.map((c) => c.id))
  const liveMemoSet = new Set(liveMemos.map((m) => m.id))

  return hits.filter((h) =>
    h.entityType === "content" ? liveContentSet.has(h.entityId) : liveMemoSet.has(h.entityId),
  )
}

async function queryNearestChunksByVector(
  queryVector: number[],
  options: { limit?: number; minScore?: number; excludeEntityKey?: string } = {},
): Promise<SemanticChunkHit[]> {
  const limit = options.limit ?? 12
  const minScore = options.minScore ?? 0.22

  // 1. Try native pgvector HNSW cosine distance if 1536-dim
  if (queryVector.length === 1536) {
    try {
      const literal = `[${queryVector.join(",")}]`
      const rows = (await db.execute(sql`
        SELECT
          entity_type AS "entityType",
          entity_id AS "entityId",
          locale,
          chunk_index AS "chunkIndex",
          title,
          href,
          chunk_text AS "chunkText",
          1 - (embedding_vec <=> ${literal}::vector) AS score
        FROM knowledge_embeddings
        WHERE embedding_vec IS NOT NULL
        ORDER BY embedding_vec <=> ${literal}::vector ASC
        LIMIT ${limit * 4}
      `)) as unknown as Array<Omit<SemanticChunkHit, "score"> & { score: number | string }>

      if (Array.isArray(rows) && rows.length > 0) {
        const normalized = rows
          .map((r) => ({ ...r, score: Number(r.score) }))
          .filter((r) => {
            if (
              options.excludeEntityKey &&
              `${r.entityType}:${r.entityId}` === options.excludeEntityKey
            ) {
              return false
            }
            return Number.isFinite(r.score) && r.score >= minScore
          })
        const live = await filterLivePublicHits(normalized)
        return live.slice(0, limit)
      }
    } catch {
      // Fall back to JSONB cosine similarity below
    }
  }

  // 2. Fallback: exact cosine similarity in JS over stored JSONB vectors
  const allRows = await db
    .select({
      entityType: knowledgeEmbeddings.entityType,
      entityId: knowledgeEmbeddings.entityId,
      locale: knowledgeEmbeddings.locale,
      chunkIndex: knowledgeEmbeddings.chunkIndex,
      title: knowledgeEmbeddings.title,
      href: knowledgeEmbeddings.href,
      chunkText: knowledgeEmbeddings.chunkText,
      embedding: knowledgeEmbeddings.embedding,
    })
    .from(knowledgeEmbeddings)
    .where(eq(knowledgeEmbeddings.dimensions, queryVector.length))

  const scored: SemanticChunkHit[] = []
  for (const row of allRows) {
    if (
      options.excludeEntityKey &&
      `${row.entityType}:${row.entityId}` === options.excludeEntityKey
    ) {
      continue
    }
    const score = cosineSimilarity(queryVector, row.embedding)
    if (score < minScore) continue
    scored.push({
      entityType: row.entityType,
      entityId: row.entityId,
      locale: row.locale,
      chunkIndex: row.chunkIndex,
      title: row.title,
      href: row.href,
      chunkText: row.chunkText,
      score,
    })
  }

  scored.sort((a, b) => b.score - a.score)
  const live = await filterLivePublicHits(scored.slice(0, limit * 2))
  return live.slice(0, limit)
}

/** Semantic vector search across all live-verified public articles & notes. */
export async function searchSemanticChunks(
  query: string,
  options: { limit?: number; minScore?: number } = {},
): Promise<SemanticChunkHit[]> {
  const trimmed = query.trim().slice(0, 500)
  if (trimmed.length < 2) return []

  const embedded = await createEmbeddings([trimmed])
  const queryVector = embedded?.vectors[0]
  if (!queryVector) return []

  return queryNearestChunksByVector(queryVector, options)
}

/**
 * Find semantically related public articles & notes for a given entity,
 * localized to `options.locale` and deduplicated against Phase 1 `knowledge_links`.
 */
export async function getRelatedKnowledgeItems(
  entityType: KnowledgeEntityType,
  entityId: string,
  options: { limit?: number; locale?: string } = {},
): Promise<RelatedKnowledgeItem[]> {
  const limit = options.limit ?? 4
  const locale = options.locale ?? DEFAULT_LOCALE

  const selfChunks = await db
    .select({
      locale: knowledgeEmbeddings.locale,
      embedding: knowledgeEmbeddings.embedding,
    })
    .from(knowledgeEmbeddings)
    .where(
      and(
        eq(knowledgeEmbeddings.entityType, entityType),
        eq(knowledgeEmbeddings.entityId, entityId),
        eq(knowledgeEmbeddings.chunkIndex, 0),
      ),
    )

  const seedChunk = selfChunks.find((c) => c.locale === locale) ?? selfChunks[0]
  if (!seedChunk?.embedding?.length) return []

  const explicitLinks = await db
    .select({
      sourceType: knowledgeLinks.sourceType,
      sourceId: knowledgeLinks.sourceId,
      targetType: knowledgeLinks.targetType,
      targetId: knowledgeLinks.targetId,
    })
    .from(knowledgeLinks)
    .where(
      or(
        and(eq(knowledgeLinks.sourceType, entityType), eq(knowledgeLinks.sourceId, entityId)),
        and(eq(knowledgeLinks.targetType, entityType), eq(knowledgeLinks.targetId, entityId)),
      ),
    )

  const excludeKeys = new Set<string>([`${entityType}:${entityId}`])
  for (const link of explicitLinks) {
    excludeKeys.add(`${link.sourceType}:${link.sourceId}`)
    excludeKeys.add(`${link.targetType}:${link.targetId}`)
  }

  const hits = await queryNearestChunksByVector(seedChunk.embedding, {
    limit: limit * 4,
    minScore: 0.35,
    excludeEntityKey: `${entityType}:${entityId}`,
  })

  const bestByEntity = new Map<string, SemanticChunkHit>()
  for (const hit of hits) {
    const key = `${hit.entityType}:${hit.entityId}`
    if (excludeKeys.has(key)) continue
    const prev = bestByEntity.get(key)
    if (!prev || hit.score > prev.score) {
      bestByEntity.set(key, hit)
    }
  }

  const topEntities = [...bestByEntity.values()].sort((a, b) => b.score - a.score).slice(0, limit)

  if (topEntities.length === 0) return []

  const contentIds = topEntities.filter((e) => e.entityType === "content").map((e) => e.entityId)
  const memoIds = topEntities.filter((e) => e.entityType === "memo").map((e) => e.entityId)

  const [foundContents, foundTranslations, foundMemos] = await Promise.all([
    contentIds.length > 0
      ? db
          .select({
            id: contentItems.id,
            type: contentItems.type,
            slug: contentItems.slug,
            title: contentItems.title,
            summary: contentItems.summary,
            body: contentItems.body,
            primaryLanguage: contentItems.primaryLanguage,
            allowedLanguages: contentItems.allowedLanguages,
            languageFallbacks: contentItems.languageFallbacks,
            status: contentItems.status,
          })
          .from(contentItems)
          .where(
            and(
              inArray(contentItems.id, contentIds),
              inArray(contentItems.status, ["public", "published"]),
            ),
          )
      : Promise.resolve([]),
    contentIds.length > 0
      ? db
          .select()
          .from(contentTranslations)
          .where(inArray(contentTranslations.contentItemId, contentIds))
      : Promise.resolve([]),
    memoIds.length > 0
      ? db
          .select({
            id: memos.id,
            content: memos.content,
            maturity: memos.maturity,
            visibility: memos.visibility,
            isArchived: memos.isArchived,
            deletedAt: memos.deletedAt,
          })
          .from(memos)
          .where(
            and(
              inArray(memos.id, memoIds),
              eq(memos.visibility, "public"),
              eq(memos.isArchived, false),
              isNull(memos.deletedAt),
            ),
          )
      : Promise.resolve([]),
  ])

  const transByContent = new Map<string, typeof foundTranslations>()
  for (const tr of foundTranslations) {
    const arr = transByContent.get(tr.contentItemId) ?? []
    arr.push(tr)
    transByContent.set(tr.contentItemId, arr)
  }

  const contentMap = new Map(foundContents.map((c) => [c.id, c]))
  const memoMap = new Map(foundMemos.map((m) => [m.id, m]))
  const related: RelatedKnowledgeItem[] = []

  for (const hit of topEntities) {
    if (hit.entityType === "content") {
      const c = contentMap.get(hit.entityId)
      if (!c) continue
      const localized = resolveContentLocalization(c, transByContent.get(c.id) ?? [], locale)
      related.push({
        entityType: "content",
        entityId: c.id,
        title: localized.activeContent.title,
        description: localized.activeContent.summary?.trim() || hit.chunkText.slice(0, 150),
        href: buildContentHref(c.type, c.slug),
        contentType: c.type,
        maturity: null,
        score: hit.score,
      })
    } else {
      const m = memoMap.get(hit.entityId)
      if (!m) continue
      const derived = deriveMemoTitleAndDescription(m.content)
      related.push({
        entityType: "memo",
        entityId: m.id,
        title: derived.title,
        description: derived.description,
        href: `/notes/${m.id}`,
        contentType: null,
        maturity: isMemoMaturity(m.maturity) ? m.maturity : "seedling",
        score: hit.score,
      })
    }
  }

  return related
}
