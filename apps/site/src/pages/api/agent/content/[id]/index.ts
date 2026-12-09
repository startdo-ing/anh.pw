import type { APIRoute } from "astro"
import { enrichContentFromExternalUrl } from "../../../../../lib/agent/enrichFromUrl"
import { asStringArray, isContentType, serializeContent } from "../../../../../lib/agent/serialize"
import {
  jsonError,
  jsonOk,
  readJsonBody,
  requireConfirm,
  requireManagementToken,
} from "../../../../../lib/auth/managementToken"
import { getContentTypeMeta } from "../../../../../lib/contentTypes"
import {
  type ContentStatus,
  deleteContent,
  getContentById,
  listTranslations,
  updateContent,
} from "../../../../../lib/models/content"
import {
  getMediaAssetForCover,
  listContentMedia,
  setContentMedia,
} from "../../../../../lib/models/contentMedia"
import {
  checkSlugAvailability,
  createSlugAlias,
  getAliasesForContent,
} from "../../../../../lib/models/slug"

export const GET: APIRoute = async ({ params, request }) => {
  const denied = await requireManagementToken(request, "content:read")
  if (denied) return denied

  const id = params.id
  if (!id) return jsonError(400, "id is required")

  const item = await getContentById(id)
  if (!item) return jsonError(404, "Content not found")
  const [translations, media, aliases, cover] = await Promise.all([
    listTranslations(id),
    listContentMedia(id),
    getAliasesForContent(id),
    getMediaAssetForCover(item.coverMediaAssetId),
  ])
  return jsonOk(serializeContent(item, translations, { media, aliases, cover }))
}

