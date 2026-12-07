import { db } from "@anh-pw/db"
import { mediaAssets, memos } from "@anh-pw/db/schema"
import { and, desc, eq, isNull } from "drizzle-orm"
import {
  type AttachmentsCounts,
  classifyAttachmentCategory,
  extractMemoAttachmentRefs,
  filenameFromUrl,
  formatAttachmentExtLabel,
  type NoteAttachmentItem,
  stripMarkdownForPreview,
} from "../notes/attachments"
import { parseAndStripLinkDetails } from "../notes/linkDetails"
import {
  aggregateSidebarStats,
  mergeKnownSpaces,
  type SidebarStats,
  toLocalDateKey,
} from "../notes/listing"
import { isTaskMemo } from "../notes/metadata"
import { LINK_PREVIEW_MEDIA_TAG } from "../unfurl"
import { getMediaTagNamesMap, slugifyMediaTag } from "./mediaTags"
import { bodyMentionsAsset, getMediaUsageMap } from "./mediaUsage"
import { getRegisteredSpaces, type ListMemosOptions, type MemoMetadata } from "./memos"

export type AttachmentMemoFilters = Pick<
  ListMemosOptions,
  "tag" | "space" | "date" | "onlyPinned" | "onlyTasks"
>

interface AttachmentEntryWithMeta {
  item: NoteAttachmentItem
  isPinned: boolean
  hasTask: boolean
  space: string | null
  tags: string[]
  dateKey: string
}

