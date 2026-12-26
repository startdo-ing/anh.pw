/**
 * Limits on what the Markdown renderer accepts. Cards are also rendered on the
 * server, where building a document out of thousands of nested elements takes
 * seconds, and 3 KB of `>` in a captured mail is enough to ask for that. A note
 * over a limit throws here, and its caller shows the plain text instead.
 */
import type { Token } from "marked"

/** Markdown nesting (quotes, lists, emphasis) plus HTML tags written in the note. */
const MAX_NESTING = 300
/** Emphasis marks in one paragraph: matching them up takes quadratic time. */
const MAX_PARAGRAPH_MARKS = 2_000

export class NoteTooComplexError extends Error {
  constructor() {
    super("This note is too deeply nested to format.")
    this.name = "NoteTooComplexError"
  }
}

/** Marked `preprocess` hook: runs on the source, before anything is parsed. */
export function assertRenderableSource(markdown: string): string {
  for (const paragraph of markdown.split(/\n[ \t]*\n/)) {
    if (paragraph.length <= MAX_PARAGRAPH_MARKS) continue
    let marks = 0
    for (let i = 0; i < paragraph.length; i += 1) {
      const code = paragraph.charCodeAt(i)
      // * _ ~ [ `
      if (code === 42 || code === 95 || code === 126 || code === 91 || code === 96) marks += 1
    }
    if (marks > MAX_PARAGRAPH_MARKS) throw new NoteTooComplexError()
  }
  return markdown
}

/**
 * Marked `processAllTokens` hook. Which HTML tags get closed is not worth
 * guessing, so every opening tag counts as a level; code blocks are other
 * tokens and never count.
 */
export function assertShallowTokens<T extends Token[]>(tokens: T): T {
  let htmlTags = 0
  let deepest = 0
  const stack: { tokens: readonly Token[]; depth: number }[] = [{ tokens, depth: 1 }]
  for (let level = stack.pop(); level; level = stack.pop()) {
    deepest = Math.max(deepest, level.depth)
    for (const token of level.tokens) {
      if (token.type === "html") htmlTags += token.raw.match(/<[a-z]/gi)?.length ?? 0
      const depth = level.depth + 1
      if ("tokens" in token && token.tokens) stack.push({ tokens: token.tokens, depth })
      if (token.type === "list") stack.push({ tokens: token.items, depth })
      if (token.type === "table") {
        for (const row of [token.header, ...token.rows]) {
          for (const cell of row) stack.push({ tokens: cell.tokens, depth })
        }
      }
    }
    if (deepest + htmlTags > MAX_NESTING) throw new NoteTooComplexError()
  }
  return tokens
}

export const renderLimitHooks = {
  preprocess: assertRenderableSource,
  processAllTokens: assertShallowTokens,
}
