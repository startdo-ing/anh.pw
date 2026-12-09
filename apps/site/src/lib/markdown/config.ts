import {
  type EditorFeatureFlags,
  pathEmbed,
  sanitizePolicy,
  youtubeEmbed,
} from "@startdoing/markdown-editor/render"
import DOMPurify from "isomorphic-dompurify"
import { KNOWLEDGE_REF_SANITIZE_ATTRS } from "../knowledge/renderRef"

/** Full-featured editor configuration used by anh.pw notes and admin editors. */
export const FULL_EDITOR_FEATURES: EditorFeatureFlags = {
  richPaste: true,
  tables: true,
  imageSize: true,
  embeds: true,
  linkPreview: true,
  attachments: true,
  pasteImageUpload: true,
}

/** VietCoTuong game viewer embed provider. */
export const vietcotuongEmbed = pathEmbed({
  provider: "vietcotuong",
  hosts: ["share.vietcotuong.com", "vietcotuong.com"],
  path: /\/(?:game|embed)\/([a-zA-Z0-9_-]+)/,
  embedUrl: (id) => `https://share.vietcotuong.com/game/${id}`,
  aspectRatio: "5/4",
})

export const SITE_EMBED_PROVIDERS = [youtubeEmbed, vietcotuongEmbed] as const

const FENCE_SPLIT_RE =
  /(^ {0,3}(?:```|~~~)[^\n]*\n[\s\S]*?(?:\n {0,3}(?:```|~~~)[ \t]*(?=\n|$)|$))/gm
const LEGACY_VIETCT_EMBED_RE = /^([ \t]*)@\[vietcotuong\](\(https?:\/\/[^\s)]+\)[ \t]*)$/gim

/**
 * Map legacy `@[vietcotuong](url)` embed tags to `@[video](url)` outside fenced code blocks.
 */
export function mapLegacyEmbedTags(markdown: string): string {
  if (!markdown || !/@\[vietcotuong\]/i.test(markdown)) return markdown
  return markdown
    .split(FENCE_SPLIT_RE)
    .map((part, index) =>
      index % 2 === 1 ? part : part.replace(LEGACY_VIETCT_EMBED_RE, "$1@[video]$2"),
    )
    .join("")
}

/**
 * Build a DOMPurify sanitizer configured with `@startdoing/markdown-editor`'s
 * `sanitizePolicy` for the given feature flags.
 */
export function createEditorSanitizer(
  features: EditorFeatureFlags = FULL_EDITOR_FEATURES,
): (html: string) => string {
  const policy = sanitizePolicy({
    features,
    embedProviders: SITE_EMBED_PROVIDERS,
  })
  return (html: string) => {
    DOMPurify.addHook("afterSanitizeAttributes", policy.afterSanitizeAttributes)
    try {
      return DOMPurify.sanitize(html, {
        ADD_TAGS: policy.tags,
        ADD_ATTR: [...policy.attrs, ...KNOWLEDGE_REF_SANITIZE_ATTRS],
      })
    } finally {
      DOMPurify.removeHook("afterSanitizeAttributes")
    }
  }
}
