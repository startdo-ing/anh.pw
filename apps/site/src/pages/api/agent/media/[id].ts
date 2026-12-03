import type { APIRoute } from "astro"
import { asStringArray } from "../../../../lib/agent/serialize"
import {
  jsonError,
  jsonOk,
  readJsonBody,
  requireConfirm,
  requireManagementToken,
} from "../../../../lib/auth/managementToken"
import {
  commitRenameMediaAsset,
  deleteMediaAsset,
  findMediaAsset,
} from "../../../../lib/media/storage"
import {
  addMediaTag,
  getMediaTagNamesMap,
  removeMediaTag,
  syncMediaTags,
} from "../../../../lib/models/mediaTags"
import { getMediaUsageMap } from "../../../../lib/models/mediaUsage"

export const GET: APIRoute = async ({ params, request }) => {
  const denied = await requireManagementToken(request, "media:read")
  if (denied) return denied

  const id = params.id?.trim()
  if (!id) return jsonError(400, "id is required")

  const asset = await findMediaAsset(id)
  if (!asset) return jsonError(404, "Media not found")

  const [usageMap, tagMap] = await Promise.all([
    getMediaUsageMap([asset.id]),
    getMediaTagNamesMap([asset.id]),
  ])

  return jsonOk({
    id: asset.id,
    filename: asset.filename,
    mime: asset.mime,
    size: asset.size,
    width: asset.width,
    height: asset.height,
    cdnUrl: asset.cdnUrl,
    thumbnailUrl: asset.thumbnailUrl,
    tagNames: tagMap[asset.id] ?? [],
    usage: usageMap[asset.id] ?? [],
    createdAt: asset.createdAt.toISOString(),
  })
}

export const PATCH: APIRoute = async ({ params, request }) => {
  const denied = await requireManagementToken(request, "media:write")
  if (denied) return denied

  const id = params.id?.trim()
  if (!id) return jsonError(400, "id is required")

  const existing = await findMediaAsset(id)
  if (!existing) return jsonError(404, "Media not found")

  const body = await readJsonBody<{
    filename?: unknown
    tagNames?: unknown
    action?: unknown
    tag?: unknown
  }>(request)
  if (!body.ok) return body.response

  const data = body.data
  let asset = existing
  let renamedFromUrl: string | undefined

  if (data.filename !== undefined) {
    const filename = typeof data.filename === "string" ? data.filename.trim() : ""
    if (!filename) return jsonError(400, "filename cannot be empty")
    const committed = await commitRenameMediaAsset(id, filename)
    if (!committed) return jsonError(404, "Media not found")
    asset = committed.asset
    renamedFromUrl = committed.oldUrl
  }

  let updatedTags: string[] | undefined
  if (data.action === "add" && typeof data.tag === "string") {
    updatedTags = await addMediaTag(id, data.tag)
  } else if (data.action === "remove" && typeof data.tag === "string") {
    updatedTags = await removeMediaTag(id, data.tag)
  } else if (data.tagNames !== undefined) {
    const tagNames = asStringArray(data.tagNames)
    if (!tagNames) return jsonError(400, "tagNames must be an array of strings")
    updatedTags = await syncMediaTags(id, tagNames)
  }

  const [usageMap, tagMap] = await Promise.all([
    getMediaUsageMap([asset.id]),
    updatedTags !== undefined
      ? Promise.resolve({ [asset.id]: updatedTags })
      : getMediaTagNamesMap([asset.id]),
  ])

  return jsonOk({
    id: asset.id,
    filename: asset.filename,
    mime: asset.mime,
    size: asset.size,
    width: asset.width,
    height: asset.height,
    cdnUrl: asset.cdnUrl,
    thumbnailUrl: asset.thumbnailUrl,
    tagNames: tagMap[asset.id] ?? [],
    usage: usageMap[asset.id] ?? [],
    createdAt: asset.createdAt.toISOString(),
    ...(renamedFromUrl ? { oldUrl: renamedFromUrl } : {}),
  })
}

export const DELETE: APIRoute = async ({ params, request, url }) => {
  const denied = await requireManagementToken(request, "media:write")
  if (denied) return denied

  const id = params.id
  if (!id) return jsonError(400, "id is required")

  const body = await readJsonBody(request)
  if (!body.ok) return body.response

  const confirmError = requireConfirm(body.data, url)
  if (confirmError) return confirmError

  const existing = await findMediaAsset(id)
  if (!existing) return jsonError(404, "Media not found")

  try {
    await deleteMediaAsset(id)
  } catch (error) {
    const message = error instanceof Error ? error.message : "Delete failed"
    return jsonError(500, message)
  }

  return jsonOk({ deleted: true, id })
}
