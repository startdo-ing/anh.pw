import type { APIRoute } from "astro"
import {
  FLASH_ERROR_KEY,
  FLASH_NOTICE_KEY,
  FLASH_SLUG_CONFLICT_KEY,
} from "../../../../lib/auth/constants"
import { jsonError, jsonOk, wantsJson } from "../../../../lib/api/jsonResponse"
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
  const asJson = wantsJson(request)

  const normalized = normalizeDashContentInput(form)
  if (!normalized.ok) {
    if (asJson) return jsonError(normalized.error.message)
    flash(session, FLASH_ERROR_KEY, normalized.error.message)
    return redirectTo("/dash/posts/new")
  }

  const { type, title, body, summary, externalUrl, mediaIds, coverMediaId, tagNames, slugInput, action } =
    normalized.data

  const rawSlug = slugInput || slugify(title)
  const slugCheck = await checkSlugAvailability(rawSlug)

  if (!slugCheck.ok) {
    if (asJson) {
      return jsonError("Please fix the slug before saving.", { slugConflict: slugCheck.conflict })
    }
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
    coverMediaAssetId: coverMediaId,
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

  const message = `"${title}" ${action === "publish" ? "published" : "saved as draft"}.`
  const redirectToEdit = `/dash/posts/${item.id}/edit`

  if (asJson) return jsonOk({ message, id: item.id, redirectTo: redirectToEdit })

  flash(session, FLASH_NOTICE_KEY, message)
  return redirectTo(redirectToEdit)
}
