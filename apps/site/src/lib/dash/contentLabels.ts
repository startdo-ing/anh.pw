/** Labels, badge classes and icons for content types and statuses in the console. */
import type { ContentStatus, ContentType } from "../models/content"
import type { DashIconName } from "./icons"

export const CONTENT_TYPE_LABEL: Record<ContentType, string> = {
  post: "Post",
  article: "Article",
  image: "Image",
  link: "Link",
  code: "Code",
  video: "Video",
  quote: "Quote",
}

export const CONTENT_TYPE_ICON: Record<ContentType, DashIconName> = {
  post: "posts",
  article: "pages",
  image: "media",
  link: "link",
  code: "code",
  video: "video",
  quote: "quote",
}

/** "published" is the legacy spelling of "public". */
export function normalizeStatus(status: ContentStatus): Exclude<ContentStatus, "published"> {
  return status === "published" ? "public" : status
}

export const CONTENT_STATUS_LABEL: Record<Exclude<ContentStatus, "published">, string> = {
  public: "Public",
  scheduled: "Scheduled",
  draft: "Draft",
  unlisted: "Unlisted",
  protected: "Protected",
}

export function contentStatusLabel(status: ContentStatus): string {
  return CONTENT_STATUS_LABEL[normalizeStatus(status)]
}

/** Class from global.css (`.badge--public`, `.badge--draft`, …). */
export function contentStatusBadgeClass(status: ContentStatus): string {
  return `badge--${normalizeStatus(status)}`
}

export function isLive(status: ContentStatus): boolean {
  return status === "public" || status === "published"
}