/** List attachments referenced inside memos (optionally filtered by memo category/tag/space/date), plus view-scoped sidebar stats. */
export async function listMemoAttachments(filters: AttachmentMemoFilters = {}): Promise<{
  items: NoteAttachmentItem[]
  counts: AttachmentsCounts
  viewStats: SidebarStats
}> {
  const hasMemoFilters = Boolean(
    filters.onlyPinned || filters.onlyTasks || filters.tag || filters.space || filters.date,
  )

  const assetRows = await db.select().from(mediaAssets).orderBy(desc(mediaAssets.createdAt))
  const assetIds = assetRows.map((a) => a.id)

  const [memoRows, contentUsageMap, registeredSpaces, tagNamesMap] = await Promise.all([
    db
      .select({
        id: memos.id,
        content: memos.content,
        isPinned: memos.isPinned,
        space: memos.space,
        metadata: memos.metadata,
        createdAt: memos.createdAt,
      })
      .from(memos)
      .where(and(eq(memos.isArchived, false), isNull(memos.deletedAt)))
      .orderBy(desc(memos.createdAt)),
    getMediaUsageMap(assetIds),
    getRegisteredSpaces(),
    getMediaTagNamesMap(assetIds),
  ])

  const isLinkPreviewAsset = (assetId: string): boolean =>
    (tagNamesMap[assetId] ?? []).some((name) => slugifyMediaTag(name) === LINK_PREVIEW_MEDIA_TAG)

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
  const allEntries: AttachmentEntryWithMeta[] = []
  const seenMemoUrlKeys = new Set<string>()
  const seenPreviewKeys = new Set<string>()

  for (const memo of memoRows) {
    const snippet = stripMarkdownForPreview(memo.content, 84) || null
    const meta = (memo.metadata || {}) as MemoMetadata
    const memoTags = Array.isArray(meta.tags) ? meta.tags : []
    const memoHasTask = isTaskMemo({ content: memo.content, metadata: meta })
    const memoDateKey = toLocalDateKey(memo.createdAt)
    const { cleanedMarkdown, detailsList } = parseAndStripLinkDetails(memo.content)
    const refs = extractMemoAttachmentRefs(cleanedMarkdown, meta)

    // Also detect media assets referenced directly in the cleaned note body (excluding :::link-details blocks)
    for (const asset of assetRows) {
      if (isLinkPreviewAsset(asset.id)) continue
      if (bodyMentionsAsset(cleanedMarkdown, asset.id, asset.cdnUrl)) {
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
      const assetIsLinkPreview = asset ? isLinkPreviewAsset(asset.id) : false

      const dedupKey = `${memo.id}::${asset?.id ?? ref.url}`
      if (seenMemoUrlKeys.has(dedupKey)) continue
      seenMemoUrlKeys.add(dedupKey)

      const filename = asset?.filename ?? ref.filename
      const mime = asset?.mime ?? ref.mime ?? ""
      const category = classifyAttachmentCategory(filename || ref.url, mime)

      allEntries.push({
        item: {
          id: asset ? `memo-${memo.id}-asset-${asset.id}` : `memo-${memo.id}-${allEntries.length}`,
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
          isLinkPreview: assetIsLinkPreview,
          memoId: memo.id,
          memoSpace: memo.space ?? null,
          memoSnippet: snippet,
          memoContent: memo.content,
          createdAt: new Date(memo.createdAt).toISOString(),
        },
        isPinned: Boolean(memo.isPinned),
        hasTask: memoHasTask,
        space: memo.space ?? null,
        tags: memoTags,
        dateKey: memoDateKey,
      })
    }

    // Collect :::link-details preview images separately so they appear under Link Previews
    for (const detail of detailsList) {
      if (!detail.image) continue
      const asset = findMatchingAsset(detail.image)
      if (asset) {
        matchedAssetIds.add(asset.id)
      }

      const dedupKey = `${memo.id}::preview::${asset?.id ?? detail.image}`
      if (seenPreviewKeys.has(dedupKey)) continue
      seenPreviewKeys.add(dedupKey)

      const filename =
        asset?.filename ?? (detail.title || filenameFromUrl(detail.image, "link-preview"))
      const mime = asset?.mime ?? ""
      const category = classifyAttachmentCategory(filename || detail.image, mime)

      allEntries.push({
        item: {
          id: asset
            ? `memo-${memo.id}-preview-${asset.id}`
            : `memo-${memo.id}-preview-${allEntries.length}`,
          assetId: asset?.id ?? null,
          filename,
          url: asset?.cdnUrl ?? detail.image,
          thumbnailUrl: asset?.thumbnailUrl ?? null,
          mime,
          extLabel: formatAttachmentExtLabel(filename || detail.image, mime),
          size: asset?.size ?? null,
          width: asset?.width ?? null,
          height: asset?.height ?? null,
          category,
          isUnused: false,
          isLinkPreview: true,
          linkSourceUrl: detail.url,
          linkTitle: detail.title,
          memoId: memo.id,
          memoSpace: memo.space ?? null,
          memoSnippet: snippet,
          memoContent: memo.content,
          createdAt: new Date(memo.createdAt).toISOString(),
        },
        isPinned: Boolean(memo.isPinned),
        hasTask: memoHasTask,
        space: memo.space ?? null,
        tags: memoTags,
        dateKey: memoDateKey,
      })
    }
  }

  // Include truly unused media uploads (not referenced by any memo or content item)
  for (const asset of assetRows) {
    if (matchedAssetIds.has(asset.id)) continue
    const contentRefs = contentUsageMap[asset.id]
    if (contentRefs && contentRefs.length > 0) continue

    const category = classifyAttachmentCategory(asset.filename, asset.mime)
    const linkPreview = isLinkPreviewAsset(asset.id)
    allEntries.push({
      item: {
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
        isLinkPreview: linkPreview,
        memoId: null,
        memoSpace: null,
        memoSnippet: null,
        createdAt: new Date(asset.createdAt).toISOString(),
      },
      isPinned: false,
      hasTask: false,
      space: asset.space ?? null,
      tags: [],
      dateKey: toLocalDateKey(asset.createdAt),
    })
  }

  const knownSpaces = mergeKnownSpaces(
    registeredSpaces,
    memoRows.map((m) => m.space),
  )
  const lockedSpaceSet = new Set(knownSpaces.filter((s) => s.locked).map((s) => s.name))
  const viewStats = aggregateSidebarStats(allEntries, knownSpaces)

  const filteredEntries = allEntries.filter((entry) => {
    if (!filters.space && entry.space && lockedSpaceSet.has(entry.space)) return false
    if (!hasMemoFilters) return true
    if (entry.item.isUnused) {
      // Orphaned assets stay manageable inside the space they belonged to.
      return Boolean(
        filters.space &&
          entry.space === filters.space &&
          !filters.onlyPinned &&
          !filters.onlyTasks &&
          !filters.tag &&
          !filters.date,
      )
    }
    if (filters.onlyPinned && !entry.isPinned) return false
    if (filters.onlyTasks && !entry.hasTask) return false
    if (filters.space && entry.space !== filters.space) return false
    if (filters.tag) {
      const cleanTag = filters.tag.replace(/^#/, "").trim()
      if (!entry.tags.includes(cleanTag)) return false
    }
    if (filters.date && entry.dateKey !== filters.date) return false
    return true
  })

  const items = filteredEntries
    .map((e) => e.item)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())

  const counts: AttachmentsCounts = {
    all: items.filter((i) => !i.isLinkPreview).length,
    media: items.filter((i) => !i.isLinkPreview && i.category === "media").length,
    audio: items.filter((i) => !i.isLinkPreview && i.category === "audio").length,
    documents: items.filter((i) => !i.isLinkPreview && i.category === "documents").length,
    linkPreviews: items.filter((i) => Boolean(i.isLinkPreview)).length,
    unused: items.filter((i) => i.isUnused).length,
  }

  return { items, counts, viewStats }
}
