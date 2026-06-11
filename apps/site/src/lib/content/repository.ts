import { getDatabase } from "@anh-pw/db"
import { contentItems, contentTags, tags } from "@anh-pw/db/schema"
import { and, asc, desc, eq, ilike, inArray, or, sql } from "drizzle-orm"

import { relayoutPublishedItems } from "./layout"
import { slugify, uniqueSlug } from "./slug"

export type ContentType = "post" | "quote" | "link"
export type ContentStatus = "draft" | "published"

export interface ContentItemWithTags {
  id: string
  type: ContentType
  slug: string
  title: string
  summary: string | null
  body: string
  externalUrl: string | null
  status: ContentStatus
  publishedAt: Date | null
  canvasOffsetX: number
  canvasOffsetY: number
  layoutX: number | null
  layoutY: number | null
  createdAt: Date
  updatedAt: Date
  tagNames: string[]
}

export interface ContentInput {
  type: ContentType
  title: string
  summary?: string | null
  body?: string
  externalUrl?: string | null
  slug?: string
  tagNames?: string[]
}

const { db } = getDatabase()

async function loadTagsForItems(itemIds: string[]): Promise<Map<string, string[]>> {
  if (itemIds.length === 0) {
    return new Map()
  }

  const rows = await db
    .select({
      contentItemId: contentTags.contentItemId,
      tagName: tags.name,
    })
    .from(contentTags)
    .innerJoin(tags, eq(contentTags.tagId, tags.id))
    .where(inArray(contentTags.contentItemId, itemIds))

  const map = new Map<string, string[]>()
  for (const row of rows) {
    const existing = map.get(row.contentItemId) ?? []
    existing.push(row.tagName)
    map.set(row.contentItemId, existing)
  }
  return map
}

function toContentItem(
  item: typeof contentItems.$inferSelect,
  tagNames: string[],
): ContentItemWithTags {
  return { ...item, tagNames }
}

export async function listAllContent(filters?: {
  type?: ContentType
  status?: ContentStatus
}): Promise<ContentItemWithTags[]> {
  const conditions = []
  if (filters?.type) {
    conditions.push(eq(contentItems.type, filters.type))
  }
  if (filters?.status) {
    conditions.push(eq(contentItems.status, filters.status))
  }

  const items = await db
    .select()
    .from(contentItems)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(contentItems.updatedAt))

  const tagMap = await loadTagsForItems(items.map((item) => item.id))
  return items.map((item) => toContentItem(item, tagMap.get(item.id) ?? []))
}

export async function listPublishedContent(type?: ContentType): Promise<ContentItemWithTags[]> {
  const conditions = [eq(contentItems.status, "published")]
  if (type) {
    conditions.push(eq(contentItems.type, type))
  }

  const items = await db
    .select()
    .from(contentItems)
    .where(and(...conditions))
    .orderBy(desc(contentItems.publishedAt), desc(contentItems.createdAt))

  const tagMap = await loadTagsForItems(items.map((item) => item.id))
  return items.map((item) => toContentItem(item, tagMap.get(item.id) ?? []))
}

export async function listRandomPublished(limit = 12): Promise<ContentItemWithTags[]> {
  const items = await db
    .select()
    .from(contentItems)
    .where(eq(contentItems.status, "published"))
    .orderBy(sql`random()`)
    .limit(limit)

  const tagMap = await loadTagsForItems(items.map((item) => item.id))
  return items.map((item) => toContentItem(item, tagMap.get(item.id) ?? []))
}

export async function findPublishedBySlug(
  type: ContentType,
  slug: string,
): Promise<ContentItemWithTags | null> {
  const item = await db.query.contentItems.findFirst({
    where: and(
      eq(contentItems.type, type),
      eq(contentItems.slug, slug),
      eq(contentItems.status, "published"),
    ),
  })
  if (!item) {
    return null
  }
  const tagMap = await loadTagsForItems([item.id])
  return toContentItem(item, tagMap.get(item.id) ?? [])
}

export async function findById(id: string): Promise<ContentItemWithTags | null> {
  const item = await db.query.contentItems.findFirst({
    where: eq(contentItems.id, id),
  })
  if (!item) {
    return null
  }
  const tagMap = await loadTagsForItems([item.id])
  return toContentItem(item, tagMap.get(item.id) ?? [])
}

export async function findBySlugAnyStatus(
  type: ContentType,
  slug: string,
): Promise<ContentItemWithTags | null> {
  const item = await db.query.contentItems.findFirst({
    where: and(eq(contentItems.type, type), eq(contentItems.slug, slug)),
  })
  if (!item) {
    return null
  }
  const tagMap = await loadTagsForItems([item.id])
  return toContentItem(item, tagMap.get(item.id) ?? [])
}

