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

import { finishHtml, prepareMarkdown } from "@startdoing/markdown-editor/render"
import DOMPurify from "isomorphic-dompurify"
import {
  extractKnowledgeRefMatches,
  getMemoMaturityInfo,
  replaceKnowledgeRefs,
} from "./knowledge/refs"
import { FULL_EDITOR_FEATURES, mapLegacyEmbedTags, SITE_EMBED_PROVIDERS } from "./markdown/config"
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
    "data-knowledge-ref",
    "data-ref-type",
    "data-ref-id",
    "data-ref-status",
    "data-ref-title",
    "data-ref-desc",
    "data-ref-maturity",
    "data-ref-content-type",
    "data-link-title",
    "data-link-description",
    "data-link-image",
    "data-link-details",
    "data-embed-provider",
    "data-embed-url",
  ],
}

const CONTENT_TYPE_ICONS: Record<string, string> = {
  post: "✏️",
  article: "📰",
  image: "📸",
  link: "🔗",
  code: "💻",
  video: "🎥",
  quote: "🗨️",
}

function buildKnowledgeRefHtml(
  resolved: {
    targetType: "content" | "memo"
    targetId: string
    status: "active" | "removed" | "unavailable"
    title: string
    description: string
    href: string | null
    contentType: string | null
    maturity: string | null
  },
  customLabel: string | null,
): string {
  const displayTitle = escapeHtml(customLabel || resolved.title)
  const safeDesc = escapeHtml(resolved.description)
  const safeId = escapeHtml(resolved.targetId)
  const safeType = escapeHtml(resolved.targetType)

  if (resolved.status === "removed") {
    const removedText = customLabel ? `${displayTitle} (removed)` : `Removed: ${displayTitle}`
    return `<span class="knowledge-ref knowledge-ref--removed" data-knowledge-ref="true" data-ref-type="${safeType}" data-ref-id="${safeId}" data-ref-status="removed" title="Referenced ${resolved.targetType === "memo" ? "note" : "article"} was removed"><span class="knowledge-ref__icon" aria-hidden="true">✕</span><span class="knowledge-ref__title">${removedText}</span></span>`
  }

  if (resolved.status === "unavailable" || !resolved.href) {
    return `<span class="knowledge-ref knowledge-ref--unavailable" data-knowledge-ref="true" data-ref-type="${safeType}" data-ref-id="${safeId}" data-ref-status="unavailable" title="Private or unpublished reference"><span class="knowledge-ref__icon" aria-hidden="true">🔒</span><span class="knowledge-ref__title">${displayTitle}</span></span>`
  }

  const icon =
    resolved.targetType === "memo"
      ? getMemoMaturityInfo(resolved.maturity).icon
      : (CONTENT_TYPE_ICONS[resolved.contentType ?? "article"] ?? "📰")
  const maturityAttr = resolved.maturity
    ? ` data-ref-maturity="${escapeHtml(resolved.maturity)}"`
    : ""
  const contentTypeAttr = resolved.contentType
    ? ` data-ref-content-type="${escapeHtml(resolved.contentType)}"`
    : ""

  return `<a href="${escapeHtml(resolved.href)}" class="knowledge-ref" data-knowledge-ref="true" data-ref-type="${safeType}" data-ref-id="${safeId}" data-ref-status="active" data-ref-title="${displayTitle}" data-ref-desc="${safeDesc}"${maturityAttr}${contentTypeAttr}><span class="knowledge-ref__icon" aria-hidden="true">${icon}</span><span class="knowledge-ref__title">${displayTitle}</span></a>`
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
  const knowledgeTokens = new Map<string, string>()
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
      const nonce = crypto.randomUUID().replaceAll("-", "")
      let tokenIdx = 0
      markdownToParse = replaceKnowledgeRefs(markdownToParse, (ref) => {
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
        const placeholder = `KNOWLEDGEREF${nonce}X${tokenIdx++}END`
        knowledgeTokens.set(placeholder, buildKnowledgeRefHtml(resolved, ref.label))
        return placeholder
      })
    } catch (err) {
      console.error("[renderMarkdown] Failed to resolve knowledge refs:", err)
    }
  }

  const html = await marked.parse(markdownToParse)
  let htmlStr = typeof html === "string" ? html : String(html)
  for (const [placeholder, replacement] of knowledgeTokens) {
    htmlStr = htmlStr.replaceAll(placeholder, replacement)
  }
  const finished = finishHtml(htmlStr, prepared)
  return DOMPurify.sanitize(finished, RENDER_SANITIZE_CONFIG).replace(
    /\sallowfullscreen=""/g,
    " allowfullscreen",
  )
}
