/**
 * Server-safe Mermaid helpers shared by every Markdown renderer.
 *
 * Fenced code blocks tagged `mermaid` become a source-preserving placeholder.
 * `apps/site/src/scripts/mermaid.ts` upgrades those placeholders to SVG in the
 * browser, so the Markdown pipeline stays synchronous/sanitizer-friendly and
 * the raw diagram source remains available when JavaScript is disabled.
 */

const MERMAID_LANG = "mermaid"

/** True when a fenced code block's info string selects Mermaid. */
export function isMermaidLang(lang?: string | null): boolean {
  if (!lang) return false
  const token = lang.trim().split(/\s+/)[0] ?? ""
  return token.toLowerCase() === MERMAID_LANG
}

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
}

/** HTML placeholder consumed by the client Mermaid hydrator. */
export function renderMermaidBlock(source: string): string {
  const trimmed = source.trim()
  return (
    `<div class="mermaid-diagram" data-mermaid-state="pending">` +
    `<pre class="mermaid-source"><code>${escapeHtml(trimmed)}</code></pre>` +
    `<div class="mermaid-canvas" aria-label="Mermaid diagram"></div>` +
    `</div>`
  )
}
