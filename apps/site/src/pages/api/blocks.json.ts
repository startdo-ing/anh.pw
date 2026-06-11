import type { APIRoute } from "astro"

import { getBlockPosition } from "../../lib/content/layout"
import {
  type ContentType,
  listPublishedContent,
  listRandomPublished,
} from "../../lib/content/repository"

export const GET: APIRoute = async ({ url }) => {
  const type = url.searchParams.get("type") as ContentType | null
  const random = url.searchParams.get("random") === "true"
  const limit = Number(url.searchParams.get("limit") ?? "12")

  let items = random
    ? await listRandomPublished(Number.isFinite(limit) ? limit : 12)
    : await listPublishedContent(type ?? undefined)

  if (type && random) {
    items = items.filter((i) => i.type === type)
  }

  const blocks = items.map((item) => {
    const pos = getBlockPosition(item)
    const basePath = item.type === "post" ? "/daily" : item.type === "quote" ? "/quotes" : "/links"
    return {
      id: item.id,
      type: item.type,
      slug: item.slug,
      title: item.title,
      summary: item.summary,
      externalUrl: item.externalUrl,
      tagNames: item.tagNames,
      x: pos.x,
      y: pos.y,
      url: `${basePath}/${item.slug}`,
    }
  })

  return new Response(JSON.stringify({ blocks }), {
    headers: { "Content-Type": "application/json" },
  })
}