export const PATCH: APIRoute = async ({ params, request }) => {
  const denied = await requireManagementToken(request, "content:write")
  if (denied) return denied

  const id = params.id
  if (!id) return jsonError(400, "id is required")

  const existing = await getContentById(id)
  if (!existing) return jsonError(404, "Content not found")

  const body = await readJsonBody<{
    title?: string
    summary?: string | null
    body?: string
    seoTitle?: string | null
    seoDescription?: string | null
    externalUrl?: string | null
    coverMediaAssetId?: string | null
    mediaIds?: unknown
    posseChannels?: { x?: boolean; facebook?: boolean; zalo?: boolean; linkedin?: boolean } | null
    slug?: string
    keepPreviousSlug?: boolean
    type?: string
    tagNames?: unknown
    status?: string
    password?: string
    scheduledAt?: string | null
    primaryLanguage?: string
    allowedLanguages?: unknown
    languageFallbacks?: unknown
    translations?: unknown
    /** When true, re-fetch the page even if title/summary/cover are already set (still only fills empty fields unless forceReplace). */
    unfurl?: boolean
  }>(request)
  if (!body.ok) return body.response

  const data = body.data
  const patch: Parameters<typeof updateContent>[1] = {}

  if (data.status !== undefined) {
    if (
      !["draft", "scheduled", "public", "unlisted", "protected", "published"].includes(data.status)
    ) {
      return jsonError(
        400,
        "Invalid status. Expected draft, scheduled, public, unlisted, protected, or published",
      )
    }
    patch.status = data.status === "published" ? "public" : (data.status as ContentStatus)
  }

  const targetStatus = patch.status ?? existing.status
  if (targetStatus === "scheduled") {
    if (data.scheduledAt !== undefined) {
      const raw = typeof data.scheduledAt === "string" ? data.scheduledAt.trim() : ""
      const parsed = raw ? new Date(raw) : null
      if (!parsed || Number.isNaN(parsed.getTime())) {
        return jsonError(400, "scheduledAt must be a valid ISO date string")
      }
      if (parsed.getTime() <= Date.now()) {
        return jsonError(400, "scheduledAt must be in the future")
      }
      patch.scheduledAt = parsed
    } else if (!existing.scheduledAt) {
      return jsonError(400, "scheduledAt (ISO date string) is required for scheduled content")
    }
  } else if (patch.status && patch.status !== "scheduled") {
    patch.scheduledAt = null
  }
  if (targetStatus === "protected") {
    if (data.password) {
      const { hashPostPassword } = await import("../../../../../lib/auth/postPassword")
      patch.passwordHash = await hashPostPassword(data.password)
    } else if (!existing.passwordHash) {
      return jsonError(400, "password is required for protected content")
    }
  } else if (patch.status && patch.status !== "protected") {
    patch.passwordHash = null
  }

  const effectiveType =
    data.type !== undefined && isContentType(data.type) ? data.type : existing.type
  if (data.title !== undefined) {
    const title = data.title.trim()
    if (!title && effectiveType !== "quote") return jsonError(400, "title cannot be empty")
    patch.title = title
  }
  if (data.summary !== undefined) {
    patch.summary = data.summary === null ? null : String(data.summary).trim() || null
  }
  if (data.body !== undefined) patch.body = String(data.body)
  if (data.seoTitle !== undefined) {
    patch.seoTitle = data.seoTitle === null ? null : String(data.seoTitle).trim() || null
  }
  if (data.seoDescription !== undefined) {
    patch.seoDescription =
      data.seoDescription === null ? null : String(data.seoDescription).trim() || null
  }
  if (data.externalUrl !== undefined) {
    patch.externalUrl = data.externalUrl === null ? null : String(data.externalUrl).trim() || null
  }
  if (data.coverMediaAssetId !== undefined) {
    patch.coverMediaAssetId =
      data.coverMediaAssetId === null ? null : String(data.coverMediaAssetId).trim() || null
  }
  if (data.type !== undefined) {
    if (!isContentType(data.type)) {
      return jsonError(
        400,
        "Invalid type. Expected one of: post, article, image, link, code, video, quote",
      )
    }
    patch.type = data.type
  }
  if (data.tagNames !== undefined) {
    const tagNames = asStringArray(data.tagNames)
    if (!tagNames) return jsonError(400, "tagNames must be an array of strings")
    patch.tagNames = tagNames
  }
  if (data.slug !== undefined) {
    const slugInput = data.slug.trim()
    const slugCheck = await checkSlugAvailability(slugInput, id)
    if (!slugCheck.ok) {
      return jsonError(409, "Slug is not available", {
        conflict: slugCheck.conflict,
        slug: slugInput,
      })
    }
    patch.slug = slugCheck.slug
    if (data.keepPreviousSlug === true && slugCheck.slug !== existing.slug) {
      await createSlugAlias(existing.slug, id)
    }
  }
  if (data.posseChannels !== undefined) {
    if (data.posseChannels === null) {
      patch.posseChannels = null
    } else if (typeof data.posseChannels === "object" && !Array.isArray(data.posseChannels)) {
      patch.posseChannels = {
        x: Boolean(data.posseChannels.x),
        facebook: Boolean(data.posseChannels.facebook),
        zalo: Boolean(data.posseChannels.zalo),
        linkedin: Boolean(data.posseChannels.linkedin),
      }
    } else {
      return jsonError(400, "posseChannels must be an object or null")
    }
  }
  let mediaIdsToSync: string[] | undefined
  if (data.mediaIds !== undefined) {
    const parsedMediaIds = asStringArray(data.mediaIds)
    if (!parsedMediaIds) return jsonError(400, "mediaIds must be an array of media UUIDs")
    mediaIdsToSync = parsedMediaIds
  }

  if (data.primaryLanguage !== undefined) {
    patch.primaryLanguage = String(data.primaryLanguage).trim() || "vi"
  }
  if (data.allowedLanguages !== undefined) {
    const allowed = asStringArray(data.allowedLanguages)
    if (!allowed) return jsonError(400, "allowedLanguages must be an array of strings")
    patch.allowedLanguages = allowed
  }
  if (data.languageFallbacks !== undefined) {
    if (
      typeof data.languageFallbacks !== "object" ||
      data.languageFallbacks === null ||
      Array.isArray(data.languageFallbacks)
    ) {
      return jsonError(400, "languageFallbacks must be an object map of string to string")
    }
    const fallbacks: Record<string, string> = {}
    for (const [k, v] of Object.entries(data.languageFallbacks)) {
      if (typeof k === "string" && typeof v === "string" && v) {
        fallbacks[k] = v
      }
    }
    patch.languageFallbacks = fallbacks
  }

  const effectivePrimaryLanguage = patch.primaryLanguage ?? existing.primaryLanguage ?? "vi"

  type ParsedTranslation = {
    locale: string
    title: string
    summary?: string | null
    body: string
    seoTitle?: string | null
    seoDescription?: string | null
  }
  let translationsInput: ParsedTranslation[] | undefined
  if (data.translations !== undefined) {
    if (!Array.isArray(data.translations)) {
      return jsonError(400, "translations must be an array of translation objects")
    }
    translationsInput = []
    for (const [idx, tr] of data.translations.entries()) {
      if (typeof tr !== "object" || tr === null) {
        return jsonError(400, `translations[${idx}] must be an object`)
      }
      const locale = typeof tr.locale === "string" ? tr.locale.trim() : ""
      const trTitle = typeof tr.title === "string" ? tr.title.trim() : ""
      if (!locale) {
        return jsonError(400, `translations[${idx}].locale is required`)
      }
      if (locale === effectivePrimaryLanguage) {
        return jsonError(
          400,
          `translations[${idx}].locale cannot match primaryLanguage ("${effectivePrimaryLanguage}")`,
        )
      }
      if (!trTitle) {
        return jsonError(400, `translations[${idx}].title is required`)
      }
      translationsInput.push({
        locale,
        title: trTitle,
        summary:
          tr.summary === null
            ? null
            : typeof tr.summary === "string"
              ? tr.summary.trim()
              : undefined,
        body: typeof tr.body === "string" ? tr.body : "",
        seoTitle:
          tr.seoTitle === null
            ? null
            : typeof tr.seoTitle === "string"
              ? tr.seoTitle.trim()
              : undefined,
        seoDescription:
          tr.seoDescription === null
            ? null
            : typeof tr.seoDescription === "string"
              ? tr.seoDescription.trim()
              : undefined,
      })
    }
  }

  const nextType = patch.type ?? existing.type
  const nextExternalUrl = patch.externalUrl !== undefined ? patch.externalUrl : existing.externalUrl
  const typeMeta = getContentTypeMeta(nextType)

  if (typeMeta.usesExternalUrl && !nextExternalUrl) {
    return jsonError(
      400,
      nextType === "video"
        ? "externalUrl is required for video content"
        : "externalUrl is required for link content",
    )
  }

  const urlChanged = patch.externalUrl !== undefined && patch.externalUrl !== existing.externalUrl
  const becameExternalType =
    typeMeta.usesExternalUrl && !getContentTypeMeta(existing.type).usesExternalUrl
  const shouldUnfurl =
    typeMeta.usesExternalUrl &&
    !!nextExternalUrl &&
    (data.unfurl === true ||
      urlChanged ||
      becameExternalType ||
      // Client sent externalUrl on this request (including first set).
      data.externalUrl !== undefined)

  let unfurlWarnings: string[] = []
  if (shouldUnfurl && nextExternalUrl) {
    const enrich = await enrichContentFromExternalUrl({
      type: nextType,
      externalUrl: nextExternalUrl,
      title: patch.title ?? existing.title,
      summary: patch.summary !== undefined ? patch.summary : existing.summary,
      coverMediaAssetId:
        patch.coverMediaAssetId !== undefined
          ? patch.coverMediaAssetId
          : existing.coverMediaAssetId,
    })
    unfurlWarnings = enrich.warnings

    // Only write fields the client did not explicitly send.
    if (data.title === undefined && enrich.title) patch.title = enrich.title
    if (data.summary === undefined && enrich.summary) patch.summary = enrich.summary
    if (data.coverMediaAssetId === undefined && enrich.coverMediaAssetId) {
      patch.coverMediaAssetId = enrich.coverMediaAssetId
    }
  }

  const nextSummary = patch.summary !== undefined ? patch.summary : existing.summary
  if (typeMeta.requiresSummary && !nextSummary?.trim()) {
    return jsonError(400, "summary is required for link content")
  }

  if (translationsInput !== undefined) {
    const { deleteTranslation, listTranslations, upsertTranslation } = await import(
      "../../../../../lib/models/content"
    )
    const existingTranslations = await listTranslations(id)
    const incomingLocales = new Set(translationsInput.map((t) => t.locale))

    for (const ex of existingTranslations) {
      if (!incomingLocales.has(ex.locale)) {
        await deleteTranslation(id, ex.locale)
      }
    }

    for (const tr of translationsInput) {
      await upsertTranslation({
        contentItemId: id,
        locale: tr.locale,
        title: tr.title,
        summary: tr.summary,
        body: tr.body,
        seoTitle: tr.seoTitle,
        seoDescription: tr.seoDescription,
      })
    }

    const nextAllowed = new Set(
      patch.allowedLanguages ?? existing.allowedLanguages ?? ["vi", "en", "zh"],
    )
    for (const tr of translationsInput) {
      nextAllowed.add(tr.locale)
    }
    patch.allowedLanguages = Array.from(nextAllowed)
  }

  const updated = await updateContent(id, patch)
  if (!updated) return jsonError(404, "Content not found")
  if (mediaIdsToSync !== undefined) {
    await setContentMedia(id, mediaIdsToSync)
  }
  const [updatedTranslations, media, aliases, cover] = await Promise.all([
    listTranslations(id),
    listContentMedia(id),
    getAliasesForContent(id),
    getMediaAssetForCover(updated.coverMediaAssetId),
  ])
  return jsonOk({
    ...serializeContent(updated, updatedTranslations, { media, aliases, cover }),
    ...(unfurlWarnings.length > 0 ? { unfurlWarnings } : {}),
  })
}

export const DELETE: APIRoute = async ({ params, request, url }) => {
  const denied = await requireManagementToken(request, "content:write")
  if (denied) return denied

  const id = params.id
  if (!id) return jsonError(400, "id is required")

  const body = await readJsonBody(request)
  if (!body.ok) return body.response

  const confirmError = requireConfirm(body.data, url)
  if (confirmError) return confirmError

  const existing = await getContentById(id)
  if (!existing) return jsonError(404, "Content not found")

  await deleteContent(id)
  return jsonOk({ deleted: true, id })
}
