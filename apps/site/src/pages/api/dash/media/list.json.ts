import type { APIRoute } from "astro"
import {
  listMediaAssetsPage,
  type MediaKindOption,
  type MediaUsageFilter,
} from "../../../../lib/media/storage"
import { getMediaTagNamesMap, listMediaTags } from "../../../../lib/models/mediaTags"
import { getMediaUsageMap } from "../../../../lib/models/mediaUsage"

const KIND_OPTIONS: MediaKindOption[] = ["image", "video", "pdf"]

function parseKinds(value: string | null): "all" | MediaKindOption[] {
  if (!value || value === "all") return "all"
  const parts = value
    .split(",")
    .map((p) => p.trim())
    .filter((p): p is MediaKindOption => p === "image" || p === "video" || p === "pdf")
  const unique = KIND_OPTIONS.filter((k) => parts.includes(k))
  if (unique.length === 0 || unique.length === KIND_OPTIONS.length) return "all"
  return unique
}

function parseUsage(value: string | null): MediaUsageFilter {
  if (value === "used" || value === "unused" || value === "all") return value
  return "all"
}

function parseTags(value: string | null): string[] | undefined {
  if (!value?.trim()) return undefined
  const slugs = value
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
  return slugs.length > 0 ? slugs : undefined
}

export const GET: APIRoute = async ({ locals, url }) => {
  if (!locals.session) {
    return Response.json({ ok: false, error: "Unauthorized" }, { status: 401 })
  }

  const q = url.searchParams.get("q") ?? undefined
  const kind = parseKinds(url.searchParams.get("kind"))
  const usage = parseUsage(url.searchParams.get("usage"))
  const tag = parseTags(url.searchParams.get("tag"))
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
