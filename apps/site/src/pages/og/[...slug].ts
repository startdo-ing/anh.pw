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
import { getPublishedBySlug, listTranslations } from "../../lib/models/content"
import { resolveSitePage } from "../../lib/models/sitePages"
import { generateOgImage } from "../../lib/og/generateOgImage"

const CACHE_HEADER = "public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400"
const CACHE_PRIVATE = "private, max-age=3600"

export const GET: APIRoute = async ({ params, locals, url }) => {
  const rawSlug = (params.slug ?? "").trim()
  // Strip trailing .png or / if present
  const cleanSlug = rawSlug.replace(/\.png$/i, "").replace(/\/$/, "")
  const langParam = url.searchParams.get("lang")
  const hasExplicitLang = isLocale(langParam)
  const locale = hasExplicitLang ? langParam : (locals.locale ?? DEFAULT_LOCALE)
  const i18n = createTranslator(locale)
  const cacheControl = hasExplicitLang || locale === DEFAULT_LOCALE ? CACHE_HEADER : CACHE_PRIVATE
  const langParam = url.searchParams.get("lang")
  const hasExplicitLang = isLocale(langParam)
  const locale = hasExplicitLang ? langParam : (locals.locale ?? DEFAULT_LOCALE)
  const i18n = createTranslator(locale)
  const cacheControl =
    hasExplicitLang || locale === DEFAULT_LOCALE ? CACHE_HEADER : CACHE_PRIVATE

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

  // 2. Static Pages (about, legal, affiliate, tags)
  if (cleanSlug === "about" || cleanSlug === "legal" || cleanSlug === "affiliate") {
    const page = await resolveSitePage(cleanSlug, locale)
    const png = await generateOgImage({
      title: page.title ? `${page.title} — anh.pw` : `${cleanSlug} — anh.pw`,
      description: page.lede ?? null,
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

  // 4. Content post / article / quote / note
  const contentSlug = cleanSlug.replace(/^posts\//, "")
  const item = await getPublishedBySlug(contentSlug)
  if (item) {
    const translations = await listTranslations(item.id)
    const loc = resolveContentLocalization(item, translations, locale)
    const active = loc.activeContent
    const description =
      active.seoDescription?.trim() ||
      active.summary ||
      (item.type === "quote"
        ? getQuoteExcerpt(active.body || item.body)
        : getBodyExcerpt(active.body || item.body, 160)) ||
      null

    const formattedDate = item.publishedAt
      ? new Date(item.publishedAt).toLocaleDateString(localeToDateLocale(locale), {
          year: "numeric",
          month: "short",
          day: "numeric",
        })
      : null

    const png = await generateOgImage({
      title: active.seoTitle?.trim() || active.title,
      description,
      type: item.type,
      tags: item.tagNames,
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
