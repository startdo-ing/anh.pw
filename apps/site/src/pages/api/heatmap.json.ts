import type { APIRoute } from "astro"
import { getHeatmapData } from "../../lib/models/content"

export const GET: APIRoute = async () => {
  const data = await getHeatmapData()
  return Response.json(data, {
    headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=3600" },
  })
}
