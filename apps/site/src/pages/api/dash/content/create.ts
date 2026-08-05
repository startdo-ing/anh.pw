import type { APIRoute } from "astro"
import { createContent } from "../../../../lib/models/content"
import { FLASH_ERROR_KEY, FLASH_NOTICE_KEY } from "../../../../lib/auth/constants"
import { flash, readSession, redirectWithSession } from "../../../../lib/auth/session"
import { crossPost } from "../../../../lib/posse/index"
import { setPublished } from "../../../../lib/models/content"
import type { ContentType } from "../../../../lib/models/content"

export const POST: APIRoute = async ({ request }) => {
  const session = readSession(request)
  const form = await request.formData()

  const title = form.get("title")?.toString().trim()
  const body = form.get("body")?.toString() ?? ""
  const summary = form.get("summary")?.toString().trim() || undefined
  const type = (form.get("type")?.toString() ?? "post") as ContentType
  const externalUrl = form.get("external_url")?.toString().trim() || undefined
  const tagsRaw = form.get("tags")?.toString() ?? ""
  const action = form.get("action")?.toString() ?? "draft"

  const tagNames = tagsRaw
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean)

  if (!title) {
    flash(session, FLASH_ERROR_KEY, "Title is required.")
    return redirectWithSession("/dash/posts/new", session)
  }

  // Generate slug from title
  const slug =
    `${Date.now()}-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}`

  const item = await createContent({
    type,
    slug,
    title,
    summary,
    body,
    externalUrl,
    tagNames,
  })

  if (action === "publish") {
    await setPublished(item.id, true)

    // POSSE cross-posting
    const channels = {
      x: !!form.get("posse_x"),
      facebook: !!form.get("posse_facebook"),
      zalo: !!form.get("posse_zalo"),
      linkedin: !!form.get("posse_linkedin"),
    }
    await crossPost({ ...item, publishedAt: new Date() }, channels)
  }

  flash(session, FLASH_NOTICE_KEY, `"${title}" ${action === "publish" ? "published" : "saved as draft"}.`)
  return redirectWithSession(`/dash/posts/${item.id}/edit`, session)
}
