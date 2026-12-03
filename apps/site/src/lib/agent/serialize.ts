import { createPreviewToken } from "../auth/preview"
import { CONTENT_TYPES, isContentType } from "../contentTypes"
import type { ContentItem, ContentTranslation } from "../models/content"
import type { ContentMediaItem } from "../models/contentMedia"
import type { MemoItem } from "../models/memos"
import type { SlugAlias } from "../models/slug"
import {
  DEFAULT_NOTES_TIMEZONE,
  resolveMemoTaskSummary,
  sanitizeCustomMetadata,
  sanitizeGeoMetadata,
  sanitizeTaskMetadata,
} from "../notes/metadata"
import { extractMemoTasks } from "../notes/taskList"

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

export function serializeContent(
  item: ContentItem,
  translations?: ContentTranslation[],
  extras?: {
    media?: ContentMediaItem[]
    aliases?: SlugAlias[]
    cover?: ContentMediaItem | null
  },
) {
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
    ...(extras?.cover !== undefined ? { cover: extras.cover } : {}),
    ...(extras?.media !== undefined
      ? {
          mediaIds: extras.media.map((m) => m.id),
          media: extras.media,
        }
      : {}),
    status: item.status,
    hasPassword: Boolean(item.passwordHash),
    publishedAt: item.publishedAt?.toISOString() ?? null,
    scheduledAt: item.scheduledAt?.toISOString() ?? null,
    posseChannels: item.posseChannels,
    primaryLanguage: item.primaryLanguage ?? "vi",
    allowedLanguages: item.allowedLanguages ?? ["vi", "en", "zh"],
    languageFallbacks: item.languageFallbacks ?? {},
    translations: translations ? translations.map(serializeTranslation) : undefined,
    ...(extras?.aliases !== undefined
      ? {
          aliases: extras.aliases.map((a) => ({
            id: a.id,
            slug: a.slug,
            createdAt: a.createdAt.toISOString(),
          })),
        }
      : {}),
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
    hasPassword: Boolean(item.passwordHash),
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

export function serializeMemo(memo: MemoItem, origin = appBaseUrl()) {
  const base = origin.replace(/\/$/, "")
  const meta = (memo.metadata || {}) as {
    tags?: string[]
    links?: Array<{
      url: string
      title?: string
      description?: string
      image?: string
      icon?: string
    }>
    attachments?: unknown[]
    [key: string]: unknown
  }
  const tasks = extractMemoTasks(memo.content)
  const completedTasks = tasks.filter((t) => t.completed).length
  const taskMeta = sanitizeTaskMetadata(meta.task) ?? null
  const geo = sanitizeGeoMetadata(meta.geo) ?? null
  const customMeta = sanitizeCustomMetadata(meta.custom) ?? null
  const resolvedTask = resolveMemoTaskSummary(memo, { timeZone: DEFAULT_NOTES_TIMEZONE })

  return {
    id: memo.id,
    content: memo.content,
    visibility: memo.visibility,
    hasPassword: Boolean(memo.passwordHash),
    isPinned: memo.isPinned,
    isArchived: memo.isArchived,
    space: memo.space,
    tags: Array.isArray(meta.tags) ? meta.tags : [],
    tasks,
    taskSummary: {
      total: tasks.length,
      completed: completedTasks,
      pending: tasks.length - completedTasks,
      isTask: resolvedTask.isTask,
      status: resolvedTask.status,
      isCompleted: resolvedTask.isCompleted,
      isOverdue: resolvedTask.isOverdue,
      bucket: resolvedTask.bucket,
      dueAt: resolvedTask.dueAt,
      priority: resolvedTask.priority,
    },
    taskMeta,
    geo,
    customMeta,
    metadata: memo.metadata ?? null,
    url: memo.visibility !== "private" ? `${base}/notes/${memo.id}` : null,
    dashUrl: `${base}/notes?note=${memo.id}`,
    createdAt: memo.createdAt.toISOString(),
    updatedAt: memo.updatedAt.toISOString(),
  }
}

export function asStringArray(value: unknown): string[] | undefined {
  if (value === undefined) return undefined
  if (!Array.isArray(value)) return undefined
  return value.map((v) => String(v).trim()).filter(Boolean)
}
