import type { APIRoute } from "astro"
import {
  FLASH_ERROR_KEY,
  FLASH_NOTICE_KEY,
  FLASH_SLUG_CONFLICT_KEY,
} from "../../../../lib/auth/constants"
import { flash, redirectTo } from "../../../../lib/auth/session"
import { normalizeDashContentInput } from "../../../../lib/dash/normalizeContentInput"
import { createContent, setPublished } from "../../../../lib/models/content"
import { setContentMedia } from "../../../../lib/models/contentMedia"
import { checkSlugAvailability } from "../../../../lib/models/slug"
import { crossPost } from "../../../../lib/posse/index"
import { slugify } from "../../../../lib/slug"

export const POST: APIRoute = async ({ locals, request }) => {
  const session = locals.session
  const form = await request.formData()

  const normalized = normalizeDashContentInput(form)
  if (!normalized.ok) {
    flash(session, FLASH_ERROR_KEY, normalized.error.message)
    return redirectTo("/dash/posts/new")
  }

  const { type, title, body, summary, externalUrl, mediaIds, tagNames, slugInput, action } =
    normalized.data

  const rawSlug = slugInput || slugify(title)
  const slugCheck = await checkSlugAvailability(rawSlug)

  if (!slugCheck.ok) {
    session[FLASH_SLUG_CONFLICT_KEY] = slugCheck.conflict
    flash(session, FLASH_ERROR_KEY, "Please fix the slug before saving.")
    return redirectTo("/dash/posts/new")
  }

  const item = await createContent({
    type,
    slug: slugCheck.slug,
    title,
    summary,
    body,
    externalUrl: externalUrl ?? undefined,
    tagNames,
  })

  if (mediaIds.length > 0) {
    await setContentMedia(item.id, mediaIds)
  }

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
  return redirectTo(`/dash/posts/${item.id}/edit`)
}
