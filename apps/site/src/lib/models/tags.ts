import { db } from "@anh-pw/db"
import { contentTags, tags } from "@anh-pw/db/schema"
import { desc, eq, sql } from "drizzle-orm"

export interface TagWithCount {
  id: string
  name: string
  slug: string
  count: number
}

/** Get all tags with usage counts */
export async function getTagsWithCounts(): Promise<TagWithCount[]> {
  const rows = await db
    .select({
      id: tags.id,
      name: tags.name,
      slug: tags.slug,
      count: sql<number>`COUNT(${contentTags.contentItemId})::int`,
    })
    .from(tags)
    .leftJoin(contentTags, eq(tags.id, contentTags.tagId))
    .groupBy(tags.id, tags.name, tags.slug)
    .orderBy(desc(sql`COUNT(${contentTags.contentItemId})`))

  return rows.map((r) => ({ ...r, count: Number(r.count) }))
}

/** List all tags */
export async function listTags(): Promise<(typeof tags.$inferSelect)[]> {
  return db.select().from(tags).orderBy(tags.name)
}

/** Create a tag */
export async function createTag(name: string): Promise<typeof tags.$inferSelect> {
  const slug = name
    .toLowerCase()
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9-]/g, "")
  const rows = await db.insert(tags).values({ name, slug }).onConflictDoNothing().returning()
  const existing = rows[0] ?? (await db.select().from(tags).where(eq(tags.slug, slug)).limit(1))[0]
  if (!existing) throw new Error(`Failed to create or find tag: ${name}`)
  return existing
}

/** Delete a tag */
export async function deleteTag(id: string): Promise<void> {
  await db.delete(tags).where(eq(tags.id, id))
}
