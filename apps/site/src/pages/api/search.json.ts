import type { APIRoute } from "astro"

import { getBlockPosition } from "../../lib/content/layout"
import { searchPublished } from "../../lib/content/repository"

export const GET: APIRoute = async ({ url }) => {
  const q = url.searchParams.get("q") ?? ""
  const items = await searchPublished(q)

  const results = items.map((item) => {
    const pos = getBlockPosition(item)
    const basePath = item.type === "post" ? "/daily" : item.type === "quote" ? "/quotes" : "/links"
    return {
      id: item.id,
      type: item.type,
      slug: item.slug,
      title: item.title,
      summary: item.summary,
      tagNames: item.tagNames,
      x: pos.x,
      y: pos.y,
      url: `${basePath}/${item.slug}`,
    }
  })

  return new Response(JSON.stringify({ results }), {
    headers: { "Content-Type": "application/json" },
  })
}
