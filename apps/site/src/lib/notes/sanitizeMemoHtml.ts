/**
 * The last step of rendering a note: whatever the Markdown pipeline produced,
 * only safe markup reaches `{@html}`.
 *
 * Notes are not only the owner's own words. Captured pages, emails, Telegram
 * messages and calendar titles end up in them, and Markdown passes raw HTML
 * and `javascript:` links straight through. So this runs on the finished HTML,
 * after every other step, and there is no way around it.
 */
import { sanitizePolicy } from "@startdoing/markdown-editor/render"
import DOMPurify from "isomorphic-dompurify"
import { KNOWLEDGE_REF_SANITIZE_ATTRS } from "../knowledge/renderRef"
import { FULL_EDITOR_FEATURES, SITE_EMBED_PROVIDERS } from "../markdown/config"

const policy = sanitizePolicy({
  features: FULL_EDITOR_FEATURES,
  embedProviders: SITE_EMBED_PROVIDERS,
})

const CONFIG = {
  ADD_TAGS: policy.tags,
  // `target` for links; the rest is what chips, task lists and embeds carry.
  ADD_ATTR: [...policy.attrs, ...KNOWLEDGE_REF_SANITIZE_ATTRS, "target"],
  // Buttons and checkboxes are part of a rendered note; a form that sends data is not.
  FORBID_TAGS: ["form", "style", "textarea", "select", "dialog"],
  FORBID_ATTR: ["formaction", "form", "action", "popovertarget", "autofocus"],
}

/** Styles that could lift an element out of its note, over the app, or load something. */
const UNSAFE_STYLE_RE = /position|z-index|inset|transform|url\s*\(|\\|\/\*/i

function dropUnsafeStyle(
  _node: Element,
  data: { attrName: string; attrValue: string; keepAttr: boolean },
) {
  if (data.attrName === "style" && UNSAFE_STYLE_RE.test(data.attrValue)) data.keepAttr = false
}

/**
 * Only the embed check of the editor's policy: it also strips sizes and styles
 * from everything it did not write, which here are the app's own icons and code blocks.
 */
function checkEmbed(node: Element) {
  if (node.nodeName.toLowerCase() === "iframe") policy.afterSanitizeAttributes(node)
}

const CACHE_MAX = 400
const cache = new Map<string, string>()

export function sanitizeMemoHtml(html: string): string {
  if (!html) return ""
  // Notes are rendered again on every search key and refresh: same input, same output.
  const known = cache.get(html)
  if (known !== undefined) return known
  DOMPurify.addHook("uponSanitizeAttribute", dropUnsafeStyle)
  DOMPurify.addHook("afterSanitizeAttributes", checkEmbed)
  let clean: string
  try {
    clean = DOMPurify.sanitize(html, CONFIG)
  } finally {
    DOMPurify.removeHook("afterSanitizeAttributes")
    DOMPurify.removeHook("uponSanitizeAttribute")
  }
  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value as string)
  cache.set(html, clean)
  return clean
}
