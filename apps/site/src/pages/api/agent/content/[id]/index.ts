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
  updateContent,
} from "../../../../../lib/models/content"
import { checkSlugAvailability } from "../../../../../lib/models/slug"

export const GET: APIRoute = async ({ params, request }) => {
  const denied = requireManagementToken(request)
  if (denied) return denied

  const id = params.id
  if (!id) return jsonError(400, "id is required")

  const item = await getContentById(id)
  if (!item) return jsonError(404, "Content not found")
  return jsonOk(serializeContent(item))
}

export const PATCH: APIRoute = async ({ params, request }) => {
  const denied = requireManagementToken(request)
  if (denied) return denied

  const id = params.id
  if (!id) return jsonError(400, "id is required")

  const existing = await getContentById(id)
  if (!existing) return jsonError(404, "Content not found")

  const body = await readJsonBody<{
    title?: string
    summary?: string | null
    body?: string
    externalUrl?: string | null
    coverMediaAssetId?: string | null
    slug?: string
    type?: string
    tagNames?: unknown
    status?: string
    password?: string
    /** When true, re-fetch the page even if title/summary/cover are already set (still only fills empty fields unless forceReplace). */
    unfurl?: boolean
  }>(request)
  if (!body.ok) return body.response

  const data = body.data
  const patch: Parameters<typeof updateContent>[1] = {}

  if (data.status !== undefined) {
    if (!["draft", "public", "unlisted", "protected", "published"].includes(data.status)) {
      return jsonError(
        400,
        "Invalid status. Expected draft, public, unlisted, protected, or published",
      )
    }
    patch.status = data.status === "published" ? "public" : (data.status as ContentStatus)
  }

  const targetStatus = patch.status ?? existing.status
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

  if (data.title !== undefined) {
    const title = data.title.trim()
    if (!title) return jsonError(400, "title cannot be empty")
    patch.title = title
  }
  if (data.summary !== undefined) {
    patch.summary = data.summary === null ? null : String(data.summary).trim() || null
  }
  if (data.body !== undefined) patch.body = String(data.body)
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

  const updated = await updateContent(id, patch)
  if (!updated) return jsonError(404, "Content not found")
  return jsonOk({
    ...serializeContent(updated),
    ...(unfurlWarnings.length > 0 ? { unfurlWarnings } : {}),
  })
}

export const DELETE: APIRoute = async ({ params, request, url }) => {
  const denied = requireManagementToken(request)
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
