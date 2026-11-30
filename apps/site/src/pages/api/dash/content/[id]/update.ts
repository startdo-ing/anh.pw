import type { APIRoute } from "astro"
import { jsonError, jsonOk, wantsJson } from "../../../../../lib/api/jsonResponse"
import {
  FLASH_ERROR_KEY,
  FLASH_NOTICE_KEY,
  FLASH_SLUG_CONFLICT_KEY,
} from "../../../../../lib/auth/constants"
import { flash, redirectTo } from "../../../../../lib/auth/session"
import { normalizeDashContentInput } from "../../../../../lib/dash/normalizeContentInput"
import { listAllContent, updateContent } from "../../../../../lib/models/content"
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
    seoTitle,
    seoDescription,
    externalUrl,
    mediaIds,
    coverMediaId,
    tagNames,
    slugInput,
    status,
    password,
    scheduledAt,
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

  let passwordHash = itemBefore.passwordHash
  if (status === "protected") {
    if (password) {
      const { hashPostPassword } = await import("../../../../../lib/auth/postPassword")
      passwordHash = await hashPostPassword(password)
    } else if (!passwordHash) {
      if (asJson) return jsonError("Password is required for protected posts.")
      flash(session, FLASH_ERROR_KEY, "Password is required for protected posts.")
      return redirectTo(`/dash/posts/${id}/edit`)
    }
  } else {
    passwordHash = null
  }

  const channels = posseFromForm(form)

  const updated = await updateContent(id, {
    title,
    body,
    summary: summary ?? null,
    seoTitle: seoTitle ?? null,
    seoDescription: seoDescription ?? null,
    externalUrl,
    coverMediaAssetId: coverMediaId,
    type,
    status,
    passwordHash,
    scheduledAt,
    slug: slugCheck.slug,
    posseChannels: channels,
    primaryLanguage: normalized.data.primaryLanguage,
    allowedLanguages: normalized.data.allowedLanguages,
    languageFallbacks: normalized.data.languageFallbacks,
    tagNames,
  })

  if (!updated) {
    if (asJson) return jsonError("Post not found.", { status: 404, redirectTo: "/dash/posts" })
    flash(session, FLASH_ERROR_KEY, "Post not found.")
    return redirectTo("/dash/posts")
  }

  if (normalized.data.translations !== undefined) {
    const { listTranslations, deleteTranslation, upsertTranslation } = await import(
      "../../../../../lib/models/content"
    )
    const existing = await listTranslations(id)
    const incomingLocales = new Set(normalized.data.translations.map((t) => t.locale))

    // Remove translations no longer present
    for (const ex of existing) {
      if (!incomingLocales.has(ex.locale)) {
        await deleteTranslation(id, ex.locale)
      }
    }

    // Upsert incoming
    for (const tr of normalized.data.translations) {
      if (tr.locale && tr.title) {
        await upsertTranslation({
          contentItemId: id,
          locale: tr.locale,
          title: tr.title,
          summary: tr.summary,
          body: tr.body || "",
          seoTitle: tr.seoTitle,
          seoDescription: tr.seoDescription,
        })
      }
    }
  }

  await setContentMedia(id, type === "image" ? mediaIds : [])

  let posseSuffix = ""
  const wasPublic = itemBefore.status === "public" || itemBefore.status === "published"
  if (status === "public" && !wasPublic) {
    const results = await crossPost(updated, channels)
    const formatted = formatPosseResults(results)
    if (formatted) posseSuffix = ` ${formatted}`
  }

  const message =
    status === "scheduled" && scheduledAt
      ? `"${title}" scheduled for ${scheduledAt.toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })}.`
      : `"${title}" saved (Status: ${status}).${posseSuffix}`

  if (asJson) return jsonOk({ message, id })

  flash(session, FLASH_NOTICE_KEY, message)
  return redirectTo(`/dash/posts/${id}/edit`)
}