async function syncTags(contentItemId: string, tagNames: string[]) {
  await db.delete(contentTags).where(eq(contentTags.contentItemId, contentItemId))

  for (const rawName of tagNames) {
    const name = rawName.trim()
    if (!name) {
      continue
    }

    const tagSlug = slugify(name)
    const existing = await db.query.tags.findFirst({ where: eq(tags.slug, tagSlug) })
    const tagId =
      existing?.id ??
      (await db.insert(tags).values({ name, slug: tagSlug }).returning({ id: tags.id }))[0]?.id

    if (tagId) {
      await db.insert(contentTags).values({ contentItemId, tagId }).onConflictDoNothing()
    }
  }
}

export async function createContent(input: ContentInput): Promise<ContentItemWithTags> {
  const allSlugs = new Set(
    (await db.select({ slug: contentItems.slug }).from(contentItems)).map((row) => row.slug),
  )
  const slug = input.slug ? uniqueSlug(input.slug, allSlugs) : uniqueSlug(input.title, allSlugs)

  const now = new Date()
  const [item] = await db
    .insert(contentItems)
    .values({
      type: input.type,
      slug,
      title: input.title.trim(),
      summary: input.summary?.trim() || null,
      body: input.body ?? "",
      externalUrl: input.externalUrl?.trim() || null,
      status: "draft",
      createdAt: now,
      updatedAt: now,
    })
    .returning()

  if (!item) {
    throw new Error("Failed to create content item.")
  }

  if (input.tagNames?.length) {
    await syncTags(item.id, input.tagNames)
  }

  const tagMap = await loadTagsForItems([item.id])
  return toContentItem(item, tagMap.get(item.id) ?? [])
}

export async function updateContent(
  id: string,
  input: Partial<ContentInput> & {
    canvasOffsetX?: number
    canvasOffsetY?: number
  },
): Promise<ContentItemWithTags | null> {
  const existing = await findById(id)
  if (!existing) {
    return null
  }

  const updates: Partial<typeof contentItems.$inferInsert> = {
    updatedAt: new Date(),
  }

  if (input.title !== undefined) updates.title = input.title.trim()
  if (input.summary !== undefined) updates.summary = input.summary?.trim() || null
  if (input.body !== undefined) updates.body = input.body
  if (input.externalUrl !== undefined) updates.externalUrl = input.externalUrl?.trim() || null
  if (input.canvasOffsetX !== undefined) updates.canvasOffsetX = input.canvasOffsetX
  if (input.canvasOffsetY !== undefined) updates.canvasOffsetY = input.canvasOffsetY

  if (input.slug !== undefined && input.slug !== existing.slug) {
    const allSlugs = new Set(
      (await db.select({ slug: contentItems.slug }).from(contentItems))
        .map((row) => row.slug)
        .filter((s) => s !== existing.slug),
    )
    updates.slug = uniqueSlug(input.slug, allSlugs)
  }

  await db.update(contentItems).set(updates).where(eq(contentItems.id, id))

  if (input.tagNames !== undefined) {
    await syncTags(id, input.tagNames)
  }

  return findById(id)
}

export async function togglePublish(id: string): Promise<ContentItemWithTags | null> {
  const existing = await findById(id)
  if (!existing) {
    return null
  }

  const now = new Date()
  const nextStatus = existing.status === "published" ? "draft" : "published"

  await db
    .update(contentItems)
    .set({
      status: nextStatus,
      publishedAt: nextStatus === "published" ? now : null,
      updatedAt: now,
    })
    .where(eq(contentItems.id, id))

  if (nextStatus === "published") {
    await relayoutPublishedItems()
  }

  return findById(id)
}

export async function deleteContent(id: string): Promise<boolean> {
  const result = await db
    .delete(contentItems)
    .where(eq(contentItems.id, id))
    .returning({ id: contentItems.id })
  return result.length > 0
}

export async function searchPublished(query: string, limit = 20): Promise<ContentItemWithTags[]> {
  const pattern = `%${query.trim()}%`
  if (!query.trim()) {
    return []
  }

  const items = await db
    .select()
    .from(contentItems)
    .where(
      and(
        eq(contentItems.status, "published"),
        or(
          ilike(contentItems.title, pattern),
          ilike(contentItems.summary, pattern),
          ilike(contentItems.body, pattern),
        ),
      ),
    )
    .orderBy(desc(contentItems.publishedAt))
    .limit(limit)

  const tagMap = await loadTagsForItems(items.map((item) => item.id))
  const filtered = items.filter((item) => {
    const itemTags = tagMap.get(item.id) ?? []
    return (
      item.title.toLowerCase().includes(query.toLowerCase()) ||
      (item.summary?.toLowerCase().includes(query.toLowerCase()) ?? false) ||
      item.body.toLowerCase().includes(query.toLowerCase()) ||
      itemTags.some((tag) => tag.toLowerCase().includes(query.toLowerCase()))
    )
  })

  return filtered.map((item) => toContentItem(item, tagMap.get(item.id) ?? []))
}

export async function listAllTags() {
  return db.select().from(tags).orderBy(asc(tags.name))
}

export async function createTag(name: string) {
  const tagSlug = slugify(name)
  const [tag] = await db.insert(tags).values({ name: name.trim(), slug: tagSlug }).returning()
  return tag
}

export async function deleteTag(id: string) {
  await db.delete(tags).where(eq(tags.id, id))
}
