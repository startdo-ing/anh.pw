import type { APIRoute } from "astro"
import { parseVideoEmbed } from "../../../lib/contentDisplay"
import { CACHE_NO_STORE, CACHE_SHORT } from "../../../lib/http/cacheControl"
import { DEFAULT_LOCALE, resolveContentLocalization } from "../../../lib/i18n"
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

  if (!item || item.status === "draft" || item.status === "scheduled") {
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

  const langParam = url.searchParams.get("lang")?.trim() || null
  const requestedLang = langParam || locals.locale || item.primaryLanguage || DEFAULT_LOCALE
  const loc = resolveContentLocalization(item, translations, requestedLang)

  const renderedTranslations: Record<
    string,
    {
      title: string
      summary: string | null
      summaryHtml: string
      bodyHtml: string
      rawBody: string
    }
  > = {}
  for (const code of loc.availableLocales) {
    const tr = loc.translationByLocale[code]
    if (!tr) continue
    renderedTranslations[code] = {
      title: tr.title,
      summary: tr.summary,
      summaryHtml:
        item.type === "quote" && tr.summary
          ? await renderMarkdown(tr.summary, { viewerIsAdmin: false, locale: code })
          : "",
      bodyHtml: tr.body
        ? await renderMarkdown(tr.body, { viewerIsAdmin: false, locale: code })
        : "",
      rawBody: tr.body,
    }
  }

  const activeText = `${loc.activeContent.summary ?? ""} ${loc.activeContent.body}`.trim()
  const words = activeText.split(/\s+/).filter(Boolean).length
  const readingMinutes = Math.max(1, Math.round(words / 200))

  const videoEmbed =
    item.type === "video" && item.externalUrl ? parseVideoEmbed(item.externalUrl) : null

  const cacheControl =
    item.status === "unlisted"
      ? CACHE_NO_STORE
      : langParam || (locals.locale ?? DEFAULT_LOCALE) === DEFAULT_LOCALE
        ? CACHE_SHORT
        : CACHE_NO_STORE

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
      primaryLocale: loc.primaryLocale,
      activeLocale: loc.activeLocale,
      availableLocales: loc.availableLocales,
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
    { headers: { "Cache-Control": cacheControl } },
  )
}
