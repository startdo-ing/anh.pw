import type { APIRoute } from "astro"
import { FLASH_ERROR_KEY, FLASH_NOTICE_KEY } from "../../../../../lib/auth/constants"
import { flash, readSession, redirectWithSession } from "../../../../../lib/auth/session"
import type { ContentType } from "../../../../../lib/models/content"
import { setPublished, updateContent } from "../../../../../lib/models/content"
import { crossPost } from "../../../../../lib/posse/index"

export const POST: APIRoute = async ({ request, params }) => {
  const session = readSession(request)
  const id = params.id ?? ""
  const form = await request.formData()

  const title = form.get("title")?.toString().trim()
  const body = form.get("body")?.toString() ?? ""
  const summary = form.get("summary")?.toString().trim() || undefined
  const type = (form.get("type")?.toString() ?? "post") as ContentType
  const externalUrl = form.get("external_url")?.toString().trim() || undefined
  const slug = form.get("slug")?.toString().trim() || undefined
  const tagsRaw = form.get("tags")?.toString() ?? ""
  const action = form.get("action")?.toString() ?? "save"

  const tagNames = tagsRaw
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean)

  if (!title) {
    flash(session, FLASH_ERROR_KEY, "Title is required.")
    return redirectWithSession(`/dash/posts/${id}/edit`, session)
  }

  const posseChannels = {
    x: !!form.get("posse_x"),
    facebook: !!form.get("posse_facebook"),
    zalo: !!form.get("posse_zalo"),
    linkedin: !!form.get("posse_linkedin"),
  }

  const updated = await updateContent(id, {
    title,
    body,
    summary: summary ?? null,
    externalUrl: externalUrl ?? null,
    type,
    slug,
    posseChannels,
    tagNames,
  })

  if (!updated) {
    flash(session, FLASH_ERROR_KEY, "Post not found.")
    return redirectWithSession("/dash/posts", session)
  }

  if (action === "publish" && updated.status !== "published") {
    await setPublished(id, true)
    await crossPost(updated, posseChannels)
    flash(session, FLASH_NOTICE_KEY, `"${title}" published.`)
  } else {
    flash(session, FLASH_NOTICE_KEY, `"${title}" saved.`)
  }

  return redirectWithSession(`/dash/posts/${id}/edit`, session)
}
