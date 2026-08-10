import type { APIRoute } from "astro"
import {
  FLASH_ERROR_KEY,
  FLASH_NOTICE_KEY,
  FLASH_SLUG_CONFLICT_KEY,
} from "../../../../../lib/auth/constants"
import { flash, redirectTo } from "../../../../../lib/auth/session"
import { normalizeDashContentInput } from "../../../../../lib/dash/normalizeContentInput"
import { listAllContent, setPublished, updateContent } from "../../../../../lib/models/content"
import { setContentMedia } from "../../../../../lib/models/contentMedia"
import { checkSlugAvailability, createSlugAlias } from "../../../../../lib/models/slug"
import { crossPost } from "../../../../../lib/posse/index"

export const POST: APIRoute = async ({ locals, request, params }) => {
  const session = locals.session
  const id = params.id ?? ""
  const form = await request.formData()

  const normalized = normalizeDashContentInput(form)
  if (!normalized.ok) {
    flash(session, FLASH_ERROR_KEY, normalized.error.message)
    return redirectTo(`/dash/posts/${id}/edit`)
  }

  const { type, title, body, summary, externalUrl, mediaIds, tagNames, slugInput, action } =
    normalized.data

  const allItems = await listAllContent()
  const itemBefore = allItems.find((c) => c.id === id)

  if (!itemBefore) {
    flash(session, FLASH_ERROR_KEY, "Post not found.")
    return redirectTo("/dash/posts")
  }

  const previousSlug = itemBefore.slug
  const newSlugRaw = slugInput ?? previousSlug
  const slugChanged = newSlugRaw !== previousSlug
  const keepPreviousSlug = form.get("keep_previous_slug") === "1"

  const slugCheck = await checkSlugAvailability(newSlugRaw, id)

  if (!slugCheck.ok) {
    session[FLASH_SLUG_CONFLICT_KEY] = slugCheck.conflict
    flash(session, FLASH_ERROR_KEY, "Please fix the slug before saving.")
    return redirectTo(`/dash/posts/${id}/edit`)
  }

  if (slugChanged && keepPreviousSlug) {
    await createSlugAlias(previousSlug, id)
  }

  const updated = await updateContent(id, {
    title,
    body,
    summary: summary ?? null,
    externalUrl,
    type,
    slug: slugCheck.slug,
    posseChannels: {
      x: !!form.get("posse_x"),
      facebook: !!form.get("posse_facebook"),
      zalo: !!form.get("posse_zalo"),
      linkedin: !!form.get("posse_linkedin"),
    },
    tagNames,
  })

  if (!updated) {
    flash(session, FLASH_ERROR_KEY, "Post not found.")
    return redirectTo("/dash/posts")
  }

  await setContentMedia(id, type === "image" ? mediaIds : [])

  if (action === "publish" && updated.status !== "published") {
    await setPublished(id, true)
    await crossPost(updated, {
      x: !!form.get("posse_x"),
      facebook: !!form.get("posse_facebook"),
      zalo: !!form.get("posse_zalo"),
      linkedin: !!form.get("posse_linkedin"),
    })
    flash(session, FLASH_NOTICE_KEY, `"${title}" published.`)
  } else {
    flash(session, FLASH_NOTICE_KEY, `"${title}" saved.`)
  }

  return redirectTo(`/dash/posts/${id}/edit`)
}
