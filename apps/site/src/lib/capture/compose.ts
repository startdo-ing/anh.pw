/**
 * Turns what a share sheet, the bookmarklet or the capture form hands over
 * into the text of a note. Pure: used by the capture page (to show exactly
 * what will be saved) and by the server (to build what is saved).
 */
import {
  cleanHttpUrl,
  cleanText,
  extractUrls,
  INBOX_MAX_TEXT,
  INBOX_MAX_TITLE,
  type InboxSourceKind,
  oneLine,
} from "../inbox/model"
import { formatLinkDetailsBlock, sanitizeLinkImageUrl } from "../notes/linkDetails"

export interface CaptureInput {
  /** Page title or subject. */
  title: string
  /** The page address, when there is one. */
  url: string | null
  /** Shared or selected text. */
  text: string
  /** A line the owner added on the capture page. */
  note: string
  /** `share` for the share sheet, `clipper` for the bookmarklet. */
  via: Extract<InboxSourceKind, "share" | "clipper">
}

export const CAPTURE_MAX_NOTE = 2_000
export const CAPTURE_MAX_SELECTION = 8_000

/** First value of a parameter, without the broken character a cut-off encoded value ends in. */
function firstValue(params: URLSearchParams, name: string): string {
  return (params.get(name) ?? "").replace(/\uFFFD+$/u, "")
}

/**
 * Reads `/notes/capture?title=…&text=…&url=…&via=…`.
 *
 * Android share sheets often put the address inside `text` and leave `url`
 * empty; in that case the first address in the text is used and removed from it.
 * Only http(s) addresses are kept. Everything is capped.
 */
export function parseCaptureParams(input: string | URLSearchParams): CaptureInput {
  const params =
    typeof input === "string"
      ? new URLSearchParams(input.startsWith("?") ? input.slice(1) : input)
      : input

  let text = cleanText(firstValue(params, "text"), CAPTURE_MAX_SELECTION)
  let url = cleanHttpUrl(firstValue(params, "url"))
  if (!url) {
    const found = extractUrls(text, 1)[0] ?? null
    if (found) {
      url = found
      const raw = text.match(/https?:\/\/[^\s<>()[\]"'`]+/i)?.[0] ?? ""
      const without = text
        .replace(raw, " ")
        .replace(/[ \t]{2,}/g, " ")
        .trim()
      // The address was the whole text, or the text only repeats it.
      text = without.replace(/^[\s:–—-]+|[\s:–—-]+$/g, "")
    }
  }

  let title = oneLine(firstValue(params, "title"), INBOX_MAX_TITLE)
  // Some apps share the title as the text as well.
  if (title && text === title) text = ""
  if (title && url && title === url) title = ""

  return {
    title,
    url,
    text,
    note: cleanText(firstValue(params, "note"), CAPTURE_MAX_NOTE),
    via: firstValue(params, "via") === "clipper" ? "clipper" : "share",
  }
}

/** True when there is nothing to save. */
export function isEmptyCapture(input: Pick<CaptureInput, "title" | "url" | "text" | "note">) {
  return !input.title && !input.url && !input.text && !input.note
}

function escapeLinkLabel(label: string): string {
  return label.replace(/[[\]\\<]/g, (char) => `\\${char}`)
}

function quoteBlock(text: string): string {
  return text
    .split("\n")
    .map((line) => (line.trim() ? `> ${line}` : ">"))
    .join("\n")
}

export interface CaptureLinkMeta {
  title?: string | null
  description?: string | null
  /** An http(s) address or a same-origin path. */
  image?: string | null
}

/**
 * The note text for a capture. Layout, top to bottom: the owner's line, the
 * link (with its preview card when metadata was fetched), the quoted selection.
 */
export function composeCaptureContent(
  input: Pick<CaptureInput, "title" | "url" | "text" | "note">,
  meta: CaptureLinkMeta = {},
): string {
  const note = cleanText(input.note, CAPTURE_MAX_NOTE)
  const text = cleanText(input.text, CAPTURE_MAX_SELECTION)
  const url = cleanHttpUrl(input.url)
  const title = oneLine(input.title, INBOX_MAX_TITLE) || oneLine(meta.title, INBOX_MAX_TITLE)
  const parts: string[] = []

  if (note) parts.push(note)

  if (url) {
    const label = escapeLinkLabel(title || url)
    const description = oneLine(meta.description, 400)
    const image = sanitizeLinkImageUrl(meta.image ?? null)
    const lines = [`[${label}](${url.replace(/\)/g, "%29")})`]
    // The block header cannot hold a "]"; such an address keeps the plain link.
    if ((title || description || image) && !url.includes("]")) {
      lines.push(
        formatLinkDetailsBlock({
          url,
          title: title || null,
          description: description || null,
          image,
        }),
      )
    }
    parts.push(lines.join("\n"))
    if (text) parts.push(quoteBlock(text))
  } else {
    if (title) parts.push(`**${title.replace(/\*/g, "")}**`)
    if (text) parts.push(text)
  }

  return parts.join("\n\n").slice(0, INBOX_MAX_TEXT).trim()
}
