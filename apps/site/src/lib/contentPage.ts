import type { AstroCookies } from "astro"
import {
  createUnlockToken,
  getUnlockCookieName,
  verifyPostPassword,
  verifyUnlockToken,
} from "./auth/postPassword"
import { verifyPreviewToken } from "./auth/preview"
import { getBodyExcerpt, parseVideoEmbed, type VideoEmbed } from "./contentDisplay"
import { getQuoteExcerpt } from "./contentExcerpt"
import { createTranslator, type Locale, localeToDateLocale } from "./i18n"
import { getBySlugAnyStatus, getPublishedBySlug, listTranslations } from "./models/content"
import { getMediaAssetForCover, listContentMedia } from "./models/contentMedia"

type LoadedContentItem = NonNullable<Awaited<ReturnType<typeof getPublishedBySlug>>>
type LoadedCoverAsset = Awaited<ReturnType<typeof getMediaAssetForCover>>

import { resolveSlug } from "./models/slug"
import { renderMarkdown } from "./renderMarkdown"

export interface RenderedContentTranslation {
  title: string
  summary: string | null
  bodyHtml: string
  rawQuote: string
  seoTitle?: string | null
  seoDescription?: string | null
}

export type ContentPageLoadResult =
  | { kind: "notFound" }
  | { kind: "redirect"; location: string }
  | {
      kind: "ready"
      item: LoadedContentItem
      canonicalSlug: string
      isPreview: boolean
      isProtected: boolean
      isUnlisted: boolean
      isUnlocked: boolean
      passwordError: string
      primaryLocale: string
      activeLocale: string
      availableLocales: string[]
      renderedTranslations: Record<string, RenderedContentTranslation>
      activeContent: RenderedContentTranslation
      coverAsset: LoadedCoverAsset
      galleryImages: Array<{
        src: string
        msrc: string
        width: number | null
        height: number | null
        alt: string
      }>
      videoEmbed: VideoEmbed | null
      activeTitle: string
      pageTitle: string
      description: string | undefined
      resolvedOgImage: string
      ogImageWidth: number
      ogImageHeight: number
      formattedDate: string | null
      siteUrl: string
      canonicalUrl: string
      jsonLd: Record<string, unknown>
    }

interface LoadContentPageOptions {
  slug: string | undefined
  request: Request
  cookies: AstroCookies
  url: URL
  locale: Locale
  isAdmin: boolean
  routePrefix: "/posts" | "/quotes" | "/share"
}

