import { db } from "@anh-pw/db"
import { mediaAssets, memos } from "@anh-pw/db/schema"
import { desc } from "drizzle-orm"
import {
  type AttachmentsCounts,
  classifyAttachmentCategory,
  extractMemoAttachmentRefs,
  formatAttachmentExtLabel,
  type NoteAttachmentItem,
  stripMarkdownForPreview,
} from "../notes/attachments"
import { bodyMentionsAsset, getMediaUsageMap } from "./mediaUsage"
import { buildMemosWhereClause, type ListMemosOptions, type MemoMetadata } from "./memos"

export type AttachmentMemoFilters = Pick<
  ListMemosOptions,
  "tag" | "space" | "date" | "onlyPinned" | "onlyTasks"
>

/** List attachments referenced inside memos (optionally filtered by memo category/tag/space/date) plus unused uploads. */
export async function listMemoAttachments(filters: AttachmentMemoFilters = {}): Promise<{
  items: NoteAttachmentItem[]
  counts: AttachmentsCounts
}> {
  const hasMemoFilters = Boolean(
    filters.onlyPinned || filters.onlyTasks || filters.tag || filters.space || filters.date,
  )

  const filteredWhere = buildMemosWhereClause({ ...filters, includeArchived: false })

  const [memoRows, assetRows, contentUsageMap] = await Promise.all([
    db
      .select({
        id: memos.id,
        content: memos.content,
        space: memos.space,
        metadata: memos.metadata,
        createdAt: memos.createdAt,
      })
      .from(memos)
      .where(filteredWhere)
      .orderBy(desc(memos.createdAt)),
    db.select().from(mediaAssets).orderBy(desc(mediaAssets.createdAt)),
    getMediaUsageMap(),
  ])

  const assetByUrl = new Map<string, (typeof assetRows)[number]>()
  for (const asset of assetRows) {
    if (asset.cdnUrl) assetByUrl.set(asset.cdnUrl, asset)
    if (asset.thumbnailUrl) assetByUrl.set(asset.thumbnailUrl, asset)
  }

  const findMatchingAsset = (url: string) =>
    assetByUrl.get(url) ??
    assetRows.find(
      (a) => url.includes(`/media/${a.id}`) || (a.storagePath && url.includes(a.storagePath)),
    ) ??
    null

  const matchedAssetIds = new Set<string>()
  const items: NoteAttachmentItem[] = []
  const seenMemoUrlKeys = new Set<string>()

  for (const memo of memoRows) {
    const snippet = stripMarkdownForPreview(memo.content, 84) || null
    const refs = extractMemoAttachmentRefs(memo.content, memo.metadata as MemoMetadata | null)

    // Also detect media assets referenced via /media/{id} or CDN URL even if not markdown-linked
    for (const asset of assetRows) {
      if (bodyMentionsAsset(memo.content, asset.id, asset.cdnUrl)) {
        if (!refs.some((r) => r.url === asset.cdnUrl || r.url.includes(`/media/${asset.id}`))) {
          refs.push({ url: asset.cdnUrl, filename: asset.filename, mime: asset.mime })
        }
      }
    }

    for (const ref of refs) {
      const asset = findMatchingAsset(ref.url)

      if (asset) {
        matchedAssetIds.add(asset.id)
      }

      const dedupKey = `${memo.id}::${asset?.id ?? ref.url}`
      if (seenMemoUrlKeys.has(dedupKey)) continue
      seenMemoUrlKeys.add(dedupKey)

      const filename = asset?.filename ?? ref.filename
      const mime = asset?.mime ?? ref.mime ?? ""
      const category = classifyAttachmentCategory(filename || ref.url, mime)

      items.push({
        id: asset ? `memo-${memo.id}-asset-${asset.id}` : `memo-${memo.id}-${items.length}`,
        assetId: asset?.id ?? null,
        filename,
        url: asset?.cdnUrl ?? ref.url,
        thumbnailUrl: asset?.thumbnailUrl ?? null,
        mime,
        extLabel: formatAttachmentExtLabel(filename || ref.url, mime),
        size: asset?.size ?? null,
        width: asset?.width ?? null,
        height: asset?.height ?? null,
        category,
        isUnused: false,
        memoId: memo.id,
        memoSpace: memo.space ?? null,
        memoSnippet: snippet,
        createdAt: new Date(memo.createdAt).toISOString(),
      })
    }
  }

  // Only include unused media uploads when no note-level filter is active
  if (!hasMemoFilters) {
    for (const asset of assetRows) {
      if (matchedAssetIds.has(asset.id)) continue
      const contentRefs = contentUsageMap[asset.id]
      if (contentRefs && contentRefs.length > 0) continue

      const category = classifyAttachmentCategory(asset.filename, asset.mime)
      items.push({
        id: `unused-${asset.id}`,
        assetId: asset.id,
        filename: asset.filename,
        url: asset.cdnUrl,
        thumbnailUrl: asset.thumbnailUrl ?? null,
        mime: asset.mime,
        extLabel: formatAttachmentExtLabel(asset.filename, asset.mime),
        size: asset.size,
        width: asset.width ?? null,
        height: asset.height ?? null,
        category,
        isUnused: true,
        memoId: null,
        memoSpace: null,
        memoSnippet: null,
        createdAt: new Date(asset.createdAt).toISOString(),
      })
    }
  }

  items.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())

  const counts: AttachmentsCounts = {
    all: items.length,
    media: items.filter((i) => i.category === "media").length,
    audio: items.filter((i) => i.category === "audio").length,
    documents: items.filter((i) => i.category === "documents").length,
    unused: items.filter((i) => i.isUnused).length,
  }

  return { items, counts }
}
