import { readFile } from "node:fs/promises"
import type { APIRoute } from "astro"

import { findMediaAsset } from "../../lib/media/storage"

export const GET: APIRoute = async ({ params }) => {
  const id = params.id
  if (!id) {
    return new Response("Not found", { status: 404 })
  }

  const asset = await findMediaAsset(id)
  if (!asset) {
    return new Response("Not found", { status: 404 })
  }

  const data = await readFile(asset.storagePath)
  return new Response(data, {
    headers: {
      "Content-Type": asset.mime,
      "Cache-Control": "public, max-age=86400",
    },
  })
}
