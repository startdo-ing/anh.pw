import { createPreviewToken } from "../auth/preview"
import { CONTENT_TYPES, isContentType } from "../contentTypes"
import type { ContentItem, ContentTranslation } from "../models/content"

export { CONTENT_TYPES, isContentType }

export function appBaseUrl(): string {
  return (process.env.APP_URL ?? "http://localhost:3512").replace(/\/$/, "")
}

export function contentPublicUrl(slug: string): string {
  return `${appBaseUrl()}/posts/${slug}`
}

export function contentPreviewUrl(item: ContentItem): string | null {
  const isPublic = item.status === "public" || item.status === "published"
  if (isPublic) return null
  return `${contentPublicUrl(item.slug)}?preview=${createPreviewToken(item.id)}`
}

export function serializeTranslation(tr: ContentTranslation) {
  return {
    locale: tr.locale,
    title: tr.title,
    summary: tr.summary,
    body: tr.body,
    seoTitle: tr.seoTitle,
    seoDescription: tr.seoDescription,
    createdAt: tr.createdAt.toISOString(),
    updatedAt: tr.updatedAt.toISOString(),
  }
}

export function serializeContent(item: ContentItem, translations?: ContentTranslation[]) {
  return {
    id: item.id,
    type: item.type,
    slug: item.slug,
    title: item.title,
    summary: item.summary,
    body: item.body,
    seoTitle: item.seoTitle,
    seoDescription: item.seoDescription,
    externalUrl: item.externalUrl,
    coverMediaAssetId: item.coverMediaAssetId,
    status: item.status,
    publishedAt: item.publishedAt?.toISOString() ?? null,
    scheduledAt: item.scheduledAt?.toISOString() ?? null,
    posseChannels: item.posseChannels,
    primaryLanguage: item.primaryLanguage ?? "vi",
    allowedLanguages: item.allowedLanguages ?? ["vi", "en", "zh"],
    languageFallbacks: item.languageFallbacks ?? {},
    translations: translations ? translations.map(serializeTranslation) : undefined,
    createdAt: item.createdAt.toISOString(),
    updatedAt: item.updatedAt.toISOString(),
    tagNames: item.tagNames,
    url: contentPublicUrl(item.slug),
    previewUrl: contentPreviewUrl(item),
  }
}

/** Generous body for agent search; truncate only very long articles. */
const AGENT_SEARCH_BODY_MAX = 12_000

export function serializeAgentSearchHit(item: ContentItem) {
  const fullLength = item.body.length
  const truncated = fullLength > AGENT_SEARCH_BODY_MAX
  const body = truncated ? item.body.slice(0, AGENT_SEARCH_BODY_MAX) : item.body

  return {
    id: item.id,
    type: item.type,
    slug: item.slug,
    title: item.title,
    summary: item.summary,
    body,
    bodyTruncated: truncated,
    bodyLength: fullLength,
    externalUrl: item.externalUrl,
    status: item.status,
    primaryLanguage: item.primaryLanguage ?? "vi",
    allowedLanguages: item.allowedLanguages ?? ["vi", "en", "zh"],
    tagNames: item.tagNames,
    publishedAt: item.publishedAt?.toISOString() ?? null,
    scheduledAt: item.scheduledAt?.toISOString() ?? null,
    createdAt: item.createdAt.toISOString(),
    updatedAt: item.updatedAt.toISOString(),
    url: contentPublicUrl(item.slug),
    previewUrl: contentPreviewUrl(item),
  }
}

export function asStringArray(value: unknown): string[] | undefined {
  if (value === undefined) return undefined
  if (!Array.isArray(value)) return undefined
  return value.map((v) => String(v).trim()).filter(Boolean)
}
