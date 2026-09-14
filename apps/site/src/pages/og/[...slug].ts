import type { APIRoute } from "astro"
import { getBodyExcerpt } from "../../lib/contentDisplay"
import { getQuoteExcerpt } from "../../lib/contentExcerpt"
import { getPublishedBySlug } from "../../lib/models/content"
import { resolveSitePage } from "../../lib/models/sitePages"
import { generateOgImage } from "../../lib/og/generateOgImage"

const CACHE_HEADER = "public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400"

export const GET: APIRoute = async ({ params, locals }) => {
  const rawSlug = (params.slug ?? "").trim()
  // Strip trailing .png or / if present
  const cleanSlug = rawSlug.replace(/\.png$/i, "").replace(/\/$/, "")

  // 1. Homepage / Site brand card
  if (!cleanSlug || cleanSlug === "site" || cleanSlug === "index") {
    const png = await generateOgImage({
      title: "anh.pw — Brian Cao",
      description: "Personal notebook, thoughts, images, and links from Brian Cao (Cao Hồng Anh).",
      type: null,
    })
    return new Response(new Uint8Array(png), {
      status: 200,
      headers: {
        "Content-Type": "image/png",
        "Cache-Control": CACHE_HEADER,
      },
    })
  }

  // 2. Static Pages (about, legal, affiliate, tags)
  if (cleanSlug === "about" || cleanSlug === "legal" || cleanSlug === "affiliate") {
    const page = await resolveSitePage(cleanSlug, locals.locale ?? "en")
    const png = await generateOgImage({
      title: page.title ? `${page.title} — anh.pw` : `${cleanSlug} — anh.pw`,
      description: page.lede ?? null,
      type: null,
    })
    return new Response(new Uint8Array(png), {
      status: 200,
      headers: {
        "Content-Type": "image/png",
        "Cache-Control": CACHE_HEADER,
      },
    })
  }

  if (cleanSlug === "tags") {
    const png = await generateOgImage({
      title: "Tags Archive — anh.pw",
      description: "Browse the ideas, places, and projects that recur across the site.",
      type: null,
    })
    return new Response(new Uint8Array(png), {
      status: 200,
      headers: {
        "Content-Type": "image/png",
        "Cache-Control": CACHE_HEADER,
      },
    })
  }

  // 3. Daily archive
  if (cleanSlug.startsWith("daily-") || cleanSlug.startsWith("daily/")) {
    const dateStr = cleanSlug.replace(/^daily[-/]/, "")
    const dateFormatted = /^\d{4}-\d{2}-\d{2}$/.test(dateStr)
      ? new Date(`${dateStr}T00:00:00`).toLocaleDateString("en-US", {
          year: "numeric",
          month: "long",
          day: "numeric",
        })
      : dateStr

    const png = await generateOgImage({
      title: `Daily Archive: ${dateFormatted}`,
      description: `Notes, articles, links, and quotes published on ${dateFormatted}.`,
      type: null,
      date: dateFormatted,
    })
    return new Response(new Uint8Array(png), {
      status: 200,
      headers: {
        "Content-Type": "image/png",
        "Cache-Control": CACHE_HEADER,
      },
    })
  }

  // 4. Content post / article / quote / note
  const contentSlug = cleanSlug.replace(/^posts\//, "")
  const item = await getPublishedBySlug(contentSlug)
  if (item) {
    const description =
      item.summary ||
      (item.type === "quote" ? getQuoteExcerpt(item.body) : getBodyExcerpt(item.body, 160)) ||
      null

    const formattedDate = item.publishedAt
      ? new Date(item.publishedAt).toLocaleDateString("en-US", {
          year: "numeric",
          month: "short",
          day: "numeric",
        })
      : null

    const png = await generateOgImage({
      title: item.title,
      description,
      type: item.type,
      tags: item.tagNames,
      date: formattedDate,
    })

    return new Response(new Uint8Array(png), {
      status: 200,
      headers: {
        "Content-Type": "image/png",
        "Cache-Control": CACHE_HEADER,
      },
    })
  }

  // 5. Fallback for unknown slugs
  const fallbackPng = await generateOgImage({
    title: `${cleanSlug} — anh.pw`,
    description: "Personal notebook, thoughts, images, and links from Brian Cao.",
    type: null,
  })

  return new Response(new Uint8Array(fallbackPng), {
    status: 200,
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": CACHE_HEADER,
    },
  })
}
