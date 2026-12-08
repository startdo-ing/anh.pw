import { db } from "@anh-pw/db"
import { contentItems, contentTranslations, memos, tags } from "@anh-pw/db/schema"
import type { APIRoute } from "astro"
import { and, eq, ilike, inArray, isNull, or, sql } from "drizzle-orm"
import { fuseWithRrf } from "../../lib/ai/embeddings"
import { CACHE_NO_STORE, CACHE_SHORT } from "../../lib/http/cacheControl"
import { DEFAULT_LOCALE, isLocale, resolveContentLocalization } from "../../lib/i18n"
import { deriveMemoTitleAndDescription, isMemoMaturity } from "../../lib/knowledge/refs"
import { listTranslationsForMany } from "../../lib/models/content"
import { searchSemanticChunks } from "../../lib/models/knowledgeEmbeddings"
import { escapeIlikePattern } from "../../lib/models/knowledgeLinks"

interface SearchHit {
  id: string
  entityType: "content" | "memo"
  type: string
  slug: string | null
  title: string
  summary: string | null
  maturity: string | null
  publishedAt: Date | string | null
  url: string
}

// Lightweight bounded rate limiter for semantic embedding calls (30 req / 5 min per IP)
const SEMANTIC_WINDOW_MS = 5 * 60 * 1000
const SEMANTIC_MAX_PER_WINDOW = 30
const SEMANTIC_MAX_BUCKETS = 5_000
const semanticBuckets = new Map<string, { count: number; resetAt: number }>()

function allowSemanticSearch(ip: string): boolean {
  const now = Date.now()
  if (semanticBuckets.size >= SEMANTIC_MAX_BUCKETS) {
    for (const [k, v] of semanticBuckets) {
      if (v.resetAt <= now) semanticBuckets.delete(k)
    }
    if (semanticBuckets.size >= SEMANTIC_MAX_BUCKETS) {
      const oldest = semanticBuckets.keys().next().value
      if (oldest !== undefined) semanticBuckets.delete(oldest)
    }
  }
  const bucket = semanticBuckets.get(ip)
  if (!bucket || bucket.resetAt <= now) {
    semanticBuckets.set(ip, { count: 1, resetAt: now + SEMANTIC_WINDOW_MS })
    return true
  }
  if (bucket.count >= SEMANTIC_MAX_PER_WINDOW) return false
  bucket.count += 1
  return true
}

