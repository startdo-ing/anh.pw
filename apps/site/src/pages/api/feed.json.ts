import type { APIRoute } from "astro"
import { isContentType } from "../../lib/contentTypes"
import { CACHE_FEED } from "../../lib/http/cacheControl"
import { getFeedPage } from "../../lib/models/content"

export const GET: APIRoute = async ({ url }) => {
  const rawType = url.searchParams.get("type")
  const type = rawType && isContentType(rawType) ? rawType : undefined
  const tag = url.searchParams.get("tag") ?? undefined
  const q = url.searchParams.get("q") ?? undefined
  const cursor = url.searchParams.get("cursor") ?? undefined
  const dateParam = url.searchParams.get("date")
  const before = dateParam ? new Date(dateParam) : undefined
  const limitParam = Number(url.searchParams.get("limit"))
  const limit = Number.isFinite(limitParam) && limitParam > 0 ? limitParam : undefined

  const { items, nextCursor } = await getFeedPage({
    type,
    tag,
    q,
    limit,
    cursor,
    before,
  })

  return Response.json({ items, nextCursor }, { headers: { "Cache-Control": CACHE_FEED } })
}
