import type { APIRoute } from "astro"
import { db } from "@anh-pw/db"
import { contentItems, contentTags, tags } from "@anh-pw/db/schema"
import { and, eq, ilike, or, sql } from "drizzle-orm"

export const GET: APIRoute = async ({ url }) => {
  const q = url.searchParams.get("q")?.trim()
  if (!q || q.length < 2) {
    return Response.json({ results: [] })
  }

  const pattern = `%${q}%`

  const rows = await db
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
        eq(contentItems.status, "published"),
        or(
          ilike(contentItems.title, pattern),
          ilike(contentItems.body, pattern),
          ilike(contentItems.summary, pattern),
        ),
      ),
    )
    .limit(10)

  return Response.json({ results: rows })
}
