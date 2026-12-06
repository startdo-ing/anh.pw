import { Marked, type Tokens } from "marked"
import { type BundledLanguage, codeToHtml } from "shiki"

type CodeToken = Tokens.Code & { highlighted?: string }

const THEMES = { light: "github-light", dark: "github-dark" } as const

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
}

function fallbackCodeHtml(text: string, lang?: string): string {
  const classAttr = lang ? ` class="language-${escapeHtml(lang)}"` : ""
  return `<pre><code${classAttr}>${escapeHtml(text)}</code></pre>\n`
}

async function highlightCode(text: string, lang?: string): Promise<string> {
  const language = (lang?.trim() || "text") as BundledLanguage
  try {
    return await codeToHtml(text, {
      lang: language,
      themes: THEMES,
    })
  } catch {
    try {
      return await codeToHtml(text, {
        lang: "text",
        themes: THEMES,
      })
    } catch {
      return fallbackCodeHtml(text, lang)
    }
  }
}

const marked = new Marked({
  async: true,
  gfm: true,
  breaks: false,
})

marked.use({
  async: true,
  async walkTokens(token) {
    if (token.type !== "code") return
    const code = token as CodeToken
    code.highlighted = await highlightCode(code.text, code.lang)
  },
  renderer: {
    code({ text, lang, highlighted }: CodeToken) {
      return highlighted ?? fallbackCodeHtml(text, lang)
    },
  },
})

import { transformMarkdownEmbeds } from "./embeds"
import { applyImageSizesToHtml, escapeImageSizePipes } from "./imageSize"
import { enrichRenderedLinksHtml, parseAndStripLinkDetails } from "./notes/linkDetails"

/** Render Markdown to HTML with Shiki dual-theme code highlighting, embeds, and hidden link details metadata. */
export async function renderMarkdown(source: string): Promise<string> {
  if (!source.trim()) return ""
  const { cleanedMarkdown, detailsList } = parseAndStripLinkDetails(source)
  if (!cleanedMarkdown.trim()) return ""
  const preprocessed = transformMarkdownEmbeds(cleanedMarkdown)
  const html = await marked.parse(escapeImageSizePipes(preprocessed))
  const htmlStr = typeof html === "string" ? html : String(html)
  return applyImageSizesToHtml(enrichRenderedLinksHtml(htmlStr, detailsList))
}
