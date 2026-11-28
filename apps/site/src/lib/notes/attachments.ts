import type { MemoMetadata } from "../models/memos"

export type AttachmentCategory = "media" | "audio" | "documents"
export type AttachmentFilter = "all" | AttachmentCategory | "unused"

export interface NoteAttachmentItem {
  id: string
  assetId: string | null
  filename: string
  url: string
  thumbnailUrl: string | null
  mime: string
  extLabel: string
  size: number | null
  width: number | null
  height: number | null
  category: AttachmentCategory
  isUnused: boolean
  memoId: string | null
  memoSpace: string | null
  memoSnippet: string | null
  createdAt: string
}

export interface AttachmentsCounts {
  all: number
  media: number
  audio: number
  documents: number
  unused: number
}

export interface AttachmentsResponse {
  ok: boolean
  items: NoteAttachmentItem[]
  counts: AttachmentsCounts
}

const IMAGE_EXTS = new Set([
  "png",
  "jpg",
  "jpeg",
  "gif",
  "webp",
  "avif",
  "svg",
  "bmp",
  "ico",
  "heic",
])

const VIDEO_EXTS = new Set(["mp4", "webm", "mov", "m4v", "ogv"])
const AUDIO_EXTS = new Set(["mp3", "wav", "ogg", "m4a", "flac", "aac", "opus"])
const DOCUMENT_EXTS = new Set([
  "pdf",
  "doc",
  "docx",
  "xls",
  "xlsx",
  "ppt",
  "pptx",
  "txt",
  "csv",
  "md",
  "zip",
  "tar",
  "gz",
  "json",
])

const KNOWN_ATTACHMENT_EXTS = new Set([
  ...IMAGE_EXTS,
  ...VIDEO_EXTS,
  ...AUDIO_EXTS,
  ...DOCUMENT_EXTS,
])

/** Extract lowercase file extension (without dot) from a filename or URL. */
export function extractFileExtension(filenameOrUrl: string): string {
  const clean = filenameOrUrl.split(/[?#]/)[0] ?? ""
  const lastSegment = clean.split("/").pop() ?? clean
  const dotIdx = lastSegment.lastIndexOf(".")
  if (dotIdx <= 0 || dotIdx === lastSegment.length - 1) return ""
  return lastSegment.slice(dotIdx + 1).toLowerCase()
}

/** Derive a readable filename from a URL or fallback string. */
export function filenameFromUrl(url: string, fallback = "attachment"): string {
  const clean = url.split(/[?#]/)[0] ?? ""
  const segment = clean.split("/").pop() ?? ""
  if (!segment) return fallback
  try {
    return decodeURIComponent(segment) || fallback
  } catch {
    return segment || fallback
  }
}

/** Classify an attachment into Media (image/video), Audio, or Documents. */
export function classifyAttachmentCategory(
  filenameOrUrl: string,
  mime?: string | null,
): AttachmentCategory {
  const normalizedMime = mime?.toLowerCase().trim() ?? ""
  if (normalizedMime.startsWith("image/") || normalizedMime.startsWith("video/")) {
    return "media"
  }
  if (normalizedMime.startsWith("audio/")) {
    return "audio"
  }
  if (normalizedMime) {
    return "documents"
  }

  const ext = extractFileExtension(filenameOrUrl)
  if (IMAGE_EXTS.has(ext) || VIDEO_EXTS.has(ext)) return "media"
  if (AUDIO_EXTS.has(ext)) return "audio"
  return "documents"
}

/** Format an uppercase short file format label such as PNG, MP3, or PDF. */
export function formatAttachmentExtLabel(filenameOrUrl: string, mime?: string | null): string {
  const ext = extractFileExtension(filenameOrUrl)
  if (ext) return ext.toUpperCase()
  const sub = mime?.split("/")[1]?.split(";")[0]?.trim()
  if (sub) {
    if (sub === "svg+xml") return "SVG"
    return sub.toUpperCase()
  }
  return "FILE"
}

function isAttachmentLinkUrl(url: string): boolean {
  if (!url || url.startsWith("data:")) return false
  if (url.includes("/media/")) return true
  const ext = extractFileExtension(url)
  return KNOWN_ATTACHMENT_EXTS.has(ext)
}

export interface ExtractedAttachmentRef {
  url: string
  filename: string
  mime?: string
}

/** Extract embedded images, media tags, attachment links, and metadata attachments from a memo. */
export function extractMemoAttachmentRefs(
  content: string,
  metadata?: MemoMetadata | null,
): ExtractedAttachmentRef[] {
  const byUrl = new Map<string, ExtractedAttachmentRef>()

  const addRef = (rawUrl: string, rawFilename?: string, mime?: string) => {
    const url = rawUrl.trim()
    if (!url || url.startsWith("Uploading ") || url.startsWith("#")) return
    if (byUrl.has(url)) return
    const fallbackName = filenameFromUrl(url)
    const filename = rawFilename?.trim() ? rawFilename.trim() : fallbackName
    byUrl.set(url, { url, filename, mime })
  }

  if (content) {
    // Strip fenced code blocks so example markdown inside code is ignored
    const stripped = content.replace(/```[\s\S]*?```/g, "")

    // 1. Markdown images: ![alt](url)
    const mdImageRe = /!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g
    for (const m of stripped.matchAll(mdImageRe)) {
      const alt = m[1]
      const url = m[2]
      if (url && !alt?.startsWith("Uploading ")) {
        addRef(url, alt && alt !== "image" ? alt : undefined)
      }
    }

    // 2. Markdown attachment links: [label](url) for known file extensions or /media/ paths
    const mdLinkRe = /(?<!!)\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g
    for (const m of stripped.matchAll(mdLinkRe)) {
      const label = m[1]
      const url = m[2]
      if (url && isAttachmentLinkUrl(url)) {
        addRef(url, label)
      }
    }

    // 3. HTML media tags: <img src="...">, <video src="...">, <audio src="...">
    const htmlMediaRe = /<(?:img|video|audio|source)\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/gi
    for (const m of stripped.matchAll(htmlMediaRe)) {
      if (m[1]) addRef(m[1])
    }
  }

  // 4. Optional metadata.attachments entries
  const metaAttachments = Array.isArray(metadata?.attachments) ? metadata.attachments : []
  for (const entry of metaAttachments) {
    if (typeof entry === "string") {
      addRef(entry)
    } else if (entry && typeof entry === "object") {
      const rec = entry as Record<string, unknown>
      const url =
        (typeof rec.cdnUrl === "string" && rec.cdnUrl) ||
        (typeof rec.url === "string" && rec.url) ||
        ""
      const filename = typeof rec.filename === "string" ? rec.filename : undefined
      const mime = typeof rec.mime === "string" ? rec.mime : undefined
      if (url) addRef(url, filename, mime)
    }
  }

  return Array.from(byUrl.values())
}

/** Produce a clean single-line plain-text preview from memo markdown for Calendar cells & cards. */
export function stripMarkdownForPreview(content: string, maxLength = 120): string {
  if (!content) return ""
  const text = content
    .replace(/```[\s\S]*?```/g, " [code] ")
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, (_, alt) => (alt ? `[${alt}]` : "[image]"))
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^\s*[-*+]\s+\[[ xX]\]\s+/gm, "")
    .replace(/^\s*[-*+]\s+/gm, "")
    .replace(/^\s*>\s+/gm, "")
    .replace(/[*_`~]/g, "")
    .replace(/\s+/g, " ")
    .trim()

  if (text.length <= maxLength) return text
  return `${text.slice(0, maxLength - 1).trimEnd()}…`
}
