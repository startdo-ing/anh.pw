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
    !["draft", "public", "unlisted", "protected", "published"].includes(statusParam)
  ) {
    return jsonError(
      400,
      "Invalid status. Expected draft, public, unlisted, protected, or published",
    )
  }

  const items = await listAllContent({
    type: typeParam as ContentType | undefined,
    status: statusParam as ContentStatus | undefined,
  })

  return jsonOk({ items: items.map(serializeContent) })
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
    externalUrl?: string
    coverMediaAssetId?: string | null
    tagNames?: unknown
    publish?: boolean
    status?: "draft" | "public" | "unlisted" | "protected" | "published"
    password?: string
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
    if (!["draft", "public", "unlisted", "protected", "published"].includes(data.status)) {
      return jsonError(400, "status must be draft, public, unlisted, or protected")
    }
    status = data.status === "published" ? "public" : data.status
  } else if (data.publish === true) {
    status = "public"
  }

  let passwordHash: string | null = null
  if (status === "protected") {
    if (!data.password?.trim()) {
      return jsonError(400, "password is required for protected content")
    }
    const { hashPostPassword } = await import("../../../../lib/auth/postPassword")
    passwordHash = await hashPostPassword(data.password.trim())
  }

  const tagNames = asStringArray(data.tagNames) ?? []
  const item = await createContent({
    type,
    slug: slugCheck.slug,
    title,
    summary,
    body: data.body ?? "",
    externalUrl,
    coverMediaAssetId,
    status,
    passwordHash,
    tagNames,
  })

  let posseMessage: string | undefined
  if (status === "public" && item.posseChannels) {
    const results = await crossPost(item, item.posseChannels)
    const formatted = formatPosseResults(results)
    if (formatted) posseMessage = formatted
  }

  const saved = (await getContentById(item.id)) ?? item
  return jsonOk(
    {
      ...serializeContent(saved),
      ...(enrich.warnings.length > 0 ? { unfurlWarnings: enrich.warnings } : {}),
      ...(posseMessage ? { posse: posseMessage } : {}),
    },
    201,
  )
}
