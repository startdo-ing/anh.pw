import { db } from "@anh-pw/db"
import { contentItems } from "@anh-pw/db/schema"
import { desc, inArray } from "drizzle-orm"
import { stripMarkdown } from "../contentExcerpt"
import type { Locale } from "../i18n"
import { getFeedPage } from "../models/content"
import { listPublicMemos } from "../models/memos"
import { PUBLIC_CONTENT_STATUSES } from "./publicActivity"
import { absoluteUrl, type SitemapUrl, type SyndicationEntry } from "./syndication"

const SITEMAP_CONTENT_LIMIT = 5000
const SITEMAP_NOTE_PAGES = 20

/** Public, indexable pages that exist regardless of content. */
const STATIC_PATHS = [
  "/",
  "/articles",
  "/posts",
  "/links",
  "/quotes",
  "/images",
  "/code",
  "/videos",
  "/public-notes",
  "/tags",
  "/about",
  "/now",
  "/shelf",
  "/features",
  "/ask",
  "/affiliate",
  "/legal",
]

function clip(text: string, max: number): string {
  const flat = text.replace(/\s+/g, " ").trim()
  return flat.length > max ? `${flat.slice(0, max - 1).trimEnd()}…` : flat
}

function noteTitle(content: string): string {
  const first =
    content
      .split("\n")
      .map((line) => line.replace(/^#+\s*/, "").trim())
      .find(Boolean) ?? "Note"
  return clip(stripMarkdown(first) || first, 90)
}

/**
 * Newest public entries for the RSS and Atom feeds.
 * Sources are `getFeedPage` (public statuses only) and `listPublicMemos` (visibility = public only):
 * drafts, scheduled, unlisted and protected posts and every non-public note stay out by construction.
 */
export async function loadSyndicationEntries(opts: {
  siteUrl: string
  locale: Locale
  limit?: number
}): Promise<SyndicationEntry[]> {
  const limit = Math.min(Math.max(opts.limit ?? 40, 1), 50)
  const [feed, notes] = await Promise.all([
    getFeedPage({ limit, locale: opts.locale }),
    listPublicMemos({ limit: 20 }),
  ])

  const entries: SyndicationEntry[] = []

  for (const item of feed.items) {
    if (!item.publishedAt) continue
    const isQuote = item.type === "quote"
    const quoteText = isQuote ? clip(item.excerpt || item.summary || "", 140) : ""
    const author = isQuote && item.title && item.title !== "Quote" ? item.title : ""
    const title = isQuote
      ? [quoteText ? `“${quoteText}”` : "", author].filter(Boolean).join(" — ") || item.title
      : item.title
    const summary = clip(stripMarkdown(item.summary || item.excerpt || ""), 400)
    const cover = item.previewImages[0]?.url ?? item.videoThumbnail ?? null
    entries.push({
      id: item.id,
      title,
      url: absoluteUrl(opts.siteUrl, isQuote ? `/quotes/${item.slug}` : `/posts/${item.slug}`),
      summary:
        item.type === "link" && item.externalUrl
          ? clip(`${summary} ${item.externalUrl}`, 500)
          : summary,
      publishedAt: item.publishedAt,
      categories: item.tagNames,
      imageUrl: cover ? absoluteUrl(opts.siteUrl, cover) : null,
    })
  }

  for (const note of notes.notes) {
    entries.push({
      id: note.id,
      title: noteTitle(note.content),
      url: absoluteUrl(opts.siteUrl, `/notes/${note.id}`),
      summary: clip(stripMarkdown(note.content), 400),
      publishedAt: note.createdAt,
      updatedAt: note.updatedAt,
      categories: note.metadata?.tags ?? [],
    })
  }

  return entries.sort((a, b) => b.publishedAt.getTime() - a.publishedAt.getTime()).slice(0, limit)
}

/** Every public URL worth indexing. Same visibility rules as the feeds. */
export async function loadSitemapUrls(siteUrl: string): Promise<SitemapUrl[]> {
  const rows = await db
    .select({
      slug: contentItems.slug,
      type: contentItems.type,
      publishedAt: contentItems.publishedAt,
      updatedAt: contentItems.updatedAt,
    })
    .from(contentItems)
    .where(inArray(contentItems.status, PUBLIC_CONTENT_STATUSES))
    .orderBy(desc(contentItems.publishedAt))
    .limit(SITEMAP_CONTENT_LIMIT)

  const newest = rows[0]?.updatedAt ?? rows[0]?.publishedAt ?? null
  const urls: SitemapUrl[] = STATIC_PATHS.map((path) => ({
    loc: absoluteUrl(siteUrl, path),
    lastmod: path === "/" ? newest : null,
  }))

  for (const row of rows) {
    urls.push({
      loc: absoluteUrl(
        siteUrl,
        row.type === "quote" ? `/quotes/${row.slug}` : `/posts/${row.slug}`,
      ),
      lastmod: row.updatedAt ?? row.publishedAt,
    })
  }

  for (let page = 0; page < SITEMAP_NOTE_PAGES; page++) {
    const { notes, total } = await listPublicMemos({ limit: 100, offset: page * 100 })
    for (const note of notes) {
      urls.push({ loc: absoluteUrl(siteUrl, `/notes/${note.id}`), lastmod: note.updatedAt })
    }
    if ((page + 1) * 100 >= total || notes.length === 0) break
  }

  return urls
}

const PUBLIC_XML_TTL_MS = 5 * 60_000
/** Three documents in a few languages. More keys mean made-up hosts (no APP_URL): start over. */
const PUBLIC_XML_MAX_KEYS = 24
const publicXml = new Map<string, { xml: Promise<string>; expiresAt: number }>()

/**
 * The feeds and the sitemap take dozens of queries and anyone may ask for them.
 * The finished document is kept for five minutes; requests that arrive while it
 * is being built wait for that one build. A failed build is not kept.
 */
export function cachedPublicXml(
  key: string,
  build: () => Promise<string>,
  now = Date.now(),
): Promise<string> {
  const hit = publicXml.get(key)
  if (hit && hit.expiresAt > now) return hit.xml
  if (publicXml.size >= PUBLIC_XML_MAX_KEYS) publicXml.clear()
  const entry = { xml: build(), expiresAt: now + PUBLIC_XML_TTL_MS }
  publicXml.set(key, entry)
  entry.xml.catch(() => {
    if (publicXml.get(key) === entry) publicXml.delete(key)
  })
  return entry.xml
}

/** Canonical origin: the configured public URL, never whatever Host header a client sent. */
export function resolveSiteUrl(requestUrl: URL): string {
  return (process.env.APP_URL?.trim() || requestUrl.origin).replace(/\/+$/, "")
}
