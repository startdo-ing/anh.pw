import type { APIRoute } from "astro"

import { renderMarkdown } from "../../lib/content/markdown"
import { type ContentType, findPublishedBySlug } from "../../lib/content/repository"

export const GET: APIRoute = async ({ url }) => {
  const type = url.searchParams.get("type") as ContentType | null
  const slug = url.searchParams.get("slug")

  if (!type || !slug) {
    return new Response(JSON.stringify({ error: "type and slug required" }), { status: 400 })
  }

  const item = await findPublishedBySlug(type, slug)
  if (!item) {
    return new Response(JSON.stringify({ error: "Not found" }), { status: 404 })
  }

  const html = renderMarkdown(item.body)
  return new Response(
    JSON.stringify({
      title: item.title,
      summary: item.summary,
      html,
      externalUrl: item.externalUrl,
      tagNames: item.tagNames,
      publishedAt: item.publishedAt?.toISOString() ?? null,
    }),
    { headers: { "Content-Type": "application/json" } },
  )
}
