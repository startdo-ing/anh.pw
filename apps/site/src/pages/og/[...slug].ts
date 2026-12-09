import type { APIRoute } from "astro"
import { getBodyExcerpt } from "../../lib/contentDisplay"
import { getQuoteExcerpt } from "../../lib/contentExcerpt"
import {
  createTranslator,
  DEFAULT_LOCALE,
  isLocale,
  localeToDateLocale,
  resolveContentLocalization,
} from "../../lib/i18n"
import { deriveMemoTitleAndDescription, isMemoMaturity } from "../../lib/knowledge/refs"
import { getPublishedBySlug, listTranslations } from "../../lib/models/content"
import { getMemoById } from "../../lib/models/memos"
import { resolveSitePage } from "../../lib/models/sitePages"
import { generateOgImage } from "../../lib/og/generateOgImage"

const CACHE_HEADER = "public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400"
const CACHE_PRIVATE = "private, max-age=3600"
const CACHE_NO_STORE = "private, no-store"

export const GET: APIRoute = async ({ params, locals, url }) => {
  const rawSlug = (params.slug ?? "").trim()
  // Strip trailing .png or / if present
  const cleanSlug = rawSlug.replace(/\.png$/i, "").replace(/\/$/, "")
  const langParam = url.searchParams.get("lang")
  const hasExplicitLang = isLocale(langParam)
  const locale = hasExplicitLang ? langParam : (locals.locale ?? DEFAULT_LOCALE)
  const i18n = createTranslator(locale)
  const cacheControl = hasExplicitLang || locale === DEFAULT_LOCALE ? CACHE_HEADER : CACHE_PRIVATE

  // 1. Homepage / Site brand card
  if (!cleanSlug || cleanSlug === "site" || cleanSlug === "index") {
    const png = await generateOgImage({
      title: i18n.t("site.title"),
      description: i18n.t("site.description"),
      type: null,
    })
    return new Response(new Uint8Array(png), {
      status: 200,
      headers: {
        "Content-Type": "image/png",
        "Cache-Control": cacheControl,
      },
    })
  }

  // 2. Static & Personal OS Pages (about, now, features, legal, affiliate, shelf, ask, tags)
  if (
    cleanSlug === "about" ||
    cleanSlug === "now" ||
    cleanSlug === "features" ||
    cleanSlug === "legal" ||
    cleanSlug === "affiliate"
  ) {
    const page = await resolveSitePage(cleanSlug, locale)
    const png = await generateOgImage({
      title: page.title ? `${page.title} — anh.pw` : `${cleanSlug} — anh.pw`,
      description: page.lede ?? null,
      type: cleanSlug === "now" ? "now" : cleanSlug === "features" ? "features" : null,
    })
    return new Response(new Uint8Array(png), {
      status: 200,
      headers: {
        "Content-Type": "image/png",
        "Cache-Control": cacheControl,
      },
    })
  }

  if (cleanSlug === "shelf") {
    const png = await generateOgImage({
      title: "Shelf — Reading, Watching & Listening",
      description: "Books, papers, videos, podcasts, and courses linked to my notes and quotes.",
      type: "shelf",
    })
    return new Response(new Uint8Array(png), {
      status: 200,
      headers: {
        "Content-Type": "image/png",
        "Cache-Control": cacheControl,
      },
    })
  }

  if (cleanSlug === "ask") {
    const png = await generateOgImage({
      title: "Ask anh.pw",
      description: "Semantic Q&A grounded strictly in published articles and public notes.",
      type: "ask",
    })
    return new Response(new Uint8Array(png), {
      status: 200,
      headers: {
        "Content-Type": "image/png",
        "Cache-Control": cacheControl,
      },
    })
  }

  // 2b. Public Note OG card (/og/notes/<uuid>.png)
  if (cleanSlug.startsWith("notes/")) {
    const noteId = cleanSlug.replace(/^notes\//, "").trim()
    const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
    if (!uuidRe.test(noteId)) {
      return new Response("Not found", {
        status: 404,
        headers: { "Cache-Control": CACHE_NO_STORE },
      })
    }
    const memo = await getMemoById(noteId)
    if (memo?.visibility !== "public" || memo.isArchived || memo.deletedAt) {
      return new Response("Not found", {
        status: 404,
        headers: { "Cache-Control": CACHE_NO_STORE },
      })
    }
    const derived = deriveMemoTitleAndDescription(memo.content)
    const tags = ((memo.metadata as { tags?: string[] } | null)?.tags ?? []).filter(
      (t): t is string => typeof t === "string",
    )
    const formattedDate = new Date(memo.updatedAt).toLocaleDateString(localeToDateLocale(locale), {
      year: "numeric",
      month: "short",
      day: "numeric",
    })
    const png = await generateOgImage({
      title: derived.title,
      description: derived.description || null,
      type: isMemoMaturity(memo.maturity) ? memo.maturity : "note",
      tags,
      date: formattedDate,
    })
    return new Response(new Uint8Array(png), {
      status: 200,
      headers: {
        "Content-Type": "image/png",
        "Cache-Control": cacheControl,
      },
    })
  }

  if (cleanSlug === "tags") {
    const png = await generateOgImage({
      title: `${i18n.t("tags.title")} — anh.pw`,
      description: i18n.t("tags.lede"),
      type: null,
    })
    return new Response(new Uint8Array(png), {
      status: 200,
      headers: {
        "Content-Type": "image/png",
        "Cache-Control": cacheControl,
      },
    })
  }

  // 3. Daily archive
  if (cleanSlug.startsWith("daily-") || cleanSlug.startsWith("daily/")) {
    const dateStr = cleanSlug.replace(/^daily[-/]/, "")
    const dateLocale = localeToDateLocale(locale)
    const dateFormatted = /^\d{4}-\d{2}-\d{2}$/.test(dateStr)
      ? new Date(`${dateStr}T00:00:00`).toLocaleDateString(dateLocale, {
          year: "numeric",
          month: "long",
          day: "numeric",
        })
      : dateStr

    const png = await generateOgImage({
      title: `${i18n.t("daily.eyebrow")}: ${dateFormatted}`,
      description: i18n.t("daily.description", { date: dateFormatted }),
      type: null,
      date: dateFormatted,
    })
    return new Response(new Uint8Array(png), {
      status: 200,
      headers: {
        "Content-Type": "image/png",
        "Cache-Control": cacheControl,
      },
    })
  }

  // 4. Content post / article / quote
  const contentSlug = cleanSlug.replace(/^(?:posts|quotes)\//, "")
  const item = await getPublishedBySlug(contentSlug)
  if (item) {
    // Never leak password-protected post titles, excerpts, or tags via public OG endpoint
    if (item.status === "protected") {
      const lockedPng = await generateOgImage({
        title: "Protected Post — anh.pw",
        description: "This post is password protected.",
        type: null,
      })
      return new Response(new Uint8Array(lockedPng), {
        status: 200,
        headers: {
          "Content-Type": "image/png",
          "Cache-Control": CACHE_NO_STORE,
        },
      })
    }

    const translations = await listTranslations(item.id)
    const loc = resolveContentLocalization(item, translations, locale)
    const active = loc.activeContent
    const isQuote = item.type === "quote"
    const quoteAuthor = isQuote && active.title && active.title !== "Quote" ? active.title : ""
    const ogTitle = isQuote
      ? active.seoTitle?.trim() ||
        getQuoteExcerpt(active.body || item.body, 140, 3) ||
        quoteAuthor ||
        "Quote"
      : active.seoTitle?.trim() || active.title
    const description = isQuote
      ? active.seoDescription?.trim() || (quoteAuthor ? `— ${quoteAuthor}` : null)
      : active.seoDescription?.trim() ||
        active.summary ||
        getBodyExcerpt(active.body || item.body, 160) ||
        null

    const formattedDate = item.publishedAt
      ? new Date(item.publishedAt).toLocaleDateString(localeToDateLocale(locale), {
          year: "numeric",
          month: "short",
          day: "numeric",
        })
      : null

    const png = await generateOgImage({
      title: ogTitle,
      description,
      type: item.type,
      tags: item.tagNames,
      date: formattedDate,
    })

    return new Response(new Uint8Array(png), {
      status: 200,
      headers: {
        "Content-Type": "image/png",
        "Cache-Control": item.status === "unlisted" ? CACHE_NO_STORE : cacheControl,
      },
    })
  }

  // 5. Fallback for unknown slugs
  const fallbackPng = await generateOgImage({
    title: `${cleanSlug} — anh.pw`,
    description: i18n.t("site.description"),
    type: null,
  })

  return new Response(new Uint8Array(fallbackPng), {
    status: 200,
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": cacheControl,
    },
  })
}
