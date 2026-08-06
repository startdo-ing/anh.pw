import type { APIRoute } from "astro"

import { createContent } from "../../../lib/content/repository"

export const POST: APIRoute = async ({ request }) => {
  const form = await request.formData()
  const type = form.get("type")?.toString() as
    | "post"
    | "article"
    | "image"
    | "link"
    | "code"
    | "video"
    | undefined
  const title = form.get("title")?.toString()

  if (!type || !title) {
    return new Response("Missing required fields", { status: 400 })
  }

  const tagsRaw = form.get("tags")?.toString() ?? ""
  const tagNames = tagsRaw
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean)

  const item = await createContent({
    type,
    title,
    slug: form.get("slug")?.toString(),
    summary: form.get("summary")?.toString(),
    body: form.get("body")?.toString() ?? "",
    externalUrl: form.get("externalUrl")?.toString(),
    tagNames,
  })

  return new Response(null, {
    status: 302,
    headers: { Location: `/dash/content/${item.id}/edit` },
  })
}
