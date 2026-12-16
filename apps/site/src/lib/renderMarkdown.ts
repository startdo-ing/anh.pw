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
    if (isMermaidLang(code.lang)) return
    code.highlighted = await highlightCode(code.text, code.lang)
  },
  renderer: {
    code({ text, lang, highlighted }: CodeToken) {
      if (isMermaidLang(lang)) return renderMermaidBlock(text)
      return highlighted ?? fallbackCodeHtml(text, lang)
    },
  },
})

import { finishHtml, prepareMarkdown } from "@startdoing/markdown-editor/render"
import DOMPurify from "isomorphic-dompurify"
import { extractKnowledgeRefMatches } from "./knowledge/refs"
import {
  buildKnowledgeRefHtml,
  KNOWLEDGE_REF_SANITIZE_ATTRS,
  restoreKnowledgeRefPlaceholders,
  substituteKnowledgeRefPlaceholders,
} from "./knowledge/renderRef"
import { FULL_EDITOR_FEATURES, mapLegacyEmbedTags, SITE_EMBED_PROVIDERS } from "./markdown/config"
import { isMermaidLang, renderMermaidBlock } from "./markdown/mermaid"
import type { ResolvedKnowledgeRef } from "./models/knowledgeLinks"

export interface RenderMarkdownOptions {
  viewerIsAdmin?: boolean
  locale?: string
  resolvedRefsMap?: Map<string, ResolvedKnowledgeRef>
}

const RENDER_SANITIZE_CONFIG = {
  ADD_TAGS: ["iframe"],
  ADD_ATTR: [
    "allow",
    "allowfullscreen",
    "frameborder",
    "loading",
    "referrerpolicy",
    "target",
    "rel",
    "style",
    "class",
    "width",
    "height",
    "data-size",
    ...KNOWLEDGE_REF_SANITIZE_ATTRS,
    "data-link-title",
    "data-link-description",
    "data-link-image",
    "data-link-details",
    "data-embed-provider",
    "data-embed-url",
  ],
}

/** Render Markdown to HTML with Shiki dual-theme code highlighting, embeds, knowledge backlink chips, and hidden link details metadata. */
export async function renderMarkdown(
  source: string,
  options: RenderMarkdownOptions = {},
): Promise<string> {
  if (!source.trim()) return ""
  const normalized = mapLegacyEmbedTags(source)
  const prepared = prepareMarkdown(normalized, {
    features: FULL_EDITOR_FEATURES,
    embedProviders: SITE_EMBED_PROVIDERS,
  })
  if (!prepared.markdown.trim()) return ""

  let markdownToParse = prepared.markdown
  let knowledgeTokens = new Map<string, string>()
  const refMatches = extractKnowledgeRefMatches(markdownToParse)

  if (refMatches.length > 0) {
    try {
      const resolvedMap =
        options.resolvedRefsMap ??
        (await (
          await import("./models/knowledgeLinks")
        ).resolveKnowledgeRefsMap(
          refMatches.map((m) => ({ targetType: m.targetType, targetId: m.targetId })),
          { viewerIsAdmin: options.viewerIsAdmin, locale: options.locale },
        ))
      const substituted = substituteKnowledgeRefPlaceholders(markdownToParse, (ref) => {
        const key = `${ref.targetType}:${ref.targetId}`
        const resolved = resolvedMap.get(key) ?? {
          targetType: ref.targetType,
          targetId: ref.targetId,
          status: "removed" as const,
          title: ref.targetType === "memo" ? "Removed note" : "Removed article",
          description: "",
          href: null,
          contentType: null,
          maturity: null,
        }
        return buildKnowledgeRefHtml(resolved, ref.label)
      })
      markdownToParse = substituted.markdown
      knowledgeTokens = substituted.tokens
    } catch (err) {
      console.error("[renderMarkdown] Failed to resolve knowledge refs:", err)
    }
  }

  const html = await marked.parse(markdownToParse)
  const htmlStr = restoreKnowledgeRefPlaceholders(
    typeof html === "string" ? html : String(html),
    knowledgeTokens,
  )
  const finished = finishHtml(htmlStr, prepared)
  return DOMPurify.sanitize(finished, RENDER_SANITIZE_CONFIG).replace(
    /\sallowfullscreen=""/g,
    " allowfullscreen",
  )
}
