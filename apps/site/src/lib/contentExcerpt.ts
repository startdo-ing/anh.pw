const QUOTE_EXCERPT_MAX_CHARS = 200
const QUOTE_EXCERPT_MAX_LINES = 3

/** Strip common markdown inline/block syntax for plain-text previews. */
export function stripMarkdown(text: string): string {
  return text
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^>\s?/gm, "")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/_([^_]+)_/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .trim()
}

/** First N lines of quote body, capped at maxChars. */
export function getQuoteExcerpt(
  body: string,
  maxChars = QUOTE_EXCERPT_MAX_CHARS,
  maxLines = QUOTE_EXCERPT_MAX_LINES,
): string {
  const plain = stripMarkdown(body)
  if (!plain) return ""

  const lines = plain
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, maxLines)

  const excerpt = lines.join("\n")
  if (excerpt.length <= maxChars) return excerpt

  const truncated = excerpt.slice(0, maxChars).trimEnd()
  return truncated.endsWith("…") ? truncated : `${truncated}…`
}
