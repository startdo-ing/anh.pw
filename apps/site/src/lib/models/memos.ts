import { db } from "@anh-pw/db"
import { memos } from "@anh-pw/db/schema"
import { and, asc, count, desc, eq, gte, ilike, lt, sql } from "drizzle-orm"
import { getSaigonDayBounds, getSaigonMonthBounds, hasTaskChecklist } from "../notes/listing"
import { getSetting, setSetting } from "./siteSettings"

export interface MemoMetadata {
  tags?: string[]
  links?: Array<{
    url: string
    title?: string
    description?: string
    image?: string
    icon?: string
  }>
  attachments?: unknown[]
  originalName?: string
  [key: string]: unknown
}

export type MemoItem = typeof memos.$inferSelect

export interface ListMemosOptions {
  tag?: string
  space?: string
  search?: string
  date?: string // YYYY-MM-DD
  month?: string // YYYY-MM
  onlyPinned?: boolean
  onlyTasks?: boolean
  includeArchived?: boolean
  limit?: number
  offset?: number
}

const TASK_CHECKLIST_SQL_REGEX = "(^|\\n)[ \\t]*[-*+][ \\t]+\\[[ xX]\\][ \\t\\r\\n]"

export function buildMemosWhereClause(options: ListMemosOptions) {
  const {
    tag,
    space,
    search,
    date,
    month,
    onlyPinned,
    onlyTasks,
    includeArchived = false,
  } = options
  const conditions = []

  if (!includeArchived) {
    conditions.push(eq(memos.isArchived, false))
  }

  if (onlyPinned) {
    conditions.push(eq(memos.isPinned, true))
  }

  if (onlyTasks) {
    conditions.push(sql`${memos.content} ~ ${TASK_CHECKLIST_SQL_REGEX}`)
  }

  if (space) {
    conditions.push(eq(memos.space, space))
  }

  if (search?.trim()) {
    conditions.push(ilike(memos.content, `%${search.trim()}%`))
  }

  if (tag) {
    const cleanTag = tag.replace(/^#/, "").trim()
    conditions.push(sql`${memos.metadata}->'tags' ? ${cleanTag}`)
  }

  if (date) {
    const bounds = getSaigonDayBounds(date)
    if (bounds) {
      conditions.push(gte(memos.createdAt, bounds.start), lt(memos.createdAt, bounds.end))
    }
  } else if (month) {
    const bounds = getSaigonMonthBounds(month)
    if (bounds) {
      conditions.push(gte(memos.createdAt, bounds.start), lt(memos.createdAt, bounds.end))
    }
  }

  return conditions.length > 0 ? and(...conditions) : undefined
}

export function extractTags(content: string, existingTags: string[] = []): string[] {
  const tagsSet = new Set<string>()
  for (const t of existingTags) {
    if (t) tagsSet.add(t.replace(/^#/, "").trim())
  }
  const matches = content.matchAll(/(?:^|\s)#([\p{L}\p{N}_-]+)/gu)
  for (const match of matches) {
    if (match[1]) {
      tagsSet.add(match[1].trim())
    }
  }
  return Array.from(tagsSet).filter(Boolean)
}

export async function listMemos(options: ListMemosOptions = {}): Promise<MemoItem[]> {
  const { limit = 50, offset = 0 } = options
  const whereClause = buildMemosWhereClause(options)

  return db
    .select()
    .from(memos)
    .where(whereClause)
    .orderBy(desc(memos.isPinned), desc(memos.createdAt), asc(memos.id))
    .limit(limit)
    .offset(offset)
}

export async function countMemos(options: ListMemosOptions = {}): Promise<number> {
  const whereClause = buildMemosWhereClause(options)
  const rows = await db.select({ value: count() }).from(memos).where(whereClause)
  return Number(rows[0]?.value ?? 0)
}

export interface PublicMemoSummary {
  id: string
  content: string
  isPinned: boolean
  space: string | null
  metadata: MemoMetadata | null
  createdAt: Date
  updatedAt: Date
}

/** Public memos only — strictly visibility = 'public' and not archived. Never leaks passwordHash or private notes. */
export async function listPublicMemos(options?: {
  limit?: number
  offset?: number
}): Promise<{ notes: PublicMemoSummary[]; total: number }> {
  const limit = Math.min(Math.max(options?.limit ?? 30, 1), 100)
  const offset = Math.max(options?.offset ?? 0, 0)

  const whereClause = and(eq(memos.visibility, "public"), eq(memos.isArchived, false))

  const [rows, countRows] = await Promise.all([
    db
      .select({
        id: memos.id,
        content: memos.content,
        isPinned: memos.isPinned,
        space: memos.space,
        metadata: memos.metadata,
        createdAt: memos.createdAt,
        updatedAt: memos.updatedAt,
      })
      .from(memos)
      .where(whereClause)
      .orderBy(desc(memos.isPinned), desc(memos.createdAt))
      .limit(limit)
      .offset(offset),
    db.select({ count: sql<number>`COUNT(*)::int` }).from(memos).where(whereClause),
  ])

  return {
    notes: rows as PublicMemoSummary[],
    total: Number(countRows[0]?.count ?? 0),
  }
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function getMemoById(id: string): Promise<MemoItem | null> {
  if (!id || !UUID_REGEX.test(id)) return null
  try {
    const rows = await db.select().from(memos).where(eq(memos.id, id)).limit(1)
    return rows[0] ?? null
  } catch {
    return null
  }
}

export async function createMemo(input: {
  content: string
  visibility?: "private" | "protected" | "public"
  password?: string | null
  isPinned?: boolean
  space?: string | null
  metadata?: MemoMetadata
}): Promise<MemoItem> {
  const tags = extractTags(input.content, input.metadata?.tags || [])
  const metadata: MemoMetadata = {
    ...input.metadata,
    tags,
  }

  let passwordHash: string | null = null
  if (input.visibility === "protected" && input.password?.trim()) {
    const { hashPostPassword } = await import("../auth/postPassword")
    passwordHash = await hashPostPassword(input.password.trim())
  }

  const [row] = await db
    .insert(memos)
    .values({
      content: input.content,
      visibility: input.visibility ?? "private",
      passwordHash,
      isPinned: input.isPinned ?? false,
      space: input.space ?? null,
      metadata,
    })
    .returning()

  return row
}

export async function updateMemo(
  id: string,
  input: {
    content?: string
    visibility?: "private" | "protected" | "public"
    password?: string | null
    isPinned?: boolean
    isArchived?: boolean
    space?: string | null
    metadata?: MemoMetadata
  },
): Promise<MemoItem | null> {
  const existing = await getMemoById(id)
  if (!existing) return null

  const newContent = input.content !== undefined ? input.content : existing.content
  const existingMeta = (existing.metadata || {}) as MemoMetadata
  const incomingMeta = input.metadata || existingMeta
  const tags = extractTags(newContent, incomingMeta.tags || [])

  const updatedMeta: MemoMetadata = {
    ...existingMeta,
    ...incomingMeta,
    tags,
  }

  const newVisibility = input.visibility !== undefined ? input.visibility : existing.visibility
  let passwordHash = existing.passwordHash
  if (newVisibility === "protected") {
    if (input.password !== undefined) {
      if (input.password?.trim()) {
        const { hashPostPassword } = await import("../auth/postPassword")
        passwordHash = await hashPostPassword(input.password.trim())
      } else {
        passwordHash = null
      }
    }
  } else {
    passwordHash = null
  }

  const [row] = await db
    .update(memos)
    .set({
      content: newContent,
      visibility: newVisibility,
      passwordHash,
      isPinned: input.isPinned !== undefined ? input.isPinned : existing.isPinned,
      isArchived: input.isArchived !== undefined ? input.isArchived : existing.isArchived,
      space: input.space !== undefined ? input.space : existing.space,
      metadata: updatedMeta,
      updatedAt: new Date(),
    })
    .where(eq(memos.id, id))
    .returning()

  return row ?? null
}

export async function deleteMemo(id: string): Promise<boolean> {
  const result = await db.delete(memos).where(eq(memos.id, id)).returning({ id: memos.id })
  return result.length > 0
}

/** Toggles an inline checklist item directly within memo content without full edit mode */
export async function toggleMemoTask(
  id: string,
  taskIndex: number,
  completed: boolean,
): Promise<MemoItem | null> {
  const memo = await getMemoById(id)
  if (!memo) return null

  const lines = memo.content.split("\n")
  let currentTaskIdx = 0
  let modified = false

  const newLines = lines.map((line) => {
    const taskMatch = line.match(/^(\s*[-*]\s+)\[([ xX])\](\s+.*)$/)
    if (taskMatch) {
      if (currentTaskIdx === taskIndex) {
        modified = true
        const newBox = completed ? "[x]" : "[ ]"
        line = `${taskMatch[1]}${newBox}${taskMatch[3]}`
      }
      currentTaskIdx++
    }
    return line
  })

  if (!modified) return memo

  return updateMemo(id, { content: newLines.join("\n") })
}

export interface MemosStats {
  total: number
  pinnedCount: number
  tasksCount: number
  tags: Array<{ name: string; count: number }>
  spaces: Array<{ name: string; count: number }>
  heatmap: Record<string, number> // YYYY-MM-DD -> count
}

export async function getMemosStats(): Promise<MemosStats> {
  const allMemos = await db
    .select({
      id: memos.id,
      content: memos.content,
      isPinned: memos.isPinned,
      isArchived: memos.isArchived,
      space: memos.space,
      metadata: memos.metadata,
      createdAt: memos.createdAt,
    })
    .from(memos)
    .where(eq(memos.isArchived, false))

  const tagsCount = new Map<string, number>()
  const spacesCount = new Map<string, number>()
  const heatmap: Record<string, number> = {}
  let pinnedCount = 0
  let tasksCount = 0

  for (const m of allMemos) {
    if (m.isPinned) pinnedCount++
    if (hasTaskChecklist(m.content)) tasksCount++

    if (m.space) {
      spacesCount.set(m.space, (spacesCount.get(m.space) || 0) + 1)
    }

    const meta = (m.metadata || {}) as MemoMetadata
    const itemTags = meta.tags || []
    for (const t of itemTags) {
      tagsCount.set(t, (tagsCount.get(t) || 0) + 1)
    }

    // Format YYYY-MM-DD in Vietnam timezone (+7)
    const d = new Date(m.createdAt)
    const yyyy = d.getFullYear()
    const mm = String(d.getMonth() + 1).padStart(2, "0")
    const dd = String(d.getDate()).padStart(2, "0")
    const dateStr = `${yyyy}-${mm}-${dd}`
    heatmap[dateStr] = (heatmap[dateStr] || 0) + 1
  }

  // Include registered custom spaces even if count is 0
  const registered = await getRegisteredSpaces()
  for (const s of registered) {
    if (!spacesCount.has(s)) {
      spacesCount.set(s, 0)
    }
  }

  const sortedTags = Array.from(tagsCount.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count)

  const sortedSpaces = Array.from(spacesCount.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))

  return {
    total: allMemos.length,
    pinnedCount,
    tasksCount,
    tags: sortedTags,
    spaces: sortedSpaces,
    heatmap,
  }
}

// ─── Spaces Management Functions ──────────────────────────────────────────────

export const MEMO_SPACES_SETTING_KEY = "memo_spaces"

export async function getRegisteredSpaces(): Promise<string[]> {
  try {
    const raw = await getSetting(MEMO_SPACES_SETTING_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.filter((s): s is string => typeof s === "string") : []
  } catch {
    return []
  }
}

export async function saveRegisteredSpaces(spacesList: string[]): Promise<void> {
  const unique = Array.from(new Set(spacesList.map((s) => s.trim()).filter(Boolean)))
  await setSetting(MEMO_SPACES_SETTING_KEY, JSON.stringify(unique))
}

export async function createSpace(name: string): Promise<string> {
  const trimmed = name.trim()
  if (!trimmed) throw new Error("Space name cannot be empty.")
  const current = await getRegisteredSpaces()
  if (!current.includes(trimmed)) {
    await saveRegisteredSpaces([...current, trimmed])
  }
  return trimmed
}

export async function renameSpace(oldName: string, newName: string): Promise<void> {
  const trimmedOld = oldName.trim()
  const trimmedNew = newName.trim()
  if (!trimmedOld || !trimmedNew) throw new Error("Space names cannot be empty.")
  if (trimmedOld === trimmedNew) return

  // 1. Update in memos
  await db
    .update(memos)
    .set({ space: trimmedNew, updatedAt: new Date() })
    .where(eq(memos.space, trimmedOld))

  // 2. Update in registered spaces list
  const current = await getRegisteredSpaces()
  const updated = current.map((s) => (s === trimmedOld ? trimmedNew : s))
  if (!updated.includes(trimmedNew)) {
    updated.push(trimmedNew)
  }
  await saveRegisteredSpaces(updated)
}

export async function mergeSpaces(sourceName: string, targetName: string): Promise<void> {
  const trimmedSource = sourceName.trim()
  const trimmedTarget = targetName.trim()
  if (!trimmedSource || !trimmedTarget) throw new Error("Space names cannot be empty.")
  if (trimmedSource === trimmedTarget) return

  // 1. Move all memos from source to target
  await db
    .update(memos)
    .set({ space: trimmedTarget, updatedAt: new Date() })
    .where(eq(memos.space, trimmedSource))

  // 2. Remove source space from registered list
  const current = await getRegisteredSpaces()
  const updated = current.filter((s) => s !== trimmedSource)
  if (!updated.includes(trimmedTarget)) {
    updated.push(trimmedTarget)
  }
  await saveRegisteredSpaces(updated)
}

export async function deleteSpace(spaceName: string, deleteNotes = false): Promise<void> {
  const trimmed = spaceName.trim()
  if (!trimmed) throw new Error("Space name cannot be empty.")

  if (deleteNotes) {
    // Delete all notes in this space
    await db.delete(memos).where(eq(memos.space, trimmed))
  } else {
    // Unassign space from memos (keep notes intact in All Notes)
    await db
      .update(memos)
      .set({ space: null, updatedAt: new Date() })
      .where(eq(memos.space, trimmed))
  }

  // Remove from registered spaces list
  const current = await getRegisteredSpaces()
  await saveRegisteredSpaces(current.filter((s) => s !== trimmed))
}
