import { db } from "@anh-pw/db"
import { memos } from "@anh-pw/db/schema"
import { and, desc, eq, ilike, sql } from "drizzle-orm"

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
  includeArchived?: boolean
  limit?: number
  offset?: number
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
  const { tag, space, search, date, includeArchived = false, limit = 50, offset = 0 } = options

  const conditions = []

  if (!includeArchived) {
    conditions.push(eq(memos.isArchived, false))
  }

  if (space) {
    conditions.push(eq(memos.space, space))
  }

  if (search) {
    conditions.push(ilike(memos.content, `%${search.trim()}%`))
  }

  if (tag) {
    const cleanTag = tag.replace(/^#/, "").trim()
    conditions.push(sql`${memos.metadata}->'tags' ? ${cleanTag}`)
  }

  if (date) {
    conditions.push(
      sql`TO_CHAR(TIMEZONE('Asia/Saigon', ${memos.createdAt}), 'YYYY-MM-DD') = ${date}`,
    )
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined

  return db
    .select()
    .from(memos)
    .where(whereClause)
    .orderBy(desc(memos.isPinned), desc(memos.createdAt))
    .limit(limit)
    .offset(offset)
}

export async function getMemoById(id: string): Promise<MemoItem | null> {
  const rows = await db.select().from(memos).where(eq(memos.id, id)).limit(1)
  return rows[0] ?? null
}

export async function createMemo(input: {
  content: string
  visibility?: "private" | "protected" | "public"
  isPinned?: boolean
  space?: string | null
  metadata?: MemoMetadata
}): Promise<MemoItem> {
  const tags = extractTags(input.content, input.metadata?.tags || [])
  const metadata: MemoMetadata = {
    ...input.metadata,
    tags,
  }

  const [row] = await db
    .insert(memos)
    .values({
      content: input.content,
      visibility: input.visibility ?? "private",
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

  const [row] = await db
    .update(memos)
    .set({
      content: newContent,
      visibility: input.visibility !== undefined ? input.visibility : existing.visibility,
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
  tags: Array<{ name: string; count: number }>
  spaces: Array<{ name: string; count: number }>
  heatmap: Record<string, number> // YYYY-MM-DD -> count
}

export async function getMemosStats(): Promise<MemosStats> {
  const allMemos = await db
    .select({
      id: memos.id,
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

  for (const m of allMemos) {
    if (m.isPinned) pinnedCount++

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

  const sortedTags = Array.from(tagsCount.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count)

  const sortedSpaces = Array.from(spacesCount.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count)

  return {
    total: allMemos.length,
    pinnedCount,
    tags: sortedTags,
    spaces: sortedSpaces,
    heatmap,
  }
}
