import { db } from "@anh-pw/db"
import { contentTags, tags } from "@anh-pw/db/schema"
import { and, desc, eq, ne, sql } from "drizzle-orm"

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

function slugFromName(name: string): string {
  return name
    .toLowerCase()
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9-]/g, "")
}

/** Create a tag */
export async function createTag(name: string): Promise<typeof tags.$inferSelect> {
  const slug = slugFromName(name)
  const rows = await db.insert(tags).values({ name, slug }).onConflictDoNothing().returning()
  const existing = rows[0] ?? (await db.select().from(tags).where(eq(tags.slug, slug)).limit(1))[0]
  if (!existing) throw new Error(`Failed to create or find tag: ${name}`)
  return existing
}

export type UpdateTagResult =
  | { ok: true; tag: typeof tags.$inferSelect }
  | { ok: false; reason: "not_found" | "invalid" | "conflict" }

/** Rename a tag (name + derived slug). */
export async function updateTag(id: string, name: string): Promise<UpdateTagResult> {
  const trimmed = name.trim()
  if (!trimmed) return { ok: false, reason: "invalid" }

  const slug = slugFromName(trimmed)
  if (!slug) return { ok: false, reason: "invalid" }

  const current = await db.select().from(tags).where(eq(tags.id, id)).limit(1)
  if (!current[0]) return { ok: false, reason: "not_found" }

  const conflict = await db
    .select({ id: tags.id })
    .from(tags)
    .where(and(ne(tags.id, id), eq(tags.slug, slug)))
    .limit(1)
  if (conflict[0]) return { ok: false, reason: "conflict" }

  const nameConflict = await db
    .select({ id: tags.id })
    .from(tags)
    .where(and(ne(tags.id, id), eq(tags.name, trimmed)))
    .limit(1)
  if (nameConflict[0]) return { ok: false, reason: "conflict" }

  const rows = await db
    .update(tags)
    .set({ name: trimmed, slug })
    .where(eq(tags.id, id))
    .returning()

  const tag = rows[0]
  if (!tag) return { ok: false, reason: "not_found" }
  return { ok: true, tag }
}

/** Delete a tag */
export async function deleteTag(id: string): Promise<void> {
  await db.delete(tags).where(eq(tags.id, id))
}
