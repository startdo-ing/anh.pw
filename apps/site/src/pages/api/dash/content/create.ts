import type { APIRoute } from "astro"
import { jsonError, jsonOk, wantsJson } from "../../../../lib/api/jsonResponse"
import {
  FLASH_ERROR_KEY,
  FLASH_NOTICE_KEY,
  FLASH_SLUG_CONFLICT_KEY,
} from "../../../../lib/auth/constants"
import { flash, redirectTo } from "../../../../lib/auth/session"
import { getQuoteExcerpt } from "../../../../lib/contentExcerpt"
import { normalizeDashContentInput } from "../../../../lib/dash/normalizeContentInput"
import { createContent } from "../../../../lib/models/content"
import { setContentMedia } from "../../../../lib/models/contentMedia"
import { checkSlugAvailability } from "../../../../lib/models/slug"
import { crossPost, formatPosseResults } from "../../../../lib/posse/index"
import { slugify } from "../../../../lib/slug"

function posseFromForm(form: FormData) {
  return {
    x: !!form.get("posse_x"),
    facebook: !!form.get("posse_facebook"),
    zalo: !!form.get("posse_zalo"),
    linkedin: !!form.get("posse_linkedin"),
  }
}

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

  const slugSource = type === "quote" ? getQuoteExcerpt(body, 60, 1) || title || "quote" : title
  const rawSlug = slugInput || slugify(slugSource)
  const slugCheck = await checkSlugAvailability(rawSlug)

  if (!slugCheck.ok) {
    if (asJson) {
      return jsonError("Please fix the slug before saving.", { slugConflict: slugCheck.conflict })
    }
    session[FLASH_SLUG_CONFLICT_KEY] = slugCheck.conflict
    flash(session, FLASH_ERROR_KEY, "Please fix the slug before saving.")
    return redirectTo("/dash/posts/new")
  }

  let passwordHash: string | null = null
  if (status === "protected") {
    if (!password) {
      if (asJson) return jsonError("Password is required for protected posts.")
      flash(session, FLASH_ERROR_KEY, "Password is required for protected posts.")
      return redirectTo("/dash/posts/new")
    }
    const { hashPostPassword } = await import("../../../../lib/auth/postPassword")
    passwordHash = await hashPostPassword(password)
  }

  const channels = posseFromForm(form)

  const item = await createContent({
    type,
    slug: slugCheck.slug,
    title,
    summary,
    body,
    seoTitle,
    seoDescription,
    externalUrl: externalUrl ?? undefined,
    coverMediaAssetId: coverMediaId,
    status,
    passwordHash,
    scheduledAt,
    posseChannels: channels,
    primaryLanguage: normalized.data.primaryLanguage,
    allowedLanguages: normalized.data.allowedLanguages,
    languageFallbacks: normalized.data.languageFallbacks,
    tagNames,
  })

  if (normalized.data.translations?.length > 0) {
    const { upsertTranslation } = await import("../../../../lib/models/content")
    for (const tr of normalized.data.translations) {
      if (tr.locale && tr.title) {
        await upsertTranslation({
          contentItemId: item.id,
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

  if (mediaIds.length > 0) {
    await setContentMedia(item.id, mediaIds)
  }

  let posseSuffix = ""
  if (status === "public") {
    const results = await crossPost(item, channels)
    const formatted = formatPosseResults(results)
    if (formatted) posseSuffix = ` ${formatted}`
  }

  const message =
    status === "scheduled" && scheduledAt
      ? `"${title}" scheduled for ${scheduledAt.toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })}.`
      : `"${title}" saved as ${status}.${posseSuffix}`
  const redirectToEdit = `/dash/posts/${item.id}/edit`

  if (asJson) return jsonOk({ message, id: item.id, redirectTo: redirectToEdit })

  flash(session, FLASH_NOTICE_KEY, message)
  return redirectTo(redirectToEdit)
}
