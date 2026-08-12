import type { APIRoute } from "astro"
import { jsonError, jsonOk, wantsJson } from "../../../../../lib/api/jsonResponse"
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
import { crossPost, formatPosseResults } from "../../../../../lib/posse/index"

function posseFromForm(form: FormData) {
  return {
    x: !!form.get("posse_x"),
    facebook: !!form.get("posse_facebook"),
    zalo: !!form.get("posse_zalo"),
    linkedin: !!form.get("posse_linkedin"),
  }
}

export const POST: APIRoute = async ({ locals, request, params }) => {
  const session = locals.session
  const id = params.id ?? ""
  const form = await request.formData()
  const asJson = wantsJson(request)

  const normalized = normalizeDashContentInput(form)
  if (!normalized.ok) {
    if (asJson) return jsonError(normalized.error.message)
    flash(session, FLASH_ERROR_KEY, normalized.error.message)
    return redirectTo(`/dash/posts/${id}/edit`)
  }

  const {
    type,
    title,
    body,
    summary,
    externalUrl,
    mediaIds,
    coverMediaId,
    tagNames,
    slugInput,
    action,
  } = normalized.data

  const allItems = await listAllContent()
  const itemBefore = allItems.find((c) => c.id === id)

  if (!itemBefore) {
    if (asJson) return jsonError("Post not found.", { status: 404, redirectTo: "/dash/posts" })
    flash(session, FLASH_ERROR_KEY, "Post not found.")
    return redirectTo("/dash/posts")
  }

  const previousSlug = itemBefore.slug
  const newSlugRaw = slugInput ?? previousSlug
  const slugChanged = newSlugRaw !== previousSlug
  const keepPreviousSlug = form.get("keep_previous_slug") === "1"

  const slugCheck = await checkSlugAvailability(newSlugRaw, id)

  if (!slugCheck.ok) {
    if (asJson) {
      return jsonError("Please fix the slug before saving.", { slugConflict: slugCheck.conflict })
    }
    session[FLASH_SLUG_CONFLICT_KEY] = slugCheck.conflict
    flash(session, FLASH_ERROR_KEY, "Please fix the slug before saving.")
    return redirectTo(`/dash/posts/${id}/edit`)
  }

  if (slugChanged && keepPreviousSlug) {
    await createSlugAlias(previousSlug, id)
  }

  const channels = posseFromForm(form)

  const updated = await updateContent(id, {
    title,
    body,
    summary: summary ?? null,
    externalUrl,
    coverMediaAssetId: coverMediaId,
    type,
    slug: slugCheck.slug,
    posseChannels: channels,
    tagNames,
  })

  if (!updated) {
    if (asJson) return jsonError("Post not found.", { status: 404, redirectTo: "/dash/posts" })
    flash(session, FLASH_ERROR_KEY, "Post not found.")
    return redirectTo("/dash/posts")
  }

  await setContentMedia(id, type === "image" ? mediaIds : [])

  let message: string
  if (action === "publish" && updated.status !== "published") {
    await setPublished(id, true)
    const results = await crossPost(updated, channels)
    const posseSuffix = formatPosseResults(results)
    message = `"${title}" published.${posseSuffix ? ` ${posseSuffix}` : ""}`
  } else {
    message = `"${title}" saved.`
  }

  if (asJson) return jsonOk({ message, id })

  flash(session, FLASH_NOTICE_KEY, message)
  return redirectTo(`/dash/posts/${id}/edit`)
}
