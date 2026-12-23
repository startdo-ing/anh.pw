import { db } from "@anh-pw/db"
import { noteSpaceViews } from "@anh-pw/db/schema"
import { asc, eq } from "drizzle-orm"
import {
  type NoteSpaceView,
  type SpaceViewLayout,
  sanitizeSpaceViewColumns,
  sanitizeSpaceViewFilter,
  sanitizeSpaceViewLayout,
  sanitizeSpaceViewSort,
  sanitizeSpaceViewTotals,
} from "../notes/spaceViews"

function toDto(row: typeof noteSpaceViews.$inferSelect): NoteSpaceView {
  return {
    id: row.id,
    space: row.space,
    name: row.name,
    layout: sanitizeSpaceViewLayout(row.layout),
    filter: sanitizeSpaceViewFilter(row.filter),
    sort: sanitizeSpaceViewSort(row.sort),
    columns: sanitizeSpaceViewColumns(row.columns),
    totals: sanitizeSpaceViewTotals(row.totals),
    sortOrder: row.sortOrder,
  }
}

export async function listSpaceViews(space?: string): Promise<NoteSpaceView[]> {
  const rows = space
    ? await db
        .select()
        .from(noteSpaceViews)
        .where(eq(noteSpaceViews.space, space))
        .orderBy(asc(noteSpaceViews.sortOrder), asc(noteSpaceViews.name))
    : await db
        .select()
        .from(noteSpaceViews)
        .orderBy(asc(noteSpaceViews.space), asc(noteSpaceViews.sortOrder))
  return rows.map(toDto)
}

export async function createSpaceView(input: {
  space: string
  name: string
  layout?: SpaceViewLayout
  filter?: unknown
  sort?: unknown
  columns?: unknown
  totals?: unknown
}): Promise<NoteSpaceView> {
  const space = input.space.trim()
  const name = input.name.trim()
  if (!space) throw new Error("Space is required.")
  if (!name) throw new Error("View name cannot be empty.")
  const existing = await listSpaceViews(space)
  const [row] = await db
    .insert(noteSpaceViews)
    .values({
      space,
      name,
      layout: sanitizeSpaceViewLayout(input.layout, "grid"),
      filter: sanitizeSpaceViewFilter(input.filter) as unknown as Record<string, unknown>,
      sort: sanitizeSpaceViewSort(input.sort) as unknown as Record<string, unknown>,
      columns: sanitizeSpaceViewColumns(input.columns),
      totals: sanitizeSpaceViewTotals(input.totals),
      sortOrder: existing.length,
    })
    .returning()
  return toDto(row)
}

export async function updateSpaceView(
  id: string,
  input: {
    name?: string
    layout?: SpaceViewLayout
    filter?: unknown
    sort?: unknown
    columns?: unknown
    totals?: unknown
  },
): Promise<NoteSpaceView | null> {
  const [current] = await db.select().from(noteSpaceViews).where(eq(noteSpaceViews.id, id)).limit(1)
  if (!current) return null
  const [row] = await db
    .update(noteSpaceViews)
    .set({
      name: input.name?.trim() || current.name,
      layout: input.layout !== undefined ? sanitizeSpaceViewLayout(input.layout) : current.layout,
      filter:
        input.filter !== undefined
          ? (sanitizeSpaceViewFilter(input.filter) as unknown as Record<string, unknown>)
          : current.filter,
      sort:
        input.sort !== undefined
          ? (sanitizeSpaceViewSort(input.sort) as unknown as Record<string, unknown>)
          : current.sort,
      columns:
        input.columns !== undefined ? sanitizeSpaceViewColumns(input.columns) : current.columns,
      totals:
        input.totals !== undefined
          ? sanitizeSpaceViewTotals(input.totals)
          : sanitizeSpaceViewTotals(current.totals),
      updatedAt: new Date(),
    })
    .where(eq(noteSpaceViews.id, id))
    .returning()
  return row ? toDto(row) : null
}

export async function deleteSpaceView(id: string): Promise<boolean> {
  const deleted = await db
    .delete(noteSpaceViews)
    .where(eq(noteSpaceViews.id, id))
    .returning({ id: noteSpaceViews.id })
  return deleted.length > 0
}

export async function renameSpaceViews(oldSpace: string, newSpace: string): Promise<void> {
  await db
    .update(noteSpaceViews)
    .set({ space: newSpace, updatedAt: new Date() })
    .where(eq(noteSpaceViews.space, oldSpace))
}

export async function deleteSpaceViews(space: string): Promise<void> {
  await db.delete(noteSpaceViews).where(eq(noteSpaceViews.space, space))
}
