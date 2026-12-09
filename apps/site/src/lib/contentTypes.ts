import type { ContentType } from "./models/content"

export const CONTENT_TYPES: ContentType[] = [
  "post",
  "article",
  "image",
  "link",
  "code",
  "video",
  "quote",
]

export function isContentType(value: string): value is ContentType {
  return (CONTENT_TYPES as string[]).includes(value)
}

export type ContentTypeMeta = {
  value: ContentType
  label: string
  icon: string
  blurb: string
  outcome: string
  usesExternalUrl: boolean
  usesGallery: boolean
  requiresBody: boolean
  requiresSummary: boolean
  bodyLabel: string
  bodyPlaceholder: string
}

export const CONTENT_TYPE_META: ContentTypeMeta[] = [
  {
    value: "post",
    label: "Post",
    icon: "✏️",
    blurb: "Short note on anh.pw",
    outcome: "A short page on anh.pw. Images go inside the text.",
    usesExternalUrl: false,
    usesGallery: false,
    requiresBody: false,
    requiresSummary: false,
    bodyLabel: "Body",
    bodyPlaceholder: "Write a short note…",
  },
  {
    value: "article",
    label: "Article",
    icon: "📰",
    blurb: "Long-form writing (images & code OK)",
    outcome: "A long-form page. Paste images into the text — they stay part of the article.",
    usesExternalUrl: false,
    usesGallery: false,
    requiresBody: true,
    requiresSummary: false,
    bodyLabel: "Article body",
    bodyPlaceholder: "Write your article in Markdown…",
  },
  {
    value: "link",
    label: "Link",
    icon: "🔗",
    blurb: "Bookmark — card opens your note, URL opens the link",
    outcome: "Feed and list open the article; only the URL opens externally. Summary is required.",
    usesExternalUrl: true,
    usesGallery: false,
    requiresBody: false,
    requiresSummary: true,
    bodyLabel: "Your note (optional)",
    bodyPlaceholder: "Why this link matters…",
  },
  {
    value: "image",
    label: "Images",
    icon: "📸",
    blurb: "Photo set — one or more images",
    outcome: "A gallery post. Add 1+ images; caption is optional.",
    usesExternalUrl: false,
    usesGallery: true,
    requiresBody: false,
    requiresSummary: false,
    bodyLabel: "Caption (optional)",
    bodyPlaceholder: "Caption for the gallery…",
  },
  {
    value: "video",
    label: "Video",
    icon: "🎥",
    blurb: "Video URL + optional notes",
    outcome: "Readers get the video link (and embed when possible).",
    usesExternalUrl: true,
    usesGallery: false,
    requiresBody: false,
    requiresSummary: false,
    bodyLabel: "Notes (optional)",
    bodyPlaceholder: "Notes about the video…",
  },
  {
    value: "code",
    label: "Code",
    icon: "💻",
    blurb: "Snippet or technical note",
    outcome: "A code-focused page rendered from Markdown.",
    usesExternalUrl: false,
    usesGallery: false,
    requiresBody: true,
    requiresSummary: false,
    bodyLabel: "Code / notes",
    bodyPlaceholder: "```js\n// your snippet\n```",
  },
  {
    value: "quote",
    label: "Quote",
    icon: "🗨️",
    blurb: "Pull quote with author & optional Markdown note",
    outcome: "Shown as a quote card with attribution and an expandable Markdown description.",
    usesExternalUrl: false,
    usesGallery: false,
    requiresBody: true,
    requiresSummary: false,
    bodyLabel: "Quote content",
    bodyPlaceholder: "The quoted text…",
  },
]

export function getContentTypeMeta(type: ContentType): ContentTypeMeta {
  const found = CONTENT_TYPE_META.find((t) => t.value === type)
  if (found) return found
  const fallback = CONTENT_TYPE_META[0]
  if (!fallback) {
    throw new Error("CONTENT_TYPE_META is empty")
  }
  return fallback
}

export function parseContentType(value: string | null | undefined): ContentType | null {
  if (!value) return null
  return isContentType(value) ? value : null
}
