import type { APIRoute } from "astro"
import { CACHE_HEATMAP } from "../../lib/http/cacheControl"
import { getHeatmapData } from "../../lib/models/content"

export const GET: APIRoute = async () => {
  const data = await getHeatmapData()
  return Response.json(data, {
    headers: { "Cache-Control": CACHE_HEATMAP },
  })
}
