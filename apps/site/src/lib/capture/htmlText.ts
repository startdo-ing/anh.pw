/**
 * HTML mail → readable plain text. Pure and dependency-free. Scripts, styles
 * and every tag are removed; headings and list items keep a light markdown shape.
 * The result is text for a note, which is sanitised again when it is rendered.
 */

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

export function htmlToPlainText(html: string, maxChars = 12_000): string {
  if (!html) return ""
  const body = /<body\b[^>]*>([\s\S]*?)(?:<\/body>|$)/i.exec(html)?.[1] ?? html
  const stripped = body
    .slice(0, 400_000)
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(
      /<(script|style|noscript|template|svg|iframe|head|title|object|embed)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,
      " ",
    )
    // An unclosed block of the same kinds swallows the rest.
    .replace(/<(script|style|noscript|template|svg|iframe|object|embed)\b[\s\S]*$/i, " ")
    .replace(/<h([1-4])\b[^>]*>([\s\S]*?)<\/h\1\s*>/gi, (_all, level: string, inner: string) => {
      return `\n\n${"#".repeat(Number(level))} ${inner.replace(/\s+/g, " ")}\n\n`
    })
    .replace(/<li\b[^>]*>/gi, "\n- ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(?:p|div|section|blockquote|pre|tr|table|article|ul|ol|h[1-6])\s*>/gi, "\n\n")
    .replace(/<\/(?:td|th)\s*>/gi, " ")
    .replace(/<[^>]*>/g, " ")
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
