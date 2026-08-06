import { db } from "@anh-pw/db"
import { contentItems } from "@anh-pw/db/schema"
import { and, asc, eq } from "drizzle-orm"

const BLOCK_WIDTH = 280
const BLOCK_HEIGHT = 180
const GAP = 48
const COLS = 4

export interface CanvasPosition {
  layoutX: number
  layoutY: number
  canvasOffsetX: number
  canvasOffsetY: number
}

export function computeGridPosition(index: number): { layoutX: number; layoutY: number } {
  const col = index % COLS
  const row = Math.floor(index / COLS)
  return {
    layoutX: col * (BLOCK_WIDTH + GAP),
    layoutY: row * (BLOCK_HEIGHT + GAP),
  }
}

export function getBlockPosition(item: {
  layoutX: number | null
  layoutY: number | null
  canvasOffsetX: number
  canvasOffsetY: number
}): { x: number; y: number } {
  const baseX = item.layoutX ?? 0
  const baseY = item.layoutY ?? 0
  return {
    x: baseX + item.canvasOffsetX,
    y: baseY + item.canvasOffsetY,
  }
}

export async function relayoutPublishedItems(
  type?: "post" | "article" | "image" | "link" | "code" | "video",
) {
  const conditions = [eq(contentItems.status, "published")]
  if (type) {
    conditions.push(eq(contentItems.type, type))
  }

  const items = await db
    .select()
    .from(contentItems)
    .where(and(...conditions))
    .orderBy(asc(contentItems.publishedAt), asc(contentItems.createdAt))

  for (const [index, item] of items.entries()) {
    const { layoutX, layoutY } = computeGridPosition(index)
    await db
      .update(contentItems)
      .set({ layoutX, layoutY, updatedAt: new Date() })
      .where(eq(contentItems.id, item.id))
  }
}

export async function relayoutAllPublished() {
  await relayoutPublishedItems("post")
  await relayoutPublishedItems("article")
  await relayoutPublishedItems("image")
  await relayoutPublishedItems("link")
  await relayoutPublishedItems("code")
  await relayoutPublishedItems("video")
  await relayoutPublishedItems()
}
