import type { APIRoute } from "astro"

import { updateContent } from "../../../../../lib/content/repository"

export const POST: APIRoute = async ({ params, request }) => {
  const id = params.id
  if (!id) {
    return new Response("Not found", { status: 404 })
  }

  const form = await request.formData()
  const tagsRaw = form.get("tags")?.toString() ?? ""
  const tagNames = tagsRaw
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean)

  const item = await updateContent(id, {
    title: form.get("title")?.toString(),
    slug: form.get("slug")?.toString(),
    summary: form.get("summary")?.toString(),
    body: form.get("body")?.toString(),
    externalUrl: form.get("externalUrl")?.toString(),
    tagNames,
  })

  if (!item) {
    return new Response("Not found", { status: 404 })
  }

  return new Response(null, {
    status: 302,
    headers: { Location: `/dash/content/${id}/edit` },
  })
}