export const GET: APIRoute = async ({ url, locals, request, clientAddress }) => {
  const langParam = url.searchParams.get("lang")
  const hasExplicitLang = isLocale(langParam)
  const locale = hasExplicitLang ? langParam : (locals.locale ?? DEFAULT_LOCALE)
  const cacheControl = hasExplicitLang || locale === DEFAULT_LOCALE ? CACHE_SHORT : CACHE_NO_STORE

  const q = url.searchParams.get("q")?.trim().slice(0, 200)
  if (!q || q.length < 2) {
    return Response.json(
      { results: [], tags: [], mode: "hybrid" },
      { headers: { "Cache-Control": cacheControl } },
    )
  }

  const pattern = `%${escapeIlikePattern(q)}%`
  const clientIp = request.headers.get("cf-connecting-ip")?.trim() || clientAddress || "unknown"
  const hasLettersOrDigits = /[\p{L}\p{N}]/u.test(q)
  const shouldRunSemantic = hasLettersOrDigits && allowSemanticSearch(clientIp)

  const [contentRows, memoRows, tagRows, semanticChunks] = await Promise.all([
    db
      .select({
        id: contentItems.id,
        type: contentItems.type,
        slug: contentItems.slug,
        title: contentItems.title,
        summary: contentItems.summary,
        body: contentItems.body,
        publishedAt: contentItems.publishedAt,
        primaryLanguage: contentItems.primaryLanguage,
        allowedLanguages: contentItems.allowedLanguages,
        languageFallbacks: contentItems.languageFallbacks,
      })
      .from(contentItems)
      .where(
        and(
          inArray(contentItems.status, ["public", "published"]),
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
        ),
      )
      .limit(12),
    db
      .select({
        id: memos.id,
        content: memos.content,
        maturity: memos.maturity,
        createdAt: memos.createdAt,
      })
      .from(memos)
      .where(and(eqPublicMemo(), ilike(memos.content, pattern)))
      .limit(8),
    db
      .select({
        id: tags.id,
        name: tags.name,
        slug: tags.slug,
      })
      .from(tags)
      .where(or(ilike(tags.name, pattern), ilike(tags.slug, pattern)))
      .limit(8),
    shouldRunSemantic
      ? searchSemanticChunks(q, { limit: 16, minScore: 0.25 }).catch(() => [])
      : Promise.resolve([]),
  ])

  const kwContentIds = new Set(contentRows.map((r) => r.id))
  const kwMemoIds = new Set(memoRows.map((r) => r.id))

  const extraContentIds = [
    ...new Set(
      semanticChunks
        .filter((c) => c.entityType === "content" && !kwContentIds.has(c.entityId))
        .map((c) => c.entityId),
    ),
  ]
  const extraMemoIds = [
    ...new Set(
      semanticChunks
        .filter((c) => c.entityType === "memo" && !kwMemoIds.has(c.entityId))
        .map((c) => c.entityId),
    ),
  ]

  const [extraContents, extraMemos] = await Promise.all([
    extraContentIds.length > 0
      ? db
          .select({
            id: contentItems.id,
            type: contentItems.type,
            slug: contentItems.slug,
            title: contentItems.title,
            summary: contentItems.summary,
            body: contentItems.body,
            publishedAt: contentItems.publishedAt,
            primaryLanguage: contentItems.primaryLanguage,
            allowedLanguages: contentItems.allowedLanguages,
            languageFallbacks: contentItems.languageFallbacks,
          })
          .from(contentItems)
          .where(
            and(
              inArray(contentItems.id, extraContentIds),
              inArray(contentItems.status, ["public", "published"]),
            ),
          )
      : Promise.resolve([]),
    extraMemoIds.length > 0
      ? db
          .select({
            id: memos.id,
            content: memos.content,
            maturity: memos.maturity,
            createdAt: memos.createdAt,
          })
          .from(memos)
          .where(and(inArray(memos.id, extraMemoIds), eqPublicMemo()))
      : Promise.resolve([]),
  ])

  const allContents = [...contentRows, ...extraContents]
  const allMemos = [...memoRows, ...extraMemos]
  const translationsMap =
    allContents.length > 0 ? await listTranslationsForMany(allContents.map((r) => r.id)) : new Map()

  const contentHitById = new Map<string, SearchHit>()
  for (const row of allContents) {
    const resolved = resolveContentLocalization(row, translationsMap.get(row.id) ?? [], locale)
    contentHitById.set(row.id, {
      id: row.id,
      entityType: "content",
      type: row.type,
      slug: row.slug,
      title: resolved.activeContent.title,
      summary: resolved.activeContent.summary,
      maturity: null,
      publishedAt: row.publishedAt,
      url: row.type === "quote" ? `/quotes/${row.slug}` : `/posts/${row.slug}`,
    })
  }

  const memoHitById = new Map<string, SearchHit>()
  for (const m of allMemos) {
    const derived = deriveMemoTitleAndDescription(m.content)
    memoHitById.set(m.id, {
      id: m.id,
      entityType: "memo",
      type: "note",
      slug: null,
      title: derived.title,
      summary: derived.description || null,
      maturity: isMemoMaturity(m.maturity) ? m.maturity : "seedling",
      publishedAt: m.createdAt,
      url: `/notes/${m.id}`,
    })
  }

  const keywordRanked: SearchHit[] = [
    ...contentRows.map((r) => contentHitById.get(r.id)).filter((x): x is SearchHit => Boolean(x)),
    ...memoRows.map((m) => memoHitById.get(m.id)).filter((x): x is SearchHit => Boolean(x)),
  ]

  const seenSemantic = new Set<string>()
  const semanticRanked: SearchHit[] = []
  for (const chunk of semanticChunks) {
    const key = `${chunk.entityType}:${chunk.entityId}`
    if (seenSemantic.has(key)) continue
    seenSemantic.add(key)
    const hit =
      chunk.entityType === "content"
        ? contentHitById.get(chunk.entityId)
        : memoHitById.get(chunk.entityId)
    if (hit) semanticRanked.push(hit)
  }

  const fused = fuseWithRrf([
    { items: keywordRanked, getKey: (x) => `${x.entityType}:${x.id}`, weight: 1.0 },
    { items: semanticRanked, getKey: (x) => `${x.entityType}:${x.id}`, weight: 0.9 },
  ])

  return Response.json(
    {
      mode: semanticRanked.length > 0 ? "hybrid" : "keyword",
      results: fused.slice(0, 16).map((f) => f.item),
      tags: tagRows.map((tag) => ({
        ...tag,
        url: `/?tag=${encodeURIComponent(tag.slug)}`,
      })),
    },
    { headers: { "Cache-Control": cacheControl } },
  )
}

function eqPublicMemo() {
  return and(eq(memos.visibility, "public"), eq(memos.isArchived, false), isNull(memos.deletedAt))
}
