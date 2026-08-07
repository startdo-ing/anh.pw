import type { APIRoute } from "astro"
import {
  FLASH_ERROR_KEY,
  FLASH_NOTICE_KEY,
  FLASH_SLUG_CONFLICT_KEY,
} from "../../../../lib/auth/constants"
import { flash, readSession, redirectWithSession } from "../../../../lib/auth/session"
import type { ContentType } from "../../../../lib/models/content"
import { createContent, setPublished } from "../../../../lib/models/content"
import { checkSlugAvailability } from "../../../../lib/models/slug"
import { crossPost } from "../../../../lib/posse/index"
import { slugify } from "../../../../lib/slug"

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
  const slugInput = form.get("slug")?.toString().trim()

  const tagNames = tagsRaw
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean)

  if (!title) {
    flash(session, FLASH_ERROR_KEY, "Title is required.")
    return redirectWithSession("/dash/posts/new", session)
  }

  const rawSlug = slugInput || slugify(title)
  const slugCheck = await checkSlugAvailability(rawSlug)

  if (!slugCheck.ok) {
    session[FLASH_SLUG_CONFLICT_KEY] = slugCheck.conflict
    flash(session, FLASH_ERROR_KEY, "Please fix the slug before saving.")
    return redirectWithSession("/dash/posts/new", session)
  }

  const item = await createContent({
    type,
    slug: slugCheck.slug,
    title,
    summary,
    body,
    externalUrl,
    tagNames,
  })

  if (action === "publish") {
    await setPublished(item.id, true)

    const channels = {
      x: !!form.get("posse_x"),
      facebook: !!form.get("posse_facebook"),
      zalo: !!form.get("posse_zalo"),
      linkedin: !!form.get("posse_linkedin"),
    }
    await crossPost(item, channels)
  }

  flash(
    session,
    FLASH_NOTICE_KEY,
    `"${title}" ${action === "publish" ? "published" : "saved as draft"}.`,
  )
  return redirectWithSession(`/dash/posts/${item.id}/edit`, session)
}
