import type { APIRoute } from "astro"

import { togglePublish } from "../../../../../lib/content/repository"

export const POST: APIRoute = async ({ params }) => {
  const id = params.id
  if (!id) {
    return new Response("Not found", { status: 404 })
  }

  const item = await togglePublish(id)
  if (!item) {
    return new Response("Not found", { status: 404 })
  }

  return new Response(null, {
    status: 302,
    headers: { Location: `/dash/content/${id}/edit` },
  })
}
