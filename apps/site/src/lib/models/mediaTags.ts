import { db } from "@anh-pw/db"
import { mediaTagAssignments, mediaTags } from "@anh-pw/db/schema"
import { and, asc, eq, inArray } from "drizzle-orm"

export type MediaTag = {
  id: string
  name: string
  slug: string
}

export function slugifyMediaTag(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9-]/g, "")
}

export async function listMediaTags(): Promise<MediaTag[]> {
  const rows = await db
    .select({ id: mediaTags.id, name: mediaTags.name, slug: mediaTags.slug })
    .from(mediaTags)
    .orderBy(asc(mediaTags.name))
  return rows
}

export async function ensureMediaTag(name: string): Promise<MediaTag> {
  const trimmed = name.trim()
  if (!trimmed) throw new Error("Tag name is required")
  const slug = slugifyMediaTag(trimmed)
  if (!slug) throw new Error(`Invalid tag name: ${name}`)

  const existing = await db.select().from(mediaTags).where(eq(mediaTags.slug, slug)).limit(1)
  if (existing[0]) {
    return { id: existing[0].id, name: existing[0].name, slug: existing[0].slug }
  }

  const inserted = await db.insert(mediaTags).values({ name: trimmed, slug }).returning()
  const row = inserted[0]
  if (!row) throw new Error(`Failed to create tag: ${name}`)
  return { id: row.id, name: row.name, slug: row.slug }
}

/** Map of mediaAssetId → tag names (sorted). */
export async function getMediaTagNamesMap(assetIds: string[]): Promise<Record<string, string[]>> {
  const map: Record<string, string[]> = {}
  if (assetIds.length === 0) return map

  const rows = await db
    .select({
      mediaAssetId: mediaTagAssignments.mediaAssetId,
      name: mediaTags.name,
    })
    .from(mediaTagAssignments)
    .innerJoin(mediaTags, eq(mediaTagAssignments.tagId, mediaTags.id))
    .where(inArray(mediaTagAssignments.mediaAssetId, assetIds))
    .orderBy(asc(mediaTags.name))

  for (const row of rows) {
    const list = map[row.mediaAssetId] ?? []
    list.push(row.name)
    map[row.mediaAssetId] = list
  }
  return map
}

export async function syncMediaTags(mediaAssetId: string, tagNames: string[]): Promise<string[]> {
  const unique = [
    ...new Set(
      tagNames
        .map((n) => n.trim())
        .filter(Boolean),
    ),
  ]

  await db.delete(mediaTagAssignments).where(eq(mediaTagAssignments.mediaAssetId, mediaAssetId))

  if (unique.length === 0) return []

  const tags = await Promise.all(unique.map((name) => ensureMediaTag(name)))
  await db.insert(mediaTagAssignments).values(
    tags.map((tag) => ({
      mediaAssetId,
      tagId: tag.id,
    })),
  )

  return tags.map((t) => t.name).sort((a, b) => a.localeCompare(b))
}

export async function addMediaTag(mediaAssetId: string, tagName: string): Promise<string[]> {
  const tag = await ensureMediaTag(tagName)
  await db
    .insert(mediaTagAssignments)
    .values({ mediaAssetId, tagId: tag.id })
    .onConflictDoNothing()

  const map = await getMediaTagNamesMap([mediaAssetId])
  return map[mediaAssetId] ?? []
}

export async function removeMediaTag(mediaAssetId: string, tagName: string): Promise<string[]> {
  const slug = slugifyMediaTag(tagName)
  const tag = await db.select().from(mediaTags).where(eq(mediaTags.slug, slug)).limit(1)
  if (tag[0]) {
    await db
      .delete(mediaTagAssignments)
      .where(
        and(eq(mediaTagAssignments.mediaAssetId, mediaAssetId), eq(mediaTagAssignments.tagId, tag[0].id)),
      )
  }
  const map = await getMediaTagNamesMap([mediaAssetId])
  return map[mediaAssetId] ?? []
}