export async function loadContentPageData({
  slug,
  request,
  cookies,
  url,
  locale,
  isAdmin,
  routePrefix,
}: LoadContentPageOptions): Promise<ContentPageLoadResult> {
  if (!slug) return { kind: "notFound" }

  const i18n = createTranslator(locale)
  const dateLocale = localeToDateLocale(i18n.locale)
  const previewToken = url.searchParams.get("preview")
  const resolved = await resolveSlug(slug)

  if (resolved?.isAlias) {
    const redirectUrl = previewToken
      ? `${routePrefix}/${resolved.canonicalSlug}?preview=${previewToken}`
      : `${routePrefix}/${resolved.canonicalSlug}`
    return { kind: "redirect", location: redirectUrl }
  }

  let item = await getPublishedBySlug(slug)
  let isPreview = false

  const tryPrivateCandidate = async (targetSlug: string) => {
    const candidate = await getBySlugAnyStatus(targetSlug)
    if (!candidate) return null
    if (isAdmin) {
      isPreview = candidate.status === "draft"
      return candidate
    }
    if (previewToken && verifyPreviewToken(candidate.id, previewToken)) {
      isPreview = true
      return candidate
    }
    return null
  }

  if (!item && resolved) {
    item = await tryPrivateCandidate(resolved.canonicalSlug)
  }
  if (!item) {
    item = await tryPrivateCandidate(slug)
  }
  if (!item) return { kind: "notFound" }

  if (item.status === "draft") isPreview = true

  const isProtected = item.status === "protected"
  const isUnlisted = item.status === "unlisted"
  const unlockCookieName = getUnlockCookieName(item.id)
  let isUnlocked = !isProtected || isAdmin

  if (isProtected && !isUnlocked) {
    const cookieVal = cookies.get(unlockCookieName)?.value
    if (cookieVal && verifyUnlockToken(item.id, cookieVal)) {
      isUnlocked = true
    }
  }

  let passwordError = ""
  if (isProtected && !isUnlocked && request.method === "POST") {
    const formData = await request.formData().catch(() => null)
    const inputPass = formData?.get("post_password")?.toString()?.trim()
    if (inputPass && item.passwordHash) {
      const ok = await verifyPostPassword(inputPass, item.passwordHash)
      if (ok) {
        const token = createUnlockToken(item.id)
        cookies.set(unlockCookieName, token, {
          path: "/",
          httpOnly: true,
          sameSite: "lax",
          maxAge: 24 * 60 * 60,
        })
        return { kind: "redirect", location: url.pathname }
      }
      passwordError = "Incorrect password. Please try again."
    } else if (!inputPass) {
      passwordError = "Please enter the password."
    }
  }

  const canonicalSlug = item.slug
  const translations = await listTranslations(item.id)
  const primaryLocale = item.primaryLanguage || "vi"

  const availableLocales = [primaryLocale]
  const renderedTranslations: Record<string, RenderedContentTranslation> = {
    [primaryLocale]: {
      title: item.title,
      summary: item.summary,
      bodyHtml: item.body ? await renderMarkdown(item.body) : "",
      rawQuote: getQuoteExcerpt(item.body) || item.summary || "",
      seoTitle: item.seoTitle,
      seoDescription: item.seoDescription,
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
        rawQuote: getQuoteExcerpt(tr.body) || tr.summary || "",
        seoTitle: tr.seoTitle,
        seoDescription: tr.seoDescription,
      }
    }
  }

  const rawAllowed = item.allowedLanguages?.length ? item.allowedLanguages : ["vi", "en", "zh"]
  const allowed = Array.from(new Set([...availableLocales, ...rawAllowed]))
  const requestedLang = url.searchParams.get("lang") || i18n.locale || primaryLocale

  let activeLocale = primaryLocale
  if (availableLocales.includes(requestedLang)) {
    activeLocale = requestedLang
  } else if (allowed.includes(requestedLang)) {
    const customFallback = item.languageFallbacks?.[requestedLang]
    if (customFallback && availableLocales.includes(customFallback)) {
      activeLocale = customFallback
    } else if (availableLocales.includes("en") && requestedLang !== "en") {
      activeLocale = "en"
    } else {
      activeLocale = primaryLocale
    }
  }

  const activeContent = renderedTranslations[activeLocale] ?? renderedTranslations[primaryLocale]
  const gallery = item.type === "image" ? await listContentMedia(item.id) : []
  const galleryImages = gallery.map((m) => ({
    src: m.cdnUrl,
    msrc: m.previewUrl,
    width: m.width,
    height: m.height,
    alt: m.filename,
  }))
  const showCover = item.type !== "image" && item.type !== "quote"
  const coverAsset = showCover ? await getMediaAssetForCover(item.coverMediaAssetId) : null
  const videoEmbed =
    item.type === "video" && item.externalUrl ? parseVideoEmbed(item.externalUrl) : null

  const activeTitle = activeContent.title || item.title
  const pageTitle = activeContent.seoTitle?.trim() || activeTitle
  const description =
    activeContent.seoDescription?.trim() ||
    activeContent.summary ||
    (item.type === "quote" ? getQuoteExcerpt(item.body) : getBodyExcerpt(item.body, 160)) ||
    undefined

  let resolvedOgImage = coverAsset?.cdnUrl
  if (!resolvedOgImage && item.type === "image" && galleryImages.length > 0) {
    resolvedOgImage = galleryImages[0].src
  }
  if (
    !resolvedOgImage &&
    item.type === "video" &&
    videoEmbed?.kind === "youtube" &&
    item.externalUrl
  ) {
    const ytId = item.externalUrl.match(
      /(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/))([\w-]+)/,
    )?.[1]
    if (ytId) resolvedOgImage = `https://img.youtube.com/vi/${ytId}/hqdefault.jpg`
  }
  if (!resolvedOgImage) {
    resolvedOgImage = `/og/posts/${canonicalSlug}.png`
  }

  const siteUrl = (process.env.APP_URL ?? url.origin).replace(/\/$/, "")
  const canonicalUrl = `${siteUrl}${routePrefix}/${canonicalSlug}`
  const postOgAbsolute = new URL(resolvedOgImage, siteUrl).href

  const jsonLd =
    item.type === "quote"
      ? {
          "@context": "https://schema.org",
          "@type": "Quotation",
          text: activeContent.rawQuote,
          author: activeTitle ? { "@type": "Person", name: activeTitle } : undefined,
          url: canonicalUrl,
          datePublished: item.publishedAt ? new Date(item.publishedAt).toISOString() : undefined,
        }
      : {
          "@context": "https://schema.org",
          "@type": item.type === "article" ? "Article" : "BlogPosting",
          headline: activeTitle,
          description,
          url: canonicalUrl,
          image: postOgAbsolute,
          datePublished: item.publishedAt ? new Date(item.publishedAt).toISOString() : undefined,
          dateModified: item.updatedAt ? new Date(item.updatedAt).toISOString() : undefined,
          author: {
            "@type": "Person",
            name: "Brian Cao (Cao Hồng Anh)",
            url: siteUrl,
          },
          publisher: {
            "@type": "Person",
            name: "Brian Cao",
            url: siteUrl,
          },
          mainEntityOfPage: {
            "@type": "WebPage",
            "@id": canonicalUrl,
          },
          keywords: item.tagNames.join(", "),
        }

  const formattedDate = item.publishedAt
    ? new Date(item.publishedAt).toLocaleDateString(dateLocale, {
        year: "numeric",
        month: "long",
        day: "numeric",
      })
    : null

  return {
    kind: "ready",
    item,
    canonicalSlug,
    isPreview,
    isProtected,
    isUnlisted,
    isUnlocked,
    passwordError,
    primaryLocale,
    activeLocale,
    availableLocales,
    renderedTranslations,
    activeContent,
    coverAsset,
    galleryImages,
    videoEmbed,
    activeTitle,
    pageTitle,
    description,
    resolvedOgImage,
    ogImageWidth: coverAsset?.width ?? 1200,
    ogImageHeight: coverAsset?.height ?? 630,
    formattedDate,
    siteUrl,
    canonicalUrl,
    jsonLd,
  }
}
