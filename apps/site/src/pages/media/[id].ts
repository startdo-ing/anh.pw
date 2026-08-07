import type { APIRoute } from "astro"

import { findMediaAsset } from "../../lib/media/storage"

/** Legacy local proxy — redirect to the public CDN URL. */
export const GET: APIRoute = async ({ params }) => {
  const id = params.id
  if (!id) {
    return new Response("Not found", { status: 404 })
  }

  const asset = await findMediaAsset(id)
  if (!asset?.cdnUrl) {
    return new Response("Not found", { status: 404 })
  }

  return Response.redirect(asset.cdnUrl, 302)
}
