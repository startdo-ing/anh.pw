import { stripMarkdown } from "../contentExcerpt"
import { isContentType } from "../contentTypes"
import type { Locale } from "../i18n"
import {
  type ContentType,
  type FeedItem,
  getFeedPage,
  getPublicTypeCounts,
} from "../models/content"
import { listPublicMemos } from "../models/memos"
import { getReleaseInfo } from "../release"
import { renderMarkdown } from "../renderMarkdown"
import { bucketByWeek, type PublicActivity, siteToday } from "./activityBuckets"
import { type HomeFilterType, type HomeRouteState, parseHomeRouteState } from "./homeRoute"
import { getPublicActivity, getPublicTagsWithCounts, type PublicTag } from "./publicActivity"

/** Weeks of publishing cadence shown in the home intro. */
export const HOME_ACTIVITY_WEEKS = 26

export type SerializedFeedItem = Omit<FeedItem, "publishedAt"> & {
  publishedAt: string | null
}

export interface SerializedPublicNote {
  id: string
  title: string
  excerpt: string
  rawContent: string
  bodyHtml: string
  isPinned: boolean
  space: string | null
  tags: string[]
  links: Array<{
    url: string
    title?: string | null
    description?: string | null
    imageUrl?: string | null
    siteName?: string | null
  }>
  createdAt: string
  fullUrl: string
}

export interface HomePageData extends HomeRouteState {
  initialItems: SerializedFeedItem[]
  initialNextCursor: string | null
  initialTags: PublicTag[]
  initialTypeCounts: { total: number; byType: Record<ContentType, number> }
  initialPublicNotes: SerializedPublicNote[]
  initialPublicNotesTotal: number
  /** Public-only publishing cadence for the intro strip. */
  activity: PublicActivity
  releaseLabel: string
}

export async function loadHomePageData(opts: {
  locale: Locale
  url: URL
  fixedType?: Exclude<HomeFilterType, "all">
}): Promise<HomePageData> {
  const routeState = parseHomeRouteState({
    searchParams: opts.url.searchParams,
    fixedType: opts.fixedType,
  })
  const release = getReleaseInfo()

  let tagData: PublicTag[] = []
  let initialFeed: Awaited<ReturnType<typeof getFeedPage>> = { items: [], nextCursor: null }
  let typeCounts: Awaited<ReturnType<typeof getPublicTypeCounts>> = {
    total: 0,
    byType: { post: 0, article: 0, image: 0, link: 0, code: 0, video: 0, quote: 0 },
  }
  let publicNotesResult: Awaited<ReturnType<typeof listPublicMemos>> = { notes: [], total: 0 }
  let activity: PublicActivity = bucketByWeek([], HOME_ACTIVITY_WEEKS, siteToday())

  const trimmedQuery = routeState.initialQuery.trim()
  const feedPromise =
    routeState.initialType === "note"
      ? Promise.resolve({ items: [], nextCursor: null })
      : getFeedPage({
          type: isContentType(routeState.initialType) ? routeState.initialType : undefined,
          tag: routeState.initialTag,
          date: routeState.initialDate,
          q: trimmedQuery.length >= 2 ? trimmedQuery : undefined,
          limit: 20,
          locale: opts.locale,
        })

  try {
    ;[tagData, initialFeed, typeCounts, publicNotesResult, activity] = await Promise.all([
      getPublicTagsWithCounts(),
      feedPromise,
      getPublicTypeCounts(),
      listPublicMemos({ limit: 24 }),
      getPublicActivity(HOME_ACTIVITY_WEEKS),
    ])
  } catch (err) {
    console.error("[Homepage] Failed to load initial data:", err)
  }

  const serializedItems: SerializedFeedItem[] = initialFeed.items.map((item) => ({
    ...item,
    publishedAt: item.publishedAt ? item.publishedAt.toISOString() : null,
  }))

  const serializedNotes: SerializedPublicNote[] = await Promise.all(
    publicNotesResult.notes.map(async (note) => {
      const bodyHtml = note.content ? await renderMarkdown(note.content) : ""
      const firstLine =
        note.content
          .split("\n")
          .map((l) => l.replace(/^#+\s*/, "").trim())
          .find(Boolean) ?? "Public Note"
      // The first line is already the card title: the excerpt is what follows, as plain text.
      const lines = note.content.split("\n")
      const titleIndex = lines.findIndex((l) => l.replace(/^#+\s*/, "").trim())
      const rest = lines.slice(titleIndex + 1).join("\n")
      const excerpt = stripMarkdown(rest.trim() ? rest : "")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 180)
      return {
        id: note.id,
        title: firstLine.length > 72 ? `${firstLine.slice(0, 72)}…` : firstLine,
        excerpt,
        rawContent: note.content,
        bodyHtml,
        isPinned: note.isPinned,
        space: note.space,
        tags: note.metadata?.tags ?? [],
        links: note.metadata?.links ?? [],
        createdAt: note.createdAt.toISOString(),
        fullUrl: `/notes/${note.id}`,
      }
    }),
  )

  return {
    ...routeState,
    initialItems: serializedItems,
    initialNextCursor: initialFeed.nextCursor,
    initialTags: tagData.slice(0, 60),
    initialTypeCounts: typeCounts,
    initialPublicNotes: serializedNotes,
    initialPublicNotesTotal: publicNotesResult.total,
    activity,
    releaseLabel: release.label,
  }
}
