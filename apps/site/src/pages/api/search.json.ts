import { db } from "@anh-pw/db"
import { contentItems, contentTranslations, tags } from "@anh-pw/db/schema"
import type { APIRoute } from "astro"
import { and, ilike, inArray, or, sql } from "drizzle-orm"
import { CACHE_NO_STORE, CACHE_SHORT } from "../../lib/http/cacheControl"
import { DEFAULT_LOCALE, isLocale, resolveContentLocalization } from "../../lib/i18n"
import { listTranslationsForMany } from "../../lib/models/content"

export const GET: APIRoute = async ({ url, locals }) => {
  const langParam = url.searchParams.get("lang")
  const hasExplicitLang = isLocale(langParam)
  const locale = hasExplicitLang ? langParam : (locals.locale ?? DEFAULT_LOCALE)
  const cacheControl = hasExplicitLang || locale === DEFAULT_LOCALE ? CACHE_SHORT : CACHE_NO_STORE

  const q = url.searchParams.get("q")?.trim()
  if (!q || q.length < 2) {
    return Response.json({ results: [], tags: [] }, { headers: { "Cache-Control": cacheControl } })
  }

  const pattern = `%${q}%`

  const [rows, tagRows] = await Promise.all([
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
        id: tags.id,
        name: tags.name,
        slug: tags.slug,
      })
      .from(tags)
      .where(or(ilike(tags.name, pattern), ilike(tags.slug, pattern)))
      .limit(8),
  ])

  const translationsMap =
    rows.length > 0 ? await listTranslationsForMany(rows.map((r) => r.id)) : new Map()

  return Response.json(
    {
      results: rows.map((row) => {
        const resolved = resolveContentLocalization(row, translationsMap.get(row.id) ?? [], locale)
        return {
          id: row.id,
          type: row.type,
          slug: row.slug,
          title: resolved.activeContent.title,
          summary: resolved.activeContent.summary,
          publishedAt: row.publishedAt,
          url: `/posts/${row.slug}`,
        }
      }),
      tags: tagRows.map((tag) => ({
        ...tag,
        url: `/?tag=${encodeURIComponent(tag.slug)}`,
      })),
    },
    { headers: { "Cache-Control": cacheControl } },
  )
}
