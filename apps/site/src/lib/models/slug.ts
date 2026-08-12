import { db } from "@anh-pw/db"
import { contentItems, reservedPaths, slugAliases } from "@anh-pw/db/schema"
import { and, asc, eq, ne } from "drizzle-orm"
import { isValidSlugFormat, normalizeSlug } from "../slug"

export type SlugConflictReason = "invalid" | "reserved" | "duplicate"

export interface SlugConflict {
  reason: SlugConflictReason
  slug: string
  conflictId?: string
  conflictTitle?: string
  conflictSlug?: string
}

export interface SlugAlias {
  id: string
  slug: string
  contentItemId: string
  createdAt: Date
}

/** Check whether a slug is available for use (canonical or alias). */
export async function checkSlugAvailability(
  rawSlug: string,
  excludeContentId?: string,
): Promise<{ ok: true; slug: string } | { ok: false; conflict: SlugConflict }> {
  const slug = normalizeSlug(rawSlug)

  if (!isValidSlugFormat(slug)) {
    return { ok: false, conflict: { reason: "invalid", slug } }
  }

  const reserved = await db
    .select()
    .from(reservedPaths)
    .where(eq(reservedPaths.path, slug))
    .limit(1)
  if (reserved[0]) {
    return { ok: false, conflict: { reason: "reserved", slug } }
  }

  const contentConditions = excludeContentId
    ? and(eq(contentItems.slug, slug), ne(contentItems.id, excludeContentId))
    : eq(contentItems.slug, slug)

  const contentMatch = await db
    .select({ id: contentItems.id, title: contentItems.title, slug: contentItems.slug })
    .from(contentItems)
    .where(contentConditions)
    .limit(1)

  if (contentMatch[0]) {
    return {
      ok: false,
      conflict: {
        reason: "duplicate",
        slug,
        conflictId: contentMatch[0].id,
        conflictTitle: contentMatch[0].title,
        conflictSlug: contentMatch[0].slug,
      },
    }
  }

  const aliasConditions = excludeContentId
    ? and(eq(slugAliases.slug, slug), ne(slugAliases.contentItemId, excludeContentId))
    : eq(slugAliases.slug, slug)

  const aliasMatch = await db
    .select({
      contentItemId: slugAliases.contentItemId,
      aliasSlug: slugAliases.slug,
    })
    .from(slugAliases)
    .where(aliasConditions)
    .limit(1)

  if (aliasMatch[0]) {
    const owner = await db
      .select({ id: contentItems.id, title: contentItems.title, slug: contentItems.slug })
      .from(contentItems)
      .where(eq(contentItems.id, aliasMatch[0].contentItemId))
      .limit(1)

    if (owner[0]) {
      return {
        ok: false,
        conflict: {
          reason: "duplicate",
          slug,
          conflictId: owner[0].id,
          conflictTitle: owner[0].title,
          conflictSlug: owner[0].slug,
        },
      }
    }
  }

  return { ok: true, slug }
}

/** Resolve a slug to a content item id — canonical slug or alias. */
export async function resolveSlug(slug: string): Promise<{
  contentItemId: string
  isAlias: boolean
  canonicalSlug: string
} | null> {
  const canonical = await db
    .select({ id: contentItems.id, slug: contentItems.slug })
    .from(contentItems)
    .where(eq(contentItems.slug, slug))
    .limit(1)

  if (canonical[0]) {
    return {
      contentItemId: canonical[0].id,
      isAlias: false,
      canonicalSlug: canonical[0].slug,
    }
  }

  const alias = await db
    .select({ contentItemId: slugAliases.contentItemId, slug: slugAliases.slug })
    .from(slugAliases)
    .where(eq(slugAliases.slug, slug))
    .limit(1)

  if (!alias[0]) return null

  const owner = await db
    .select({ slug: contentItems.slug })
    .from(contentItems)
    .where(eq(contentItems.id, alias[0].contentItemId))
    .limit(1)

  if (!owner[0]) return null

  return {
    contentItemId: alias[0].contentItemId,
    isAlias: true,
    canonicalSlug: owner[0].slug,
  }
}

export async function getAliasesForContent(contentItemId: string): Promise<SlugAlias[]> {
  return db
    .select()
    .from(slugAliases)
    .where(eq(slugAliases.contentItemId, contentItemId))
    .orderBy(asc(slugAliases.createdAt))
}

export async function createSlugAlias(slug: string, contentItemId: string): Promise<void> {
  const normalized = normalizeSlug(slug)
  await db.insert(slugAliases).values({ slug: normalized, contentItemId }).onConflictDoNothing()
}

export async function deleteSlugAlias(id: string): Promise<void> {
  await db.delete(slugAliases).where(eq(slugAliases.id, id))
}

// ─── Reserved paths ──────────────────────────────────────────────────────────

export interface ReservedPath {
  id: string
  path: string
  note: string | null
  createdAt: Date
}

export async function listReservedPaths(): Promise<ReservedPath[]> {
  return db.select().from(reservedPaths).orderBy(asc(reservedPaths.path))
}

export async function createReservedPath(
  path: string,
  note?: string,
): Promise<ReservedPath | null> {
  const normalized = normalizeSlug(path)
  if (!isValidSlugFormat(normalized)) return null

  const rows = await db
    .insert(reservedPaths)
    .values({ path: normalized, note: note ?? null })
    .onConflictDoNothing()
    .returning()

  return rows[0] ?? null
}

export type UpdateReservedPathResult =
  | { ok: true; path: ReservedPath }
  | { ok: false; reason: "not_found" | "invalid" | "conflict" }

export async function updateReservedPath(
  id: string,
  path: string,
  note?: string | null,
): Promise<UpdateReservedPathResult> {
  const normalized = normalizeSlug(path)
  if (!isValidSlugFormat(normalized)) return { ok: false, reason: "invalid" }

  const current = await db.select().from(reservedPaths).where(eq(reservedPaths.id, id)).limit(1)
  if (!current[0]) return { ok: false, reason: "not_found" }

  const conflict = await db
    .select({ id: reservedPaths.id })
    .from(reservedPaths)
    .where(and(ne(reservedPaths.id, id), eq(reservedPaths.path, normalized)))
    .limit(1)
  if (conflict[0]) return { ok: false, reason: "conflict" }

  const noteValue = note === undefined ? current[0].note : note?.trim() || null

  const rows = await db
    .update(reservedPaths)
    .set({ path: normalized, note: noteValue })
    .where(eq(reservedPaths.id, id))
    .returning()

  const updated = rows[0]
  if (!updated) return { ok: false, reason: "not_found" }
  return { ok: true, path: updated }
}

export async function deleteReservedPath(id: string): Promise<void> {
  await db.delete(reservedPaths).where(eq(reservedPaths.id, id))
}
