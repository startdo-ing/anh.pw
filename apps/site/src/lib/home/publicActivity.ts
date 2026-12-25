import { db } from "@anh-pw/db"
import { contentItems, contentTags, memos, tags } from "@anh-pw/db/schema"
import { and, desc, eq, gt, inArray, isNull, sql } from "drizzle-orm"
import { type ContentStatus, isPublicContent } from "../models/content"
import { bucketByWeek, DAY_MS, type PublicActivity, siteToday } from "./activityBuckets"

/** Every status a visitor may see, derived from `isPublicContent` so the two can never drift apart. */
export const PUBLIC_CONTENT_STATUSES: ContentStatus[] = (
  ["draft", "scheduled", "public", "unlisted", "protected", "published"] satisfies ContentStatus[]
).filter(isPublicContent)

/**
 * Publishing cadence a visitor is allowed to see: public content and public notes only.
 * (The owner's private notes are deliberately left out, unlike `/api/heatmap.json`.)
 */
export async function getPublicActivity(weeks = 26, now = new Date()): Promise<PublicActivity> {
  const today = siteToday(now)
  const since = new Date(now.getTime() - (weeks * 7 + 7) * DAY_MS)
  const contentDate = sql<string>`DATE(${contentItems.publishedAt} AT TIME ZONE 'Asia/Ho_Chi_Minh')::text`
  const memoDate = sql<string>`DATE(${memos.createdAt} AT TIME ZONE 'Asia/Ho_Chi_Minh')::text`

  const [contentRows, memoRows] = await Promise.all([
    db
      .select({ date: contentDate, count: sql<number>`COUNT(*)::int` })
      .from(contentItems)
      .where(
        and(
          inArray(contentItems.status, PUBLIC_CONTENT_STATUSES),
          gt(contentItems.publishedAt, since),
        ),
      )
      .groupBy(contentDate),
    db
      .select({ date: memoDate, count: sql<number>`COUNT(*)::int` })
      .from(memos)
      .where(
        and(
          eq(memos.visibility, "public"),
          eq(memos.isArchived, false),
          isNull(memos.deletedAt),
          gt(memos.createdAt, since),
        ),
      )
      .groupBy(memoDate),
  ])

  return bucketByWeek([...contentRows, ...memoRows], weeks, today)
}

export interface PublicTag {
  id: string
  name: string
  slug: string
  count: number
}

/**
 * Tags as a visitor may see them: counted over public content only, and a tag that is used
 * solely on drafts, scheduled, unlisted or protected posts is not listed at all.
 */
export async function getPublicTagsWithCounts(): Promise<PublicTag[]> {
  const usage = sql<number>`COUNT(${contentTags.contentItemId})::int`
  const rows = await db
    .select({ id: tags.id, name: tags.name, slug: tags.slug, count: usage })
    .from(tags)
    .innerJoin(contentTags, eq(tags.id, contentTags.tagId))
    .innerJoin(contentItems, eq(contentItems.id, contentTags.contentItemId))
    .where(inArray(contentItems.status, PUBLIC_CONTENT_STATUSES))
    .groupBy(tags.id, tags.name, tags.slug)
    .orderBy(desc(usage), tags.name)

  return rows.map((row) => ({ ...row, count: Number(row.count) }))
}
