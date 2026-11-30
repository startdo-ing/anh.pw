import type { APIRoute } from "astro"
import { enrichContentFromExternalUrl } from "../../../../lib/agent/enrichFromUrl"
import { asStringArray, isContentType, serializeContent } from "../../../../lib/agent/serialize"
import {
  jsonError,
  jsonOk,
  readJsonBody,
  requireManagementToken,
} from "../../../../lib/auth/managementToken"
import { getContentTypeMeta } from "../../../../lib/contentTypes"
import type { ContentStatus, ContentType } from "../../../../lib/models/content"
import { createContent, getContentById, listAllContent } from "../../../../lib/models/content"
import { checkSlugAvailability } from "../../../../lib/models/slug"
import { crossPost, formatPosseResults } from "../../../../lib/posse/index"
import { slugify } from "../../../../lib/slug"

export const GET: APIRoute = async ({ request, url }) => {
  const denied = requireManagementToken(request)
  if (denied) return denied

  const typeParam = url.searchParams.get("type")
  const statusParam = url.searchParams.get("status")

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

  const items = await listAllContent({
    type: typeParam as ContentType | undefined,
    status: statusParam as ContentStatus | undefined,
  })

  return jsonOk({ items: items.map((item) => serializeContent(item)) })
}

export const POST: APIRoute = async ({ request }) => {
  const denied = requireManagementToken(request)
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

  if (!title) {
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

  const rawSlug = data.slug?.trim() || slugify(title)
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
      if (!allowedLanguages.includes(locale)) {
        allowedLanguages.push(locale)
      }
    }
  }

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
    primaryLanguage,
    allowedLanguages,
    languageFallbacks,
    tagNames,
  })

  if (translationsInput?.length) {
    const { upsertTranslation } = await import("../../../../lib/models/content")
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

  let posseMessage: string | undefined
  if (status === "public" && item.posseChannels) {
    const results = await crossPost(item, item.posseChannels)
    const formatted = formatPosseResults(results)
    if (formatted) posseMessage = formatted
  }

  const saved = (await getContentById(item.id)) ?? item
  const { listTranslations } = await import("../../../../lib/models/content")
  const translations = await listTranslations(item.id)
  return jsonOk(
    {
      ...serializeContent(saved, translations),
      ...(enrich.warnings.length > 0 ? { unfurlWarnings: enrich.warnings } : {}),
      ...(posseMessage ? { posse: posseMessage } : {}),
    },
    201,
  )
}
