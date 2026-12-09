import type { APIRoute } from "astro"
import { enrichContentFromExternalUrl } from "../../../../lib/agent/enrichFromUrl"
import { asStringArray, isContentType, serializeContent } from "../../../../lib/agent/serialize"
import {
  jsonError,
  jsonOk,
  readJsonBody,
  requireManagementToken,
} from "../../../../lib/auth/managementToken"
import { getQuoteExcerpt } from "../../../../lib/contentExcerpt"
import { getContentTypeMeta } from "../../../../lib/contentTypes"
import type { ContentStatus, ContentType } from "../../../../lib/models/content"
import {
  createContent,
  getContentById,
  listAllContent,
  listTranslations,
  upsertTranslation,
} from "../../../../lib/models/content"
import {
  getMediaAssetForCover,
  listContentMedia,
  setContentMedia,
} from "../../../../lib/models/contentMedia"
import { checkSlugAvailability } from "../../../../lib/models/slug"
import { crossPost, formatPosseResults } from "../../../../lib/posse/index"
import { slugify } from "../../../../lib/slug"

export const GET: APIRoute = async ({ request, url }) => {
  const denied = await requireManagementToken(request, "content:read")
  if (denied) return denied

  const typeParam = url.searchParams.get("type")
  const statusParam = url.searchParams.get("status")
  const tagParam = url.searchParams.get("tag")?.trim() || undefined
  const qParam = url.searchParams.get("q")?.trim() || undefined
  const limitRaw = url.searchParams.get("limit")
  const offsetRaw = url.searchParams.get("offset")
  const limit = limitRaw ? Number(limitRaw) : undefined
  const offset = offsetRaw ? Number(offsetRaw) : undefined

  if (typeParam && !isContentType(typeParam)) {
    return jsonError(
      400,
      `Invalid type. Expected one of: post, article, image, link, code, video, quote`,
    )
  }
  if (
    statusParam &&
    !["draft", "scheduled", "public", "unlisted", "protected", "published"].includes(statusParam)
  ) {
    return jsonError(
      400,
      "Invalid status. Expected draft, scheduled, public, unlisted, protected, or published",
    )
  }
  if (limit !== undefined && (!Number.isFinite(limit) || limit < 1 || limit > 200)) {
    return jsonError(400, "limit must be between 1 and 200")
  }
  if (offset !== undefined && (!Number.isFinite(offset) || offset < 0)) {
    return jsonError(400, "offset must be >= 0")
  }

  const items = await listAllContent({
    type: typeParam as ContentType | undefined,
    status: statusParam as ContentStatus | undefined,
    tag: tagParam,
    q: qParam,
    limit: limit !== undefined ? Math.trunc(limit) : undefined,
    offset: offset !== undefined ? Math.trunc(offset) : undefined,
  })

  return jsonOk({ items: items.map((item) => serializeContent(item)) })
}

