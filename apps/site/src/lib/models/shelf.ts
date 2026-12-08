import { db } from "@anh-pw/db"
import { shelfItems } from "@anh-pw/db/schema"
import { and, desc, eq } from "drizzle-orm"
import type { KnowledgeEntityType } from "../knowledge/refs"
import { sanitizeHttpUrl, sanitizeLinkImageUrl } from "../notes/linkDetails"

export const SHELF_KINDS = ["book", "paper", "video", "podcast", "course"] as const
export type ShelfKind = (typeof SHELF_KINDS)[number]

export const SHELF_STATUSES = ["consuming", "finished", "queued", "dropped"] as const
export type ShelfStatus = (typeof SHELF_STATUSES)[number]

export interface ShelfLinkedRef {
  type: KnowledgeEntityType
  id: string
}

export type ShelfItem = typeof shelfItems.$inferSelect

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function isValidUuid(value: string | null | undefined): value is string {
  return typeof value === "string" && UUID_RE.test(value)
}

export const SHELF_KIND_META: Record<ShelfKind, { icon: string; label: string }> = {
  book: { icon: "📚", label: "Book" },
  paper: { icon: "📄", label: "Paper" },
  video: { icon: "🎥", label: "Video" },
  podcast: { icon: "🎧", label: "Podcast" },
  course: { icon: "🎓", label: "Course" },
}

export const SHELF_STATUS_META: Record<ShelfStatus, { label: string }> = {
  consuming: { label: "In Progress" },
  finished: { label: "Finished" },
  queued: { label: "Up Next" },
  dropped: { label: "Shelved" },
}

export function isShelfKind(value: unknown): value is ShelfKind {
  return typeof value === "string" && (SHELF_KINDS as readonly string[]).includes(value)
}

export function isShelfStatus(value: unknown): value is ShelfStatus {
  return typeof value === "string" && (SHELF_STATUSES as readonly string[]).includes(value)
}

export function sanitizeLinkedRefs(raw: unknown): ShelfLinkedRef[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<string>()
  const out: ShelfLinkedRef[] = []
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue
    const type = (entry as { type?: unknown }).type
    const id = (entry as { id?: unknown }).id
    if ((type !== "content" && type !== "memo") || typeof id !== "string" || !UUID_RE.test(id)) {
      continue
    }
    const cleanId = id.toLowerCase()
    const key = `${type}:${cleanId}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push({ type, id: cleanId })
  }
  return out
}

export async function listShelfItems(options?: {
  kind?: ShelfKind
  status?: ShelfStatus
  limit?: number
}): Promise<ShelfItem[]> {
  const conditions = []
  if (options?.kind) conditions.push(eq(shelfItems.kind, options.kind))
  if (options?.status) conditions.push(eq(shelfItems.status, options.status))

  const baseQuery = db
    .select()
    .from(shelfItems)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(shelfItems.updatedAt), desc(shelfItems.createdAt))

  if (options?.limit) {
    return baseQuery.limit(options.limit)
  }
  return baseQuery
}

export async function getShelfItemById(id: string): Promise<ShelfItem | null> {
  if (!isValidUuid(id)) return null
  const rows = await db.select().from(shelfItems).where(eq(shelfItems.id, id)).limit(1)
  return rows[0] ?? null
}

export async function createShelfItem(input: {
  kind: ShelfKind
  status: ShelfStatus
  title: string
  creator?: string | null
  url?: string | null
  coverUrl?: string | null
  rating?: number | null
  takeaway?: string
  linkedRefs?: ShelfLinkedRef[]
  startedAt?: Date | null
  finishedAt?: Date | null
}): Promise<ShelfItem> {
  const rating =
    typeof input.rating === "number" && Number.isFinite(input.rating)
      ? Math.min(5, Math.max(1, Math.round(input.rating)))
      : null

  const [row] = await db
    .insert(shelfItems)
    .values({
      kind: input.kind,
      status: input.status,
      title: input.title.trim(),
      creator: input.creator?.trim() || null,
      url: sanitizeHttpUrl(input.url),
      coverUrl: sanitizeLinkImageUrl(input.coverUrl),
      rating,
      takeaway: input.takeaway?.trim() ?? "",
      linkedRefs: sanitizeLinkedRefs(input.linkedRefs ?? []),
      startedAt: input.startedAt ?? (input.status === "consuming" ? new Date() : null),
      finishedAt: input.finishedAt ?? (input.status === "finished" ? new Date() : null),
    })
    .returning()

  if (!row) throw new Error("Failed to create shelf item")
  return row
}

export async function updateShelfItem(
  id: string,
  input: Partial<{
    kind: ShelfKind
    status: ShelfStatus
    title: string
    creator: string | null
    url: string | null
    coverUrl: string | null
    rating: number | null
    takeaway: string
    linkedRefs: ShelfLinkedRef[]
    startedAt: Date | null
    finishedAt: Date | null
  }>,
): Promise<ShelfItem | null> {
  const existing = await getShelfItemById(id)
  if (!existing) return null

  const nextStatus = input.status ?? existing.status
  let startedAt = input.startedAt !== undefined ? input.startedAt : existing.startedAt
  if (input.status === "consuming" && !startedAt) {
    startedAt = new Date()
  }
  let finishedAt = input.finishedAt !== undefined ? input.finishedAt : existing.finishedAt
  if (input.status === "finished" && !finishedAt) {
    finishedAt = new Date()
  }

  const nextRating =
    input.rating === undefined
      ? existing.rating
      : input.rating === null || !Number.isFinite(input.rating)
        ? null
        : Math.min(5, Math.max(1, Math.round(input.rating)))

  const [row] = await db
    .update(shelfItems)
    .set({
      kind: input.kind ?? existing.kind,
      status: nextStatus,
      title: input.title !== undefined ? input.title.trim() : existing.title,
      creator: input.creator !== undefined ? input.creator?.trim() || null : existing.creator,
      url: input.url !== undefined ? sanitizeHttpUrl(input.url) : existing.url,
      coverUrl:
        input.coverUrl !== undefined ? sanitizeLinkImageUrl(input.coverUrl) : existing.coverUrl,
      rating: nextRating,
      takeaway: input.takeaway !== undefined ? input.takeaway.trim() : existing.takeaway,
      linkedRefs:
        input.linkedRefs !== undefined ? sanitizeLinkedRefs(input.linkedRefs) : existing.linkedRefs,
      startedAt,
      finishedAt,
      updatedAt: new Date(),
    })
    .where(eq(shelfItems.id, id))
    .returning()

  return row ?? null
}

export async function deleteShelfItem(id: string): Promise<boolean> {
  if (!isValidUuid(id)) return false
  const rows = await db
    .delete(shelfItems)
    .where(eq(shelfItems.id, id))
    .returning({ id: shelfItems.id })
  return rows.length > 0
}
