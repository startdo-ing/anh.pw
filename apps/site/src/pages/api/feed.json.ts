import type { APIRoute } from "astro"
import type { ContentType } from "../../lib/models/content"
import { getFeedPage } from "../../lib/models/content"

export const GET: APIRoute = async ({ url }) => {
  const type = url.searchParams.get("type") as ContentType | null
  const tag = url.searchParams.get("tag") ?? undefined
  const cursor = url.searchParams.get("cursor") ?? undefined
  const dateParam = url.searchParams.get("date")
  const before = dateParam ? new Date(dateParam) : undefined

  const { items, nextCursor } = await getFeedPage({
    type: type ?? undefined,
    tag,
    cursor,
    before,
  })

  return Response.json(
    { items, nextCursor },
    { headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300" } },
  )
}
