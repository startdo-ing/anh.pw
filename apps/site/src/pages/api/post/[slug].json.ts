import type { APIRoute } from "astro"
import { parseVideoEmbed } from "../../../lib/contentDisplay"
import { CACHE_NO_STORE, CACHE_SHORT } from "../../../lib/http/cacheControl"
import { getApprovedComments } from "../../../lib/models/comments"
import { getPublishedBySlug, listTranslations } from "../../../lib/models/content"
import { getMediaAssetForCover, listContentMedia } from "../../../lib/models/contentMedia"
import { resolveSlug } from "../../../lib/models/slug"
import { renderMarkdown } from "../../../lib/renderMarkdown"

export const GET: APIRoute = async ({ params, url, locals }) => {
  const slugParam = params.slug?.trim()
  if (!slugParam) {
    return Response.json({ error: "Not found" }, { status: 404 })
  }

  const resolved = await resolveSlug(slugParam)
  const targetSlug = resolved?.canonicalSlug ?? slugParam
  const item = await getPublishedBySlug(targetSlug)

  if (!item || item.status === "draft") {
    return Response.json({ error: "Not found" }, { status: 404 })
  }

  // Protected items cannot be read in the quick-view API without unlocking on the full page
  if (item.status === "protected") {
    return Response.json(
      {
        id: item.id,
        type: item.type,
        slug: item.slug,
        title: item.title,
        status: item.status,
        locked: true,
        publishedAt: item.publishedAt,
        tagNames: item.tagNames,
        fullUrl: item.type === "quote" ? `/quotes/${item.slug}` : `/posts/${item.slug}`,
      },
      { headers: { "Cache-Control": CACHE_NO_STORE } },
    )
  }

  const [translations, gallery, coverAsset, approvedComments] = await Promise.all([
    listTranslations(item.id),
    item.type === "image" ? listContentMedia(item.id) : Promise.resolve([]),
    item.type !== "image" && item.type !== "quote"
      ? getMediaAssetForCover(item.coverMediaAssetId)
      : Promise.resolve(null),
    getApprovedComments(item.id),
  ])

  const primaryLocale = item.primaryLanguage || "vi"
  const availableLocales = [primaryLocale]
  const renderedTranslations: Record<
    string,
    { title: string; summary: string | null; bodyHtml: string; rawBody: string }
  > = {
    [primaryLocale]: {
      title: item.title,
      summary: item.summary,
      bodyHtml: item.body ? await renderMarkdown(item.body) : "",
      rawBody: item.body,
    },
  }

  for (const tr of translations) {
    if (tr.locale && tr.title) {
      if (!availableLocales.includes(tr.locale)) {
        availableLocales.push(tr.locale)
      }
      renderedTranslations[tr.locale] = {
        title: tr.title,
        summary: tr.summary,
        bodyHtml: tr.body ? await renderMarkdown(tr.body) : "",
        rawBody: tr.body,
      }
    }
  }

  const requestedLang = url.searchParams.get("lang") || locals.locale || primaryLocale
  const rawAllowed = item.allowedLanguages?.length ? item.allowedLanguages : ["vi", "en", "zh"]
  const allowed = Array.from(new Set([...availableLocales, ...rawAllowed]))

  let activeLocale = primaryLocale
  if (availableLocales.includes(requestedLang)) {
    activeLocale = requestedLang
  } else if (allowed.includes(requestedLang)) {
    const customFallback = item.languageFallbacks?.[requestedLang]
    if (customFallback && availableLocales.includes(customFallback)) {
      activeLocale = customFallback
    } else if (availableLocales.includes("en") && requestedLang !== "en") {
      activeLocale = "en"
    }
  }

  const words = `${item.summary ?? ""} ${item.body}`.trim().split(/\s+/).filter(Boolean).length
  const readingMinutes = Math.max(1, Math.round(words / 200))

  const videoEmbed =
    item.type === "video" && item.externalUrl ? parseVideoEmbed(item.externalUrl) : null

  return Response.json(
    {
      id: item.id,
      type: item.type,
      slug: item.slug,
      title: item.title,
      summary: item.summary,
      externalUrl: item.externalUrl,
      publishedAt: item.publishedAt,
      updatedAt: item.updatedAt,
      tagNames: item.tagNames,
      locked: false,
      readingMinutes,
      primaryLocale,
      activeLocale,
      availableLocales,
      translations: renderedTranslations,
      coverImage: coverAsset
        ? {
            url: coverAsset.cdnUrl,
            thumbnailUrl: coverAsset.thumbnailUrl,
            width: coverAsset.width,
            height: coverAsset.height,
            alt: coverAsset.filename,
          }
        : null,
      galleryImages: gallery.map((m) => ({
        src: m.cdnUrl,
        msrc: m.previewUrl,
        width: m.width,
        height: m.height,
        alt: m.filename,
      })),
      videoEmbed,
      commentCount: approvedComments.length,
      fullUrl: item.type === "quote" ? `/quotes/${item.slug}` : `/posts/${item.slug}`,
    },
    { headers: { "Cache-Control": CACHE_SHORT } },
  )
}
