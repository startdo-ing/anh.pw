/**
 * What the Inbox shows for one captured note: a title, a short excerpt and the
 * link, images and audio found in it. Pure.
 */
import { deriveMemoTitleAndDescription } from "../knowledge/refs"
import { classifyAttachmentCategory, stripMarkdownForPreview } from "../notes/attachments"
import { parseAndStripLinkDetails, sanitizeLinkImageUrl } from "../notes/linkDetails"
import { extractLinkUrls, hostOfUrl, type InboxSource, readInboxSource } from "./model"

export interface InboxLinkPreview {
  url: string
  host: string
  title: string | null
  description: string | null
  image: string | null
}

export interface InboxAudioPreview {
  url: string
  label: string
}

export interface InboxItemPreview {
  title: string
  excerpt: string
  link: InboxLinkPreview | null
  images: string[]
  audio: InboxAudioPreview[]
  /** Number of checklist lines. */
  checklist: number
}

export const INBOX_EXCERPT_LENGTH = 320
const MAX_IMAGES = 4
const MAX_AUDIO = 2

export function describeInboxContent(
  content: string,
  metadata?: unknown,
  source: InboxSource | null = readInboxSource(metadata),
): InboxItemPreview {
  const { detailsList, cleanedMarkdown } = parseAndStripLinkDetails(content)
  const body = cleanedMarkdown.replace(/```[\s\S]*?```/g, " ")
  const images: string[] = []
  const audio: InboxAudioPreview[] = []
  // Everything written as ![alt](url) is a picture, whatever its address looks like.
  for (const match of body.matchAll(/!\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
    const safe = sanitizeLinkImageUrl(match[1])
    if (safe && !images.includes(safe) && images.length < MAX_IMAGES) images.push(safe)
  }
  for (const match of body.matchAll(/(?<!!)\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
    const safe = sanitizeLinkImageUrl(match[2])
    // Recordings made in a browser are WebM, which reads as video by its extension alone.
    const isAudio =
      safe !== null &&
      (classifyAttachmentCategory(safe) === "audio" ||
        (/\.(?:webm|mp4|ogg)(?:[?#]|$)/i.test(safe) &&
          (/audio|recording|voice|ghi âm/i.test(match[1]) || /voice-[^/]*$/i.test(safe))))
    if (!safe || !isAudio) continue
    if (audio.length < MAX_AUDIO && !audio.some((clip) => clip.url === safe)) {
      audio.push({ url: safe, label: match[1].slice(0, 80) })
    }
  }

  const url = source?.url ?? extractLinkUrls(content, 1)[0] ?? null
  let link: InboxLinkPreview | null = null
  if (url) {
    const details = detailsList.find((entry) => entry.url === url) ?? detailsList[0] ?? null
    link = {
      url,
      host: hostOfUrl(url),
      title: details?.title ?? source?.title ?? null,
      description: details?.description ?? null,
      image: sanitizeLinkImageUrl(details?.image ?? null),
    }
  }

  const derived = deriveMemoTitleAndDescription(cleanedMarkdown)
  const excerpt = stripMarkdownForPreview(content, INBOX_EXCERPT_LENGTH)
  return {
    title: derived.title,
    excerpt,
    link,
    images,
    audio,
    checklist: (content.match(/^[ \t]*[-*+][ \t]+\[[ xX]\][ \t]+\S/gm) ?? []).length,
  }
}
