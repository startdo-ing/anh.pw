import { db } from "@anh-pw/db"
import { contentItems, contentMedia, mediaAssets, people, personAssets } from "@anh-pw/db/schema"
import { eq, inArray, isNotNull, sql } from "drizzle-orm"

export type MediaUsageRole = "cover" | "gallery" | "embedded" | "person_avatar" | "person_asset"

export type MediaUsageRef = {
  contentId: string
  title: string
  slug: string
  role: MediaUsageRole
}

export type MediaUsageMap = Record<string, MediaUsageRef[]>

function pushUsage(map: MediaUsageMap, assetId: string, ref: MediaUsageRef) {
  const list = map[assetId] ?? []
  if (list.some((r) => r.contentId === ref.contentId && r.role === ref.role)) return
  list.push(ref)
  map[assetId] = list
}

/** True if Markdown/HTML body references this asset via CDN URL or legacy /media/{id}. */
export function bodyMentionsAsset(body: string, assetId: string, cdnUrl: string): boolean {
  if (!body) return false
  if (cdnUrl && body.includes(cdnUrl)) return true
  return body.includes(`/media/${assetId}`)
}

/** Cover, gallery, and Markdown body CDN URL references. */
export async function getMediaUsageMap(assetIds?: string[]): Promise<MediaUsageMap> {
  const map: MediaUsageMap = {}
  if (assetIds && assetIds.length === 0) return map

  const coverWhere =
    assetIds && assetIds.length > 0
      ? inArray(contentItems.coverMediaAssetId, assetIds)
      : isNotNull(contentItems.coverMediaAssetId)

  const coverRows = await db
    .select({
      assetId: contentItems.coverMediaAssetId,
      contentId: contentItems.id,
      title: contentItems.title,
      slug: contentItems.slug,
    })
    .from(contentItems)
    .where(coverWhere)

  for (const row of coverRows) {
    if (!row.assetId) continue
    pushUsage(map, row.assetId, {
      contentId: row.contentId,
      title: row.title,
      slug: row.slug,
      role: "cover",
    })
  }

  const galleryBase = db
    .select({
      assetId: contentMedia.mediaAssetId,
      contentId: contentItems.id,
      title: contentItems.title,
      slug: contentItems.slug,
    })
    .from(contentMedia)
    .innerJoin(contentItems, eq(contentMedia.contentItemId, contentItems.id))

  const galleryRows =
    assetIds && assetIds.length > 0
      ? await galleryBase.where(inArray(contentMedia.mediaAssetId, assetIds))
      : await galleryBase

  for (const row of galleryRows) {
    pushUsage(map, row.assetId, {
      contentId: row.contentId,
      title: row.title,
      slug: row.slug,
      role: "gallery",
    })
  }

  const avatarWhere =
    assetIds && assetIds.length > 0
      ? inArray(people.avatarMediaAssetId, assetIds)
      : isNotNull(people.avatarMediaAssetId)

  const avatarRows = await db
    .select({
      assetId: people.avatarMediaAssetId,
      personId: people.id,
      name: people.name,
    })
    .from(people)
    .where(avatarWhere)

  for (const row of avatarRows) {
    if (!row.assetId) continue
    pushUsage(map, row.assetId, {
      contentId: row.personId,
      title: row.name,
      slug: "",
      role: "person_avatar",
    })
  }

  const personAssetBase = db
    .select({
      assetId: personAssets.mediaAssetId,
      personId: people.id,
      name: people.name,
    })
    .from(personAssets)
    .innerJoin(people, eq(personAssets.personId, people.id))

  const personAssetRows =
    assetIds && assetIds.length > 0
      ? await personAssetBase.where(inArray(personAssets.mediaAssetId, assetIds))
      : await personAssetBase

  for (const row of personAssetRows) {
    pushUsage(map, row.assetId, {
      contentId: row.personId,
      title: row.name,
      slug: "",
      role: "person_asset",
    })
  }

  // Markdown embeds: scan bodies for CDN URLs (fine at current content volume).
  const assetRows =
    assetIds && assetIds.length > 0
      ? await db
          .select({ id: mediaAssets.id, cdnUrl: mediaAssets.cdnUrl })
          .from(mediaAssets)
          .where(inArray(mediaAssets.id, assetIds))
      : await db.select({ id: mediaAssets.id, cdnUrl: mediaAssets.cdnUrl }).from(mediaAssets)

  if (assetRows.length === 0) return map

  const contentRows = await db
    .select({
      contentId: contentItems.id,
      title: contentItems.title,
      slug: contentItems.slug,
      body: contentItems.body,
    })
    .from(contentItems)
    .where(sql`${contentItems.body} <> ''`)

  for (const content of contentRows) {
    for (const asset of assetRows) {
      if (!bodyMentionsAsset(content.body, asset.id, asset.cdnUrl)) continue
      // Skip if already tracked as cover/gallery for this content (same post).
      const existing = map[asset.id]
      if (existing?.some((r) => r.contentId === content.contentId)) continue
      pushUsage(map, asset.id, {
        contentId: content.contentId,
        title: content.title,
        slug: content.slug,
        role: "embedded",
      })
    }
  }

  return map
}
