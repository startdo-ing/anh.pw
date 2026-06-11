import type { APIRoute } from "astro"

import { deleteContent } from "../../../../../lib/content/repository"

export const POST: APIRoute = async ({ params }) => {
  const id = params.id
  if (!id) {
    return new Response("Not found", { status: 404 })
  }

  await deleteContent(id)

  return new Response(null, {
    status: 302,
    headers: { Location: "/dash" },
  })
}
