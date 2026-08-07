import type { APIRoute } from "astro"

import { deleteMediaAsset } from "../../../../../lib/media/storage"

export const POST: APIRoute = async ({ params }) => {
  const id = params.id
  if (!id) {
    return new Response("Not found", { status: 404 })
  }

  await deleteMediaAsset(id)

  return new Response(null, {
    status: 302,
    headers: { Location: "/dash/media" },
  })
}
