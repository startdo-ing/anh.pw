/**
 * HTML mail → readable plain text. Pure and dependency-free. Scripts, styles
 * and every tag are removed; headings and list items keep a light markdown shape.
 * The result is text for a note, which is sanitised again when it is rendered.
 * The input is hostile: every step is linear in its length (see `../htmlScan.ts`).
 */
import { firstElement, replaceElements, replaceTags, stripComments } from "../htmlScan"

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "–",
  mdash: "—",
  hellip: "…",
  lsquo: "‘",
  rsquo: "’",
  ldquo: "“",
  rdquo: "”",
  copy: "©",
  reg: "®",
  trade: "™",
  bull: "•",
  middot: "·",
  laquo: "«",
  raquo: "»",
  euro: "€",
  deg: "°",
}

export function decodeHtmlEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z][a-z0-9]{1,10});/gi, (all, body: string) => {
    if (body[0] === "#") {
      const code =
        body[1] === "x" || body[1] === "X"
          ? Number.parseInt(body.slice(2), 16)
          : Number.parseInt(body.slice(1), 10)
      if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff) return ""
      // Control characters never come back in through an entity.
      if (code < 32 && code !== 10 && code !== 9) return ""
      try {
        return String.fromCodePoint(code)
      } catch {
        return ""
      }
    }
    return NAMED_ENTITIES[body.toLowerCase()] ?? all
  })
}

/** Mail clients cut a message near 100 KB; what follows is not read here either. */
const MAX_HTML_CHARS = 128 * 1024

const HIDDEN_ELEMENTS = [
  "script",
  "style",
  "noscript",
  "template",
  "svg",
  "iframe",
  "head",
  "title",
  "object",
  "embed",
]

export function htmlToPlainText(html: string, maxChars = 12_000): string {
  if (!html) return ""
  const body = (firstElement(html, "body", true) ?? html).slice(0, MAX_HTML_CHARS)
  const visible = replaceElements(stripComments(body), HIDDEN_ELEMENTS, () => " ")
    // An unclosed block of the same kinds swallows the rest.
    .replace(/<(script|style|noscript|template|svg|iframe|object|embed)\b[\s\S]*$/i, " ")
  const withHeadings = replaceElements(
    visible,
    ["h1", "h2", "h3", "h4"],
    (name, inner) => `\n\n${"#".repeat(Number(name[1]))} ${inner.replace(/\s+/g, " ")}\n\n`,
  )
  const stripped = replaceTags(withHeadings, (tag) => {
    if (/^<li\b/i.test(tag)) return "\n- "
    if (/^<br\s*\/?>$/i.test(tag)) return "\n"
    if (/^<\/(?:p|div|section|blockquote|pre|tr|table|article|ul|ol|h[1-6])\s*>$/i.test(tag)) {
      return "\n\n"
    }
    return " "
  })
    // A tag left open at the very end.
    .replace(/<[a-z!/][^>]*$/i, " ")

  const text = decodeHtmlEntities(stripped)
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.replace(/[ \t\u00a0]+/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
  return text.length <= maxChars ? text : `${text.slice(0, maxChars - 1).trimEnd()}…`
}
