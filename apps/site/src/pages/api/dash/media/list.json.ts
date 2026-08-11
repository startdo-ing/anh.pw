import type { APIRoute } from "astro"
import {
  listMediaAssetsPage,
  type MediaKindFilter,
  type MediaUsageFilter,
} from "../../../../lib/media/storage"
import { getMediaTagNamesMap, listMediaTags } from "../../../../lib/models/mediaTags"
import { getMediaUsageMap } from "../../../../lib/models/mediaUsage"

function parseKind(value: string | null): MediaKindFilter {
  if (value === "image" || value === "video" || value === "pdf" || value === "all") return value
  return "all"
}

function parseUsage(value: string | null): MediaUsageFilter {
  if (value === "used" || value === "unused" || value === "all") return value
  return "all"
}

export const GET: APIRoute = async ({ locals, url }) => {
  if (!locals.session) {
    return Response.json({ ok: false, error: "Unauthorized" }, { status: 401 })
  }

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
  const [usageMap, tagNames, allTags] = await Promise.all([
    getMediaUsageMap(ids),
    getMediaTagNamesMap(ids),
    listMediaTags(),
  ])

  return Response.json({
    ok: true,
    assets: assets.map((asset) => ({
      id: asset.id,
      filename: asset.filename,
      mime: asset.mime,
      size: asset.size,
      cdnUrl: asset.cdnUrl,
      thumbnailUrl: asset.thumbnailUrl,
      tagNames: tagNames[asset.id] ?? [],
    })),
    usage: usageMap,
    tags: allTags,
    nextCursor,
  })
}
