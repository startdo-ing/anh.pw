import type { APIRoute } from "astro"

import { CACHE_SHORT } from "../../lib/http/cacheControl"
import { findMediaAsset } from "../../lib/media/storage"

/** Legacy local proxy — redirect to the public CDN URL. */
export const GET: APIRoute = async ({ params }) => {
  const id = params.id
  if (!id) {
    return new Response("Not found", {
      status: 404,
      headers: { "Cache-Control": CACHE_SHORT },
    })
  }

  const asset = await findMediaAsset(id)
  if (!asset?.cdnUrl) {
    return new Response("Not found", {
      status: 404,
      headers: { "Cache-Control": CACHE_SHORT },
    })
  }

  return new Response(null, {
    status: 302,
    headers: {
      Location: asset.cdnUrl,
      "Cache-Control": CACHE_SHORT,
    },
  })
}
