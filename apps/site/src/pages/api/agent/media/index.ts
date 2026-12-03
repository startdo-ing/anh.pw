import type { APIRoute } from "astro"
import { jsonError, jsonOk, requireManagementToken } from "../../../../lib/auth/managementToken"
import {
  listMediaAssetsPage,
  type MediaKindFilter,
  type MediaUsageFilter,
  saveUpload,
} from "../../../../lib/media/storage"
import { getMediaTagNamesMap, syncMediaTags } from "../../../../lib/models/mediaTags"
import { getMediaUsageMap } from "../../../../lib/models/mediaUsage"

function parseKind(value: string | null): MediaKindFilter {
  if (value === "image" || value === "video" || value === "pdf" || value === "all") return value
  return "all"
}

function parseUsage(value: string | null): MediaUsageFilter {
  if (value === "used" || value === "unused" || value === "all") return value
  return "all"
}

export const GET: APIRoute = async ({ request, url }) => {
  const denied = await requireManagementToken(request, "media:read")
  if (denied) return denied

  const q = url.searchParams.get("q") ?? undefined
  const kind = parseKind(url.searchParams.get("kind"))
  const usage = parseUsage(url.searchParams.get("usage"))
  const tag = url.searchParams.get("tag")?.trim() || undefined
  const cursor = url.searchParams.get("cursor")
  const limitRaw = url.searchParams.get("limit")
  const limit = limitRaw ? Number(limitRaw) : undefined

  const { assets, nextCursor } = await listMediaAssetsPage({
    q,
    kind,
    usage,
    tag,
    cursor,
    limit: Number.isFinite(limit) ? limit : undefined,
  })

  const ids = assets.map((a) => a.id)
  const [usageMap, tagNames] = await Promise.all([getMediaUsageMap(ids), getMediaTagNamesMap(ids)])

  return jsonOk({
    items: assets.map((asset) => ({
      id: asset.id,
      filename: asset.filename,
      mime: asset.mime,
      size: asset.size,
      cdnUrl: asset.cdnUrl,
      thumbnailUrl: asset.thumbnailUrl,
      tagNames: tagNames[asset.id] ?? [],
      usage: usageMap[asset.id] ?? [],
      createdAt: asset.createdAt.toISOString(),
    })),
    nextCursor,
  })
}

export const POST: APIRoute = async ({ request }) => {
  const denied = await requireManagementToken(request, "media:write")
  if (denied) return denied

  let form: FormData
  try {
    form = await request.formData()
  } catch {
    return jsonError(400, "Expected multipart form data with a file field")
  }

  const file = form.get("file")
  if (!(file instanceof File) || file.size === 0) {
    return jsonError(400, "file is required")
  }

  const rawTags = form.get("tags")
  const initialTags =
    typeof rawTags === "string" && rawTags.trim()
      ? rawTags
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean)
      : []

  try {
    const asset = await saveUpload(file)
    const tagNames = initialTags.length > 0 ? await syncMediaTags(asset.id, initialTags) : []
    return jsonOk(
      {
        id: asset.id,
        filename: asset.filename,
        mime: asset.mime,
        size: asset.size,
        cdnUrl: asset.cdnUrl,
        thumbnailUrl: asset.thumbnailUrl,
        tagNames,
        createdAt: asset.createdAt.toISOString(),
      },
      201,
    )
  } catch (error) {
    const message = error instanceof Error ? error.message : "Upload failed"
    return jsonError(400, message)
  }
}
