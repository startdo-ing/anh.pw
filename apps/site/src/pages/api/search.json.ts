import { db } from "@anh-pw/db"
import { contentItems, tags } from "@anh-pw/db/schema"
import type { APIRoute } from "astro"
import { and, ilike, inArray, or } from "drizzle-orm"
import { CACHE_SHORT } from "../../lib/http/cacheControl"

export const GET: APIRoute = async ({ url }) => {
  const q = url.searchParams.get("q")?.trim()
  if (!q || q.length < 2) {
    return Response.json({ results: [], tags: [] }, { headers: { "Cache-Control": CACHE_SHORT } })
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
        publishedAt: contentItems.publishedAt,
      })
      .from(contentItems)
      .where(
        and(
          inArray(contentItems.status, ["public", "published"]),
          or(
            ilike(contentItems.title, pattern),
            ilike(contentItems.body, pattern),
            ilike(contentItems.summary, pattern),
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

  return Response.json(
    {
      results: rows.map((row) => ({
        ...row,
        url: `/posts/${row.slug}`,
      })),
      tags: tagRows.map((tag) => ({
        ...tag,
        url: `/?tag=${encodeURIComponent(tag.slug)}`,
      })),
    },
    { headers: { "Cache-Control": CACHE_SHORT } },
  )
}