export const POST: APIRoute = async ({ request }) => {
  const denied = await requireManagementToken(request, "content:write")
  if (denied) return denied

  const body = await readJsonBody<{
    type?: string
    title?: string
    slug?: string
    summary?: string
    body?: string
    seoTitle?: string | null
    seoDescription?: string | null
    externalUrl?: string
    coverMediaAssetId?: string | null
    mediaIds?: unknown
    posseChannels?: { x?: boolean; facebook?: boolean; zalo?: boolean; linkedin?: boolean } | null
    tagNames?: unknown
    publish?: boolean
    status?: "draft" | "scheduled" | "public" | "unlisted" | "protected" | "published"
    password?: string
    scheduledAt?: string | null
    primaryLanguage?: string
    allowedLanguages?: unknown
    languageFallbacks?: unknown
    translations?: unknown
  }>(request)
  if (!body.ok) return body.response

  const data = body.data
  const type = (data.type ?? "post").trim()
  if (!isContentType(type)) {
    return jsonError(
      400,
      "Invalid type. Expected one of: post, article, image, link, code, video, quote",
    )
  }

  const typeMeta = getContentTypeMeta(type)
  const externalUrl = data.externalUrl?.trim() || undefined

  if (typeMeta.usesExternalUrl && !externalUrl) {
    return jsonError(
      400,
      type === "video"
        ? "externalUrl is required for video content"
        : "externalUrl is required for link content",
    )
  }

  let title = data.title?.trim() || ""
  let summary = data.summary?.trim() || undefined
  let coverMediaAssetId =
    typeof data.coverMediaAssetId === "string" && data.coverMediaAssetId.trim()
      ? data.coverMediaAssetId.trim()
      : null

  const enrich = await enrichContentFromExternalUrl({
    type,
    externalUrl,
    title,
    summary,
    coverMediaAssetId,
  })
  title = enrich.title
  summary = enrich.summary
  coverMediaAssetId = enrich.coverMediaAssetId

  const contentBody = typeof data.body === "string" ? data.body : ""
  if (type === "quote" && !contentBody.trim()) {
    return jsonError(400, "body (quote content) is required for quote content")
  }

  if (!title && type !== "quote") {
    return jsonError(
      400,
      typeMeta.usesExternalUrl
        ? "title is required (or provide externalUrl so it can be fetched)"
        : "title is required",
    )
  }

  if (typeMeta.requiresSummary && !summary) {
    return jsonError(
      400,
      enrich.fetched
        ? "summary is required for link content (page had no description)"
        : "summary is required for link content (provide summary or a fetchable externalUrl)",
    )
  }

  const slugSource =
    type === "quote" ? getQuoteExcerpt(contentBody, 60, 1) || title || "quote" : title
  const rawSlug = data.slug?.trim() || slugify(slugSource)
  const slugCheck = await checkSlugAvailability(rawSlug)
  if (!slugCheck.ok) {
    return jsonError(409, "Slug is not available", { conflict: slugCheck.conflict, slug: rawSlug })
  }

  let status: ContentStatus = "draft"
  if (data.status) {
    if (
      !["draft", "scheduled", "public", "unlisted", "protected", "published"].includes(data.status)
    ) {
      return jsonError(400, "status must be draft, scheduled, public, unlisted, or protected")
    }
    status = data.status === "published" ? "public" : data.status
  } else if (data.publish === true) {
    status = "public"
  }

  let scheduledAt: Date | null = null
  if (status === "scheduled") {
    const raw = typeof data.scheduledAt === "string" ? data.scheduledAt.trim() : ""
    if (!raw) {
      return jsonError(400, "scheduledAt (ISO date string) is required for scheduled content")
    }
    const parsed = new Date(raw)
    if (Number.isNaN(parsed.getTime())) {
      return jsonError(400, "scheduledAt must be a valid ISO date string")
    }
    if (parsed.getTime() <= Date.now()) {
      return jsonError(400, "scheduledAt must be in the future")
    }
    scheduledAt = parsed
  }

  let passwordHash: string | null = null
  if (status === "protected") {
    if (!data.password?.trim()) {
      return jsonError(400, "password is required for protected content")
    }
    const { hashPostPassword } = await import("../../../../lib/auth/postPassword")
    passwordHash = await hashPostPassword(data.password.trim())
  }

  const primaryLanguage =
    typeof data.primaryLanguage === "string" && data.primaryLanguage.trim()
      ? data.primaryLanguage.trim()
      : "vi"

  const allowedLanguages = asStringArray(data.allowedLanguages) ?? ["vi", "en", "zh"]
  if (!allowedLanguages.includes(primaryLanguage)) {
    allowedLanguages.unshift(primaryLanguage)
  }

  const languageFallbacks: Record<string, string> = {}
  if (
    data.languageFallbacks &&
    typeof data.languageFallbacks === "object" &&
    !Array.isArray(data.languageFallbacks)
  ) {
    for (const [k, v] of Object.entries(data.languageFallbacks)) {
      if (typeof k === "string" && typeof v === "string" && v) {
        languageFallbacks[k] = v
      }
    }
  }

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
      if (locale === primaryLanguage) {
        return jsonError(
          400,
          `translations[${idx}].locale cannot match primaryLanguage ("${primaryLanguage}")`,
        )
      }
      const trBody = typeof tr.body === "string" ? tr.body : ""
      if (type === "quote" && !trBody.trim()) {
        return jsonError(400, `translations[${idx}].body (quote content) is required`)
      }
      if (type !== "quote" && !trTitle) {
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
      if (!allowedLanguages.includes(locale)) {
        allowedLanguages.push(locale)
      }
    }
  }

  const mediaIds = asStringArray(data.mediaIds)
  if (data.mediaIds !== undefined && !mediaIds) {
    return jsonError(400, "mediaIds must be an array of media UUIDs")
  }
  const posseChannels =
    data.posseChannels &&
    typeof data.posseChannels === "object" &&
    !Array.isArray(data.posseChannels)
      ? {
          x: Boolean(data.posseChannels.x),
          facebook: Boolean(data.posseChannels.facebook),
          zalo: Boolean(data.posseChannels.zalo),
          linkedin: Boolean(data.posseChannels.linkedin),
        }
      : undefined

  const tagNames = asStringArray(data.tagNames) ?? []
  const item = await createContent({
    type,
    slug: slugCheck.slug,
    title,
    summary,
    body: data.body ?? "",
    seoTitle: data.seoTitle ?? null,
    seoDescription: data.seoDescription ?? null,
    externalUrl,
    coverMediaAssetId,
    status,
    passwordHash,
    scheduledAt,
    posseChannels,
    primaryLanguage,
    allowedLanguages,
    languageFallbacks,
    tagNames,
  })

  if (translationsInput?.length) {
    for (const tr of translationsInput) {
      await upsertTranslation({
        contentItemId: item.id,
        locale: tr.locale,
        title: tr.title,
        summary: tr.summary,
        body: tr.body,
        seoTitle: tr.seoTitle,
        seoDescription: tr.seoDescription,
      })
    }
  }

  if (mediaIds && mediaIds.length > 0) {
    await setContentMedia(item.id, mediaIds)
  }

  let posseMessage: string | undefined
  if (status === "public" && item.posseChannels) {
    const results = await crossPost(item, item.posseChannels)
    const formatted = formatPosseResults(results)
    if (formatted) posseMessage = formatted
  }

  const saved = (await getContentById(item.id)) ?? item
  const [translations, media, cover] = await Promise.all([
    listTranslations(item.id),
    listContentMedia(item.id),
    getMediaAssetForCover(saved.coverMediaAssetId),
  ])
  return jsonOk(
    {
      ...serializeContent(saved, translations, { media, cover }),
      ...(enrich.warnings.length > 0 ? { unfurlWarnings: enrich.warnings } : {}),
      ...(posseMessage ? { posse: posseMessage } : {}),
    },
    201,
  )
}
