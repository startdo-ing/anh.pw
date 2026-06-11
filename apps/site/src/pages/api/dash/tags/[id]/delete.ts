import type { APIRoute } from "astro"

import { deleteTag } from "../../../../../lib/content/repository"

export const POST: APIRoute = async ({ params }) => {
  const id = params.id
  if (!id) {
    return new Response("Not found", { status: 404 })
  }

  await deleteTag(id)

  return new Response(null, {
    status: 302,
    headers: { Location: "/dash/tags" },
  })
}
