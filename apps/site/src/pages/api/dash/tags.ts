import type { APIRoute } from "astro"

import { createTag } from "../../../lib/content/repository"

export const POST: APIRoute = async ({ request }) => {
  const form = await request.formData()
  const name = form.get("name")?.toString()?.trim()
  if (!name) {
    return new Response("Name required", { status: 400 })
  }

  await createTag(name)

  return new Response(null, {
    status: 302,
    headers: { Location: "/dash/tags" },
  })
}
