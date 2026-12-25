import type { AstroCookies } from "astro"
import {
  createUnlockToken,
  getUnlockCookieName,
  verifyPostPassword,
  verifyUnlockToken,
} from "./auth/postPassword"
import { verifyPreviewToken } from "./auth/preview"
import {
  registerUnlockAttempt,
  retryAfterMinutes,
  unlockCookieOptions,
} from "./auth/unlockThrottle"
import { getBodyExcerpt, parseVideoEmbed, type VideoEmbed } from "./contentDisplay"
import { getQuoteExcerpt } from "./contentExcerpt"
import {
  createTranslator,
  type Locale,
  localeToDateLocale,
  localeToHtmlLang,
  resolveContentLocalization,
} from "./i18n"
import { getBySlugAnyStatus, getPublishedBySlug, listTranslations } from "./models/content"
import { getMediaAssetForCover, listContentMedia } from "./models/contentMedia"

type LoadedContentItem = NonNullable<Awaited<ReturnType<typeof getPublishedBySlug>>>
type LoadedCoverAsset = Awaited<ReturnType<typeof getMediaAssetForCover>>

import { resolveSlug } from "./models/slug"
import { renderMarkdown } from "./renderMarkdown"

export interface RenderedContentTranslation {
  title: string
  summary: string | null
  summaryHtml: string
  bodyHtml: string
  rawBody: string
  rawQuote: string
  seoTitle?: string | null
  seoDescription?: string | null
}

export type ContentPageLoadResult =
  | { kind: "notFound" }
  | {
      kind: "redirect"
      location: string /** false = after a form post (303), true = moved slug (301) */
      permanent: boolean
    }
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
    const redirectParams = new URLSearchParams()
    if (previewToken) redirectParams.set("preview", previewToken)
    const langParam = url.searchParams.get("lang")
    if (langParam) redirectParams.set("lang", langParam)
    const qs = redirectParams.toString()
    const redirectUrl = qs
      ? `${routePrefix}/${resolved.canonicalSlug}?${qs}`
      : `${routePrefix}/${resolved.canonicalSlug}`
    return { kind: "redirect", location: redirectUrl, permanent: true }
  }

  let item = await getPublishedBySlug(slug)
  let isPreview = false

  const tryPrivateCandidate = async (targetSlug: string) => {
    const candidate = await getBySlugAnyStatus(targetSlug)
    if (!candidate) return null
    if (isAdmin) {
      isPreview = candidate.status === "draft" || candidate.status === "scheduled"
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

  if (item.status === "draft" || item.status === "scheduled") isPreview = true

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
      // Throttle before hashing: every guess costs an Argon2id run.
      const attempt = registerUnlockAttempt(request, item.id)
      if (!attempt.allowed) {
        passwordError = i18n.t("post.protectedTooMany", {
          minutes: retryAfterMinutes(attempt.retryAfterMs),
        })
      } else if (await verifyPostPassword(inputPass, item.passwordHash)) {
        attempt.succeeded()
        cookies.set(unlockCookieName, createUnlockToken(item.id), unlockCookieOptions())
        return { kind: "redirect", location: `${url.pathname}${url.search}`, permanent: false }
      } else {
        passwordError = i18n.t("post.protectedIncorrect")
      }
    } else if (!inputPass) {
      passwordError = i18n.t("post.protectedEmpty")
    }
  }

  const canonicalSlug = item.slug
  const translations = await listTranslations(item.id)
  const requestedLang = url.searchParams.get("lang") || i18n.locale || item.primaryLanguage || "vi"
  const loc = resolveContentLocalization(item, translations, requestedLang)
  const { primaryLocale, activeLocale, availableLocales } = loc

  // A locked page must not carry the content at all. Hiding it in the browser is not
  // enough: everything returned here is serialised into the HTML (component props,
  // meta description, JSON-LD), where "view source" shows it without the password.
  // Only the title stays, because the gate displays it.
  const isLocked = isProtected && !isUnlocked

  const renderedTranslations: Record<string, RenderedContentTranslation> = {}
  for (const code of availableLocales) {
    const tr = loc.translationByLocale[code]
    if (!tr) continue
    if (isLocked) {
      renderedTranslations[code] = lockedTranslation(tr.title, tr.seoTitle)
      continue
    }
    renderedTranslations[code] = {
      title: tr.title,
      summary: tr.summary,
      summaryHtml:
        item.type === "quote" && tr.summary
          ? await renderMarkdown(tr.summary, { viewerIsAdmin: isAdmin, locale: code })
          : "",
      bodyHtml: tr.body
        ? await renderMarkdown(tr.body, { viewerIsAdmin: isAdmin, locale: code })
        : "",
      rawBody: tr.body,
      rawQuote: getQuoteExcerpt(tr.body) || "",
      seoTitle: tr.seoTitle,
      seoDescription: tr.seoDescription,
    }
  }

  const fallbackRendered: RenderedContentTranslation =
    renderedTranslations[primaryLocale] ??
    (isLocked
      ? lockedTranslation(item.title, item.seoTitle)
      : {
          title: item.title,
          summary: item.summary,
          summaryHtml: "",
          bodyHtml: "",
          rawBody: item.body,
          rawQuote: "",
          seoTitle: item.seoTitle,
          seoDescription: item.seoDescription,
        })
  const activeContent = renderedTranslations[activeLocale] ?? fallbackRendered
  const gallery = item.type === "image" && !isLocked ? await listContentMedia(item.id) : []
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
    item.type === "video" && item.externalUrl && !isLocked
      ? parseVideoEmbed(item.externalUrl)
      : null

  const activeTitle = activeContent.title || item.title
  const pageTitle = activeContent.seoTitle?.trim() || activeTitle
  const description = isLocked
    ? i18n.t("post.protectedDesc")
    : activeContent.seoDescription?.trim() ||
      activeContent.summary ||
      (item.type === "quote"
        ? activeContent.rawQuote || getQuoteExcerpt(item.body)
        : getBodyExcerpt(loc.activeContent.body || item.body, 160)) ||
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

  const inLanguage = localeToHtmlLang(activeLocale as Locale) ?? activeLocale

  const quoteAuthor =
    item.type === "quote" && activeTitle && activeTitle !== "Quote" ? activeTitle : ""
  const jsonLd =
    item.type === "quote"
      ? {
          "@context": "https://schema.org",
          "@type": "Quotation",
          inLanguage,
          text: activeContent.rawQuote,
          author: quoteAuthor ? { "@type": "Person", name: quoteAuthor } : undefined,
          url: canonicalUrl,
          datePublished: item.publishedAt ? new Date(item.publishedAt).toISOString() : undefined,
        }
      : {
          "@context": "https://schema.org",
          "@type": item.type === "article" ? "Article" : "BlogPosting",
          inLanguage,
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
    // Pages read `item.body`, `item.summary` and `item.externalUrl` directly.
    item: isLocked
      ? { ...item, body: "", summary: null, seoDescription: null, externalUrl: null }
      : item,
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

/** What a locked page may know about one translation: its title, nothing else. */
function lockedTranslation(title: string, seoTitle: string | null): RenderedContentTranslation {
  return {
    title,
    summary: null,
    summaryHtml: "",
    bodyHtml: "",
    rawBody: "",
    rawQuote: "",
    seoTitle,
    seoDescription: null,
  }
}
