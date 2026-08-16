export type AnalyticsKind = "gtag" | "gtm"

export interface AnalyticsTag {
  kind: AnalyticsKind
  id: string
}

export type ParseAnalyticsResult =
  | { ok: true; tag: AnalyticsTag | null }
  | { ok: false; error: string }

const PARSE_ERROR =
  "Could not find a Google Analytics ID. Paste a Measurement ID such as G-XXXXXXXXXX, or the tracking snippet from Google."

const GTM_ID = /GTM-[A-Z0-9]+/i
const GA4_ID = /G-[A-Z0-9]+/i
const GOOGLE_TAG_ID = /GT-[A-Z0-9]+/i
const UA_ID = /UA-\d+-\d+/i

function classify(id: string): AnalyticsTag | null {
  const normalized = id.trim().toUpperCase()
  if (/^GTM-[A-Z0-9]+$/.test(normalized)) return { kind: "gtm", id: normalized }
  if (/^G-[A-Z0-9]+$/.test(normalized)) return { kind: "gtag", id: normalized }
  if (/^GT-[A-Z0-9]+$/.test(normalized)) return { kind: "gtag", id: normalized }
  if (/^UA-\d+-\d+$/.test(normalized)) return { kind: "gtag", id: normalized }
  return null
}

function firstMatch(raw: string, pattern: RegExp): AnalyticsTag | null {
  const match = raw.match(pattern)
  const value = match?.[0]
  return value ? classify(value) : null
}

function extractFromSnippet(raw: string): AnalyticsTag | null {
  const gtm = firstMatch(raw, GTM_ID)
  if (gtm) return gtm

  const fromConfig = raw.match(/gtag\(\s*['"]config['"]\s*,\s*['"]([A-Z0-9-]+)['"]/i)
  const configId = fromConfig?.[1]
  if (configId) {
    const tag = classify(configId)
    if (tag) return tag
  }

  const fromSrc = raw.match(/gtag\/js\?id=([A-Z0-9-]+)/i)
  const srcId = fromSrc?.[1]
  if (srcId) {
    const tag = classify(srcId)
    if (tag) return tag
  }

  return firstMatch(raw, GA4_ID) ?? firstMatch(raw, GOOGLE_TAG_ID) ?? firstMatch(raw, UA_ID)
}

/** Parse a Measurement ID or a pasted Google tracking snippet. */
export function parseGoogleAnalyticsInput(raw: string): ParseAnalyticsResult {
  const trimmed = raw.trim()
  if (!trimmed) return { ok: true, tag: null }

  const direct = classify(trimmed)
  if (direct) return { ok: true, tag: direct }

  const fromSnippet = extractFromSnippet(trimmed)
  if (fromSnippet) return { ok: true, tag: fromSnippet }

  return { ok: false, error: PARSE_ERROR }
}

export function analyticsHeadHtml(tag: AnalyticsTag): string {
  const id = tag.id
  if (tag.kind === "gtm") {
    return `<script>(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer','${id}');</script>`
  }
  return `<script async src="https://www.googletagmanager.com/gtag/js?id=${id}"></script><script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${id}');</script>`
}

export function analyticsBodyHtml(tag: AnalyticsTag): string {
  if (tag.kind !== "gtm") return ""
  return `<noscript><iframe src="https://www.googletagmanager.com/ns.html?id=${tag.id}" height="0" width="0" style="display:none;visibility:hidden" title="Google Tag Manager"></iframe></noscript>`
}
