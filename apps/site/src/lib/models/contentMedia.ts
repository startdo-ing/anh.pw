import { db } from "@anh-pw/db"
import { contentMedia, mediaAssets } from "@anh-pw/db/schema"
import { asc, eq, inArray } from "drizzle-orm"
import { previewUrl } from "../media/thumbnails"

export type ContentMediaItem = {
  id: string
  filename: string
  mime: string
  cdnUrl: string
  thumbnailUrl: string | null
  width: number | null
  height: number | null
  displayOrder: number
  previewUrl: string
}

export async function listContentMedia(contentItemId: string): Promise<ContentMediaItem[]> {
  const rows = await db
    .select({
      id: mediaAssets.id,
      filename: mediaAssets.filename,
      mime: mediaAssets.mime,
      cdnUrl: mediaAssets.cdnUrl,
      thumbnailUrl: mediaAssets.thumbnailUrl,
      width: mediaAssets.width,
      height: mediaAssets.height,
      displayOrder: contentMedia.displayOrder,
    })
    .from(contentMedia)
    .innerJoin(mediaAssets, eq(contentMedia.mediaAssetId, mediaAssets.id))
    .where(eq(contentMedia.contentItemId, contentItemId))
    .orderBy(asc(contentMedia.displayOrder), asc(mediaAssets.createdAt))

  return rows.map((row) => ({
    ...row,
    previewUrl: previewUrl(row),
  }))
}

export async function listContentMediaForMany(
  contentItemIds: string[],
): Promise<Map<string, ContentMediaItem[]>> {
  const map = new Map<string, ContentMediaItem[]>()
  if (contentItemIds.length === 0) return map

  const rows = await db
    .select({
      contentItemId: contentMedia.contentItemId,
      id: mediaAssets.id,
      filename: mediaAssets.filename,
      mime: mediaAssets.mime,
      cdnUrl: mediaAssets.cdnUrl,
      thumbnailUrl: mediaAssets.thumbnailUrl,
      width: mediaAssets.width,
      height: mediaAssets.height,
      displayOrder: contentMedia.displayOrder,
    })
    .from(contentMedia)
    .innerJoin(mediaAssets, eq(contentMedia.mediaAssetId, mediaAssets.id))
    .where(inArray(contentMedia.contentItemId, contentItemIds))
    .orderBy(asc(contentMedia.displayOrder), asc(mediaAssets.createdAt))

  for (const row of rows) {
    const list = map.get(row.contentItemId) ?? []
    list.push({
      id: row.id,
      filename: row.filename,
      mime: row.mime,
      cdnUrl: row.cdnUrl,
      thumbnailUrl: row.thumbnailUrl,
      width: row.width,
      height: row.height,
      displayOrder: row.displayOrder,
      previewUrl: previewUrl(row),
    })
    map.set(row.contentItemId, list)
  }

  return map
}

/** Replace gallery attachments with an ordered list of media asset IDs. */
export async function setContentMedia(
  contentItemId: string,
  mediaAssetIds: string[],
): Promise<void> {
  const unique = [...new Set(mediaAssetIds.filter(Boolean))]

  await db.delete(contentMedia).where(eq(contentMedia.contentItemId, contentItemId))

  if (unique.length === 0) return

  await db.insert(contentMedia).values(
    unique.map((mediaAssetId, index) => ({
      contentItemId,
      mediaAssetId,
      displayOrder: index,
    })),
  )
}

/** Load a single media asset for use as a content cover. */
export async function getMediaAssetForCover(
  mediaAssetId: string | null | undefined,
): Promise<ContentMediaItem | null> {
  if (!mediaAssetId) return null

  const rows = await db
    .select({
      id: mediaAssets.id,
      filename: mediaAssets.filename,
      mime: mediaAssets.mime,
      cdnUrl: mediaAssets.cdnUrl,
      thumbnailUrl: mediaAssets.thumbnailUrl,
      width: mediaAssets.width,
      height: mediaAssets.height,
    })
    .from(mediaAssets)
    .where(eq(mediaAssets.id, mediaAssetId))
    .limit(1)

  const row = rows[0]
  if (!row) return null

  return {
    ...row,
    displayOrder: 0,
    previewUrl: previewUrl(row),
  }
}
