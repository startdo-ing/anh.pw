const MAX_HIGHLIGHT_CACHE_ENTRIES = 500
const PLAIN_LANGS = new Set(["", "text", "plaintext", "txt"])

const highlightCache = new Map<string, string | null>()
const pendingKeys = new Set<string>()
const pendingCallbacks = new Set<() => void>()
let flushTimer: ReturnType<typeof setTimeout> | null = null

/** Normalize a fenced code block language tag for Shiki lookup. */
export function normalizeCodeLang(lang?: string): string {
  if (!lang) return ""
  const token = lang.trim().split(/\s+/)[0] ?? ""
  return token.replace(/^\.+/, "").toLowerCase()
}

/** Return true when a normalized language should be syntax-highlighted. */
export function shouldHighlightLang(normalizedLang: string): boolean {
  return !PLAIN_LANGS.has(normalizedLang)
}

function makeCacheKey(code: string, normalizedLang: string): string {
  return `${normalizedLang}\0${code}`
}

function trimCacheIfNeeded() {
  while (highlightCache.size >= MAX_HIGHLIGHT_CACHE_ENTRIES) {
    const oldestKey = highlightCache.keys().next().value
    if (oldestKey === undefined) break
    highlightCache.delete(oldestKey)
  }
}

/** Return cached Shiki `<pre class="shiki ...">` HTML for a code block, or null if not yet cached. */
export function getCachedHighlightedCode(code: string, lang?: string): string | null {
  const normalizedLang = normalizeCodeLang(lang)
  if (!shouldHighlightLang(normalizedLang)) return null
  const cached = highlightCache.get(makeCacheKey(code, normalizedLang))
  return typeof cached === "string" ? cached : null
}

function scheduleBatchFlush() {
  if (flushTimer !== null) return
  flushTimer = setTimeout(() => {
    flushTimer = null
    const callbacks = [...pendingCallbacks]
    pendingCallbacks.clear()
    for (const cb of callbacks) {
      cb()
    }
  }, 16)
}

async function defaultHighlightCode(code: string, normalizedLang: string): Promise<string> {
  const { codeToHtml } = await import("shiki")
  return codeToHtml(code, {
    lang: normalizedLang,
    theme: "github-dark",
  })
}

/**
 * Queue asynchronous Shiki highlighting for a fenced code block on the client.
 * Invokes `onHighlighted` once a batch completes with new syntax-highlighted HTML.
 */
export function scheduleCodeHighlight(
  code: string,
  lang: string | undefined,
  onHighlighted: () => void,
  options?: {
    highlightFn?: (code: string, normalizedLang: string) => Promise<string>
  },
): void {
  if (typeof window === "undefined" && !options?.highlightFn) return

  const normalizedLang = normalizeCodeLang(lang)
  if (!shouldHighlightLang(normalizedLang)) return

  const key = makeCacheKey(code, normalizedLang)
  if (highlightCache.has(key) || pendingKeys.has(key)) return

  pendingKeys.add(key)
  const runHighlight = options?.highlightFn ?? defaultHighlightCode

  void runHighlight(code, normalizedLang)
    .then((html) => {
      trimCacheIfNeeded()
      highlightCache.set(key, html)
      pendingCallbacks.add(onHighlighted)
      scheduleBatchFlush()
    })
    .catch(() => {
      trimCacheIfNeeded()
      highlightCache.set(key, null)
    })
    .finally(() => {
      pendingKeys.delete(key)
    })
}

/** Clear cached highlighted code blocks (primarily for unit tests). */
export function clearCodeHighlightCache(): void {
  highlightCache.clear()
  pendingKeys.clear()
  pendingCallbacks.clear()
  if (flushTimer !== null) {
    clearTimeout(flushTimer)
    flushTimer = null
  }
}
