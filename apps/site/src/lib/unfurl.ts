import { lookup } from "node:dns/promises"
import { isIP } from "node:net"
import { saveUpload } from "./media/storage"
import { previewUrl } from "./media/thumbnails"
import { addMediaTag } from "./models/mediaTags"
import {
  findMarkdownLinksInText,
  parseAndStripLinkDetails,
  sanitizeHttpUrl,
} from "./notes/linkDetails"
import { capturePageScreenshot } from "./screenshot"

export const LINK_PREVIEW_MEDIA_TAG = "link-preview"

const FETCH_TIMEOUT_MS = 8_000
const IMAGE_FETCH_TIMEOUT_MS = 5_000
const MAX_HTML_BYTES = 1_000_000
const MAX_IMAGE_BYTES = 10 * 1024 * 1024
const USER_AGENT = "anh.pw-unfurl/1.0 (+https://anh.pw)"

export type UnfurlImageAsset = {
  id: string
  url: string
  thumbnailUrl: string | null
  previewUrl: string
  filename: string
  mime: string
  width: number | null
  height: number | null
  size: number
}

export type UnfurlResult = {
  title: string | null
  description: string | null
  imageAsset: UnfurlImageAsset | null
  finalUrl: string
}

export function looksLikeHttpUrl(value: string): boolean {
  try {
    const u = new URL(value)
    return u.protocol === "http:" || u.protocol === "https:"
  } catch {
    return false
  }
}

function isPrivateOrLocalIp(ip: string): boolean {
  const version = isIP(ip)
  if (version === 4) {
    const parts = ip.split(".").map(Number)
    const a = parts[0] ?? 0
    const b = parts[1] ?? 0
    if (a === 10) return true
    if (a === 127) return true
    if (a === 0) return true
    if (a === 169 && b === 254) return true
    if (a === 172 && b >= 16 && b <= 31) return true
    if (a === 192 && b === 168) return true
    if (a === 100 && b >= 64 && b <= 127) return true // CGNAT
    if (a === 192 && b === 0 && (parts[2] ?? 0) === 0) return true // IETF protocol assignments
    if (a === 198 && (b === 18 || b === 19)) return true // benchmarking
    if (a >= 224) return true // multicast, reserved, broadcast
    return false
  }
  if (version === 6) {
    const normalized = ip.toLowerCase()
    if (normalized === "::1") return true
    if (normalized === "::") return true
    if (normalized.startsWith("fc") || normalized.startsWith("fd")) return true // ULA
    if (/^fe[89ab]/.test(normalized)) return true // link-local fe80::/10
    if (normalized.startsWith("ff")) return true // multicast
    // IPv4-mapped (::ffff:a.b.c.d or ::ffff:hhhh:hhhh) and NAT64 (64:ff9b::/96)
    const embedded = embeddedIpv4(normalized)
    if (embedded) return isPrivateOrLocalIp(embedded)
    return false
  }
  return true
}

/** Extract the IPv4 address embedded in an IPv4-mapped or NAT64 IPv6 address. */
function embeddedIpv4(normalizedV6: string): string | null {
  const prefix = ["::ffff:", "64:ff9b::"].find((p) => normalizedV6.startsWith(p))
  if (!prefix) return null
  const tail = normalizedV6.slice(prefix.length)
  if (isIP(tail) === 4) return tail
  const hex = /^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(tail)
  if (!hex) return null
  const high = Number.parseInt(hex[1] ?? "0", 16)
  const low = Number.parseInt(hex[2] ?? "0", 16)
  return `${high >> 8}.${high & 0xff}.${low >> 8}.${low & 0xff}`
}

/** Exposed for tests. */
export function isPrivateOrLocalAddress(ip: string): boolean {
  return isPrivateOrLocalIp(ip)
}

export async function assertSafeUrl(raw: string): Promise<URL> {
  if (!looksLikeHttpUrl(raw)) {
    throw new Error("Enter a valid http(s) URL.")
  }
  const url = new URL(raw)
  if (url.username || url.password) {
    throw new Error("URLs with credentials are not allowed.")
  }
  // URL.hostname keeps the brackets around IPv6 literals; strip them so the literal
  // itself is range-checked instead of falling through to a failing DNS lookup.
  const hostname = url.hostname.replace(/^\[|\]$/g, "").toLowerCase()
  if (hostname === "localhost" || hostname.endsWith(".localhost") || hostname.endsWith(".local")) {
    throw new Error("Local URLs are not allowed.")
  }
  if (isIP(hostname) && isPrivateOrLocalIp(hostname)) {
    throw new Error("Private network URLs are not allowed.")
  }
  if (!isIP(hostname)) {
    let addresses: string[]
    try {
      const records = await lookup(hostname, { all: true, verbatim: true })
      addresses = records.map((r) => r.address)
    } catch {
      throw new Error("Could not resolve host.")
    }
    if (addresses.length === 0) throw new Error("Could not resolve host.")
    if (addresses.some(isPrivateOrLocalIp)) {
      throw new Error("Private network URLs are not allowed.")
    }
  }
  return url
}

function decodeHtmlEntities(value: string): string {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) =>
      String.fromCodePoint(Number.parseInt(hex, 16)),
    )
    .replace(/&#(\d+);/g, (_, dec: string) => String.fromCodePoint(Number.parseInt(dec, 10)))
}

function collapseWhitespace(value: string): string {
  return value.replace(/\s+/g, " ").trim()
}

function metaContent(html: string, key: string): string | null {
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
  const patterns = [
    new RegExp(
      `<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=["']([^"']*)["'][^>]*>`,
      "i",
    ),
    new RegExp(
      `<meta[^>]+content=["']([^"']*)["'][^>]+(?:property|name)=["']${escaped}["'][^>]*>`,
      "i",
    ),
  ]
  for (const re of patterns) {
    const match = html.match(re)
    if (match?.[1]) {
      const value = collapseWhitespace(decodeHtmlEntities(match[1]))
      if (value) return value
    }
  }
  return null
}

function extractTitle(html: string): string | null {
  const og = metaContent(html, "og:title") || metaContent(html, "twitter:title")
  if (og) return og
  const match = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)
  if (!match?.[1]) return null
  const value = collapseWhitespace(decodeHtmlEntities(match[1].replace(/<[^>]+>/g, "")))
  return value || null
}

function extractDescription(html: string): string | null {
  return (
    metaContent(html, "og:description") ||
    metaContent(html, "twitter:description") ||
    metaContent(html, "description")
  )
}

function extractImageUrl(html: string, baseUrl: URL): string | null {
  const raw =
    metaContent(html, "og:image") ||
    metaContent(html, "og:image:url") ||
    metaContent(html, "twitter:image") ||
    metaContent(html, "twitter:image:src")
  if (!raw) return null
  try {
    return new URL(raw, baseUrl).toString()
  } catch {
    return null
  }
}

async function readLimitedBody(response: Response, maxBytes: number): Promise<ArrayBuffer> {
  const reader = response.body?.getReader()
  if (!reader) {
    const buf = await response.arrayBuffer()
    if (buf.byteLength > maxBytes) throw new Error("Response too large.")
    return buf
  }
  const chunks: Uint8Array[] = []
  let total = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    if (!value) continue
    total += value.byteLength
    if (total > maxBytes) {
      await reader.cancel().catch(() => {})
      throw new Error("Response too large.")
    }
    chunks.push(value)
  }
  const out = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    out.set(chunk, offset)
    offset += chunk.byteLength
  }
  return out.buffer
}

const MAX_REDIRECTS = 5

/**
 * Fetch a remote URL with a timeout, following redirects manually.
 *
 * Every hop is passed through `assertSafeUrl` BEFORE it is requested. With
 * `redirect: "follow"` a public page could bounce the server to an internal
 * address (127.0.0.1, link-local metadata, RFC 1918) and the request would
 * already have been sent by the time the final URL was inspected.
 *
 * Callers must have validated the first URL; `response.url` is not reliable for
 * manually-followed chains, so the final URL is returned alongside the response.
 */
async function fetchWithTimeout(
  url: string,
  init?: RequestInit,
  timeoutMs = FETCH_TIMEOUT_MS,
): Promise<{ response: Response; finalUrl: string }> {
  const timeoutSignal = AbortSignal.timeout(timeoutMs)
  const combinedSignal = init?.signal
    ? AbortSignal.any([init.signal, timeoutSignal])
    : timeoutSignal
  const headers = {
    "User-Agent": USER_AGENT,
    Accept:
      init?.headers && "Accept" in (init.headers as Record<string, string>)
        ? (init.headers as Record<string, string>).Accept
        : "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
    ...(init?.headers ?? {}),
  }

  let current = url
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const response = await fetch(current, {
      ...init,
      signal: combinedSignal,
      redirect: "manual",
      headers,
    })

    const isRedirect = response.status >= 300 && response.status < 400
    const location = isRedirect ? response.headers.get("location") : null
    if (!location) return { response, finalUrl: current }

    await response.body?.cancel().catch(() => {})
    const next = await assertSafeUrl(new URL(location, current).toString())
    current = next.toString()
  }
  throw new Error("Too many redirects.")
}

function filenameFromUrl(url: URL, mime: string): string {
  const last = url.pathname.split("/").filter(Boolean).pop() || "cover"
  const cleaned = last.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 80)
  if (cleaned.includes(".")) return cleaned
  const ext =
    mime === "image/png"
      ? "png"
      : mime === "image/webp"
        ? "webp"
        : mime === "image/gif"
          ? "gif"
          : "jpg"
  return `${cleaned}.${ext}`
}

/** Fetch and persist a remote http(s) image into the media library with SSRF checks. */
export async function importRemoteImage(
  imageUrl: string,
  options?: { tagNames?: readonly string[]; signal?: AbortSignal },
): Promise<UnfurlImageAsset | null> {
  if (options?.signal?.aborted) return null
  let safe: URL
  try {
    safe = await assertSafeUrl(imageUrl)
  } catch {
    return null
  }

  try {
    const { response, finalUrl } = await fetchWithTimeout(
      safe.toString(),
      {
        headers: { Accept: "image/*,*/*;q=0.8" },
        signal: options?.signal,
      },
      IMAGE_FETCH_TIMEOUT_MS,
    )
    if (!response.ok) return null
    const finalSafe = new URL(finalUrl)
    const contentType = (response.headers.get("content-type") || "").split(";")[0]?.trim() || ""
    if (contentType && !contentType.startsWith("image/")) return null

    const buffer = await readLimitedBody(response, MAX_IMAGE_BYTES)
    const mime = contentType.startsWith("image/") ? contentType : "image/jpeg"
    const filename = filenameFromUrl(finalSafe, mime)
    const file = new File([buffer], filename, { type: mime })
    const asset = await saveUpload(file)
    if (!asset) return null

    if (options?.tagNames?.length) {
      for (const tagName of options.tagNames) {
        if (tagName.trim()) {
          await addMediaTag(asset.id, tagName.trim()).catch(() => {})
        }
      }
    }

    return {
      id: asset.id,
      url: asset.cdnUrl,
      thumbnailUrl: asset.thumbnailUrl,
      previewUrl: previewUrl(asset),
      filename: asset.filename,
      mime: asset.mime,
      width: asset.width,
      height: asset.height,
      size: asset.size,
    }
  } catch {
    return null
  }
}

/** Fetch a public page and extract title, description, and optional cover image asset. */
export async function unfurlUrl(
  rawUrl: string,
  options?: { tagNames?: readonly string[] },
): Promise<UnfurlResult> {
  const url = await assertSafeUrl(rawUrl.trim())
  // Each redirect hop is validated inside fetchWithTimeout before it is requested.
  const { response, finalUrl } = await fetchWithTimeout(url.toString())
  if (!response.ok) {
    throw new Error(`Could not load page (${response.status}).`)
  }

  const contentType = (response.headers.get("content-type") || "").toLowerCase()
  if (
    contentType &&
    !contentType.includes("text/html") &&
    !contentType.includes("application/xhtml") &&
    !contentType.includes("text/plain")
  ) {
    throw new Error("URL did not return an HTML page.")
  }

  const buffer = await readLimitedBody(response, MAX_HTML_BYTES)
  const html = new TextDecoder("utf-8").decode(buffer)

  const title = extractTitle(html)
  const description = extractDescription(html)
  const imageUrl = extractImageUrl(html, new URL(finalUrl))
  const imageAsset = imageUrl ? await importRemoteImage(imageUrl, options) : null

  return {
    title,
    description,
    imageAsset,
    finalUrl,
  }
}

export type ExtractedPageImage = {
  url: string
  alt: string | null
}

export type RichPageMediaItem = UnfurlImageAsset & {
  alt: string | null
  isScreenshot?: boolean
}

export type RichPageContext = {
  finalUrl: string
  siteName: string | null
  title: string | null
  description: string | null
  author: string | null
  publishedTime: string | null
  textContent: string
  coverAsset: UnfurlImageAsset | null
  mediaAssets: RichPageMediaItem[]
  screenshotUsed: boolean
  warnings: string[]
}

const SKIP_IMAGE_URL_RE =
  /(?:favicon|apple-touch-icon|sprite|pixel|spacer|1x1|tracking|analytics|shields\.io|badgen\.net|gravatar\.com\/avatar|emoji|twemoji|\.svg(?:$|\?)|^data:)/i
const DIRECT_MEDIA_EXT_RE =
  /\.(?:png|jpe?g|gif|webp|avif|svg|ico|bmp|mp4|webm|mov|mp3|wav|ogg|pdf|zip|tar|gz)$/i

/** Extract readable main text from HTML, preserving headings, list items, and paragraphs. */
export function extractReadableHtmlText(html: string, maxChars = 7_000): string {
  if (!html) return ""

  // Prefer <article> or <main> when substantial so nav/sidebars don't crowd the excerpt.
  const articleMatch = html.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i)
  const mainMatch = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)
  const bodyMatch = html.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i)

  const candidate =
    articleMatch?.[1] && articleMatch[1].length > 300
      ? articleMatch[1]
      : mainMatch?.[1] && mainMatch[1].length > 300
        ? mainMatch[1]
        : (bodyMatch?.[1] ?? html)

  let cleaned = candidate
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|template|svg|iframe)\b[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<(nav|header|footer|aside)\b[^>]*>[\s\S]*?<\/\1>/gi, " ")

  cleaned = cleaned
    .replace(/<h([1-4])\b[^>]*>([\s\S]*?)<\/h\1>/gi, (_, level: string, inner: string) => {
      const hashes = "#".repeat(Math.min(4, Math.max(1, Number.parseInt(level, 10) || 2)))
      return `\n\n${hashes} ${inner}\n\n`
    })
    .replace(/<li\b[^>]*>/gi, "\n- ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(?:p|div|section|blockquote|pre|tr|article|ul|ol)>/gi, "\n\n")
    .replace(/<[^>]+>/g, " ")

  const decoded = decodeHtmlEntities(cleaned)
  const lines = decoded
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").trim())
    .filter((line) => line.length > 0)

  const collapsed = lines
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
  if (collapsed.length <= maxChars) return collapsed
  return `${collapsed.slice(0, maxChars).trimEnd()}…`
}

function pickBestSrcsetUrl(srcset: string): string | null {
  const candidates = srcset
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const pieces = part.split(/\s+/)
      const url = pieces[0] || ""
      const descriptor = pieces[1] || ""
      const width = descriptor.endsWith("w") ? Number.parseInt(descriptor, 10) || 0 : 0
      const scale = descriptor.endsWith("x") ? Number.parseFloat(descriptor) || 1 : 1
      return { url, score: width > 0 ? width : scale * 1000 }
    })
    .filter((c) => Boolean(c.url))
    .sort((a, b) => b.score - a.score)

  return candidates[0]?.url ?? null
}

function htmlAttr(tag: string, attrName: string): string | null {
  const re = new RegExp(`\\b${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i")
  const m = tag.match(re)
  const val = m?.[1] ?? m?.[2] ?? m?.[3] ?? ""
  return val.trim() ? decodeHtmlEntities(val.trim()) : null
}

/** Extract meaningful candidate image URLs and alt text from HTML. */
export function extractCandidatePageImages(
  html: string,
  baseUrl: URL,
  maxCandidates = 6,
): ExtractedPageImage[] {
  if (!html) return []

  const seen = new Set<string>()
  const results: ExtractedPageImage[] = []

  const pushCandidate = (rawSrc: string | null, alt: string | null) => {
    if (!rawSrc || results.length >= maxCandidates) return
    if (SKIP_IMAGE_URL_RE.test(rawSrc)) return
    let resolved: string
    try {
      const u = new URL(rawSrc, baseUrl)
      if (u.protocol !== "http:" && u.protocol !== "https:") return
      resolved = u.toString()
    } catch {
      return
    }
    if (SKIP_IMAGE_URL_RE.test(resolved) || seen.has(resolved)) return
    seen.add(resolved)
    results.push({
      url: resolved,
      alt: alt ? collapseWhitespace(alt) : null,
    })
  }

  // Prefer images inside <article> or <main> before falling back to full document.
  const articleMatch = html.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i)
  const mainMatch = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)
  const scopedHtml =
    articleMatch?.[1] && articleMatch[1].length > 200
      ? articleMatch[1]
      : mainMatch?.[1] && mainMatch[1].length > 200
        ? mainMatch[1]
        : html

  const imgRe = /<img\b[^>]*>/gi
  for (const m of scopedHtml.matchAll(imgRe)) {
    if (results.length >= maxCandidates) break
    const tag = m[0]
    const widthAttr = Number.parseInt(htmlAttr(tag, "width") || "", 10)
    const heightAttr = Number.parseInt(htmlAttr(tag, "height") || "", 10)
    if (
      (Number.isFinite(widthAttr) && widthAttr > 0 && widthAttr < 140) ||
      (Number.isFinite(heightAttr) && heightAttr > 0 && heightAttr < 90)
    ) {
      continue
    }

    const srcset = htmlAttr(tag, "srcset") || htmlAttr(tag, "data-srcset")
    const src =
      (srcset ? pickBestSrcsetUrl(srcset) : null) ||
      htmlAttr(tag, "data-src") ||
      htmlAttr(tag, "data-lazy-src") ||
      htmlAttr(tag, "data-original") ||
      htmlAttr(tag, "src")
    const alt = htmlAttr(tag, "alt")
    pushCandidate(src, alt)
  }

  return results
}

/**
 * Extract unique public HTTP(S) webpage URLs from markdown/raw text + explicit URLs,
 * ignoring local/CDN media assets, code blocks, `:::link-details` blocks, and direct image files.
 */
export function extractResearchUrls(
  markdown: string,
  extraUrls: readonly (string | null | undefined)[] = [],
  maxUrls = 3,
): string[] {
  const seen = new Set<string>()
  const out: string[] = []

  const addUrl = (raw: string | null | undefined) => {
    if (out.length >= maxUrls) return
    const safe = sanitizeHttpUrl(raw)
    if (!safe) return
    try {
      const parsed = new URL(safe)
      const host = parsed.hostname.toLowerCase()
      if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local")) return
      if (host === "assets.anh.pw" || parsed.pathname.startsWith("/media/")) return
      if (DIRECT_MEDIA_EXT_RE.test(parsed.pathname)) return
      const normalized = parsed.href
      if (seen.has(normalized)) return
      seen.add(normalized)
      out.push(normalized)
    } catch {
      // Ignore malformed URLs
    }
  }

  for (const extra of extraUrls) {
    addUrl(extra)
  }

  if (markdown) {
    const { cleanedMarkdown } = parseAndStripLinkDetails(markdown)
    const links = findMarkdownLinksInText(cleanedMarkdown)
    for (const link of links) {
      addUrl(link.url)
    }
  }

  return out
}

function isUsableContentImage(asset: UnfurlImageAsset): boolean {
  if (asset.width !== null && asset.height !== null) {
    return asset.width >= 160 && asset.height >= 90
  }
  return asset.size >= 4_000
}

/**
 * Fetch rich webpage context for AI article drafting/improvement:
 * extracts metadata, readable page text, OpenGraph & in-page images, and optional webpage screenshot.
 */
export async function fetchPageContext(
  rawUrl: string,
  options?: {
    tagNames?: readonly string[]
    captureScreenshot?: "auto" | "always" | "never"
    maxImages?: number
    signal?: AbortSignal
  },
): Promise<RichPageContext> {
  const url = await assertSafeUrl(rawUrl.trim())
  const { response, finalUrl } = await fetchWithTimeout(url.toString(), {
    signal: options?.signal,
    headers: {
      Accept:
        "text/html,application/xhtml+xml,text/plain,text/markdown,application/json;q=0.9,*/*;q=0.8",
    },
  })
  if (!response.ok) {
    throw new Error(`Could not load page (${response.status}).`)
  }

  const finalSafeUrl = new URL(finalUrl)
  const contentType = (response.headers.get("content-type") || "").toLowerCase()
  const siteNameFallback = finalSafeUrl.hostname.replace(/^www\./, "")
  const tagNames = options?.tagNames ?? [LINK_PREVIEW_MEDIA_TAG]
  const warnings: string[] = []

  if (contentType.startsWith("image/")) {
    const imported = await importRemoteImage(finalUrl, { tagNames, signal: options?.signal })
    return {
      finalUrl,
      siteName: siteNameFallback,
      title: imported?.filename ?? siteNameFallback,
      description: null,
      author: null,
      publishedTime: null,
      textContent: "",
      coverAsset: imported,
      mediaAssets: imported ? [{ ...imported, alt: imported.filename }] : [],
      screenshotUsed: false,
      warnings: imported ? [] : ["Could not import image URL."],
    }
  }

  if (
    contentType &&
    !contentType.includes("text/html") &&
    !contentType.includes("application/xhtml") &&
    !contentType.includes("text/plain") &&
    !contentType.includes("text/markdown") &&
    !contentType.includes("application/json")
  ) {
    throw new Error(`Unsupported content type (${contentType}).`)
  }

  const buffer = await readLimitedBody(response, MAX_HTML_BYTES)
  const rawText = new TextDecoder("utf-8").decode(buffer)

  if (
    contentType.includes("text/plain") ||
    contentType.includes("text/markdown") ||
    contentType.includes("application/json")
  ) {
    return {
      finalUrl,
      siteName: siteNameFallback,
      title: siteNameFallback,
      description: null,
      author: null,
      publishedTime: null,
      textContent: rawText.trim().slice(0, 7_000),
      coverAsset: null,
      mediaAssets: [],
      screenshotUsed: false,
      warnings,
    }
  }

  const title = extractTitle(rawText)
  const description = extractDescription(rawText)
  const siteName =
    metaContent(rawText, "og:site_name") ||
    metaContent(rawText, "application-name") ||
    siteNameFallback
  const author =
    metaContent(rawText, "author") ||
    metaContent(rawText, "article:author") ||
    metaContent(rawText, "twitter:creator")
  const publishedTime =
    metaContent(rawText, "article:published_time") || metaContent(rawText, "datePublished")
  const textContent = extractReadableHtmlText(rawText)

  const ogImageUrl = extractImageUrl(rawText, finalSafeUrl)
  const importedMedia: RichPageMediaItem[] = []
  const importedUrls = new Set<string>()
  let coverAsset: UnfurlImageAsset | null = null

  const maxImages = Math.max(0, options?.maxImages ?? 3)
  const candidates =
    maxImages > 0
      ? extractCandidatePageImages(rawText, finalSafeUrl, maxImages * 2).filter(
          (cand) => cand.url !== ogImageUrl,
        )
      : []

  const ogPromise =
    ogImageUrl && !SKIP_IMAGE_URL_RE.test(ogImageUrl)
      ? (() => {
          importedUrls.add(ogImageUrl)
          return importRemoteImage(ogImageUrl, { tagNames, signal: options?.signal })
        })()
      : Promise.resolve(null)

  const primaryBatch = candidates.slice(0, maxImages)
  for (const cand of primaryBatch) importedUrls.add(cand.url)

  const [ogAsset, ...primaryResults] = await Promise.all([
    ogPromise,
    ...primaryBatch.map((cand) =>
      importRemoteImage(cand.url, { tagNames, signal: options?.signal }),
    ),
  ])

  if (ogAsset && isUsableContentImage(ogAsset)) {
    coverAsset = ogAsset
    importedMedia.push({ ...ogAsset, alt: title || siteName })
  }

  const targetMediaCount = maxImages + (ogAsset && isUsableContentImage(ogAsset) ? 1 : 0)
  const pushCandidateAsset = (asset: UnfurlImageAsset | null, alt: string | null) => {
    if (!asset || !isUsableContentImage(asset)) return
    if (importedMedia.length >= targetMediaCount) return
    if (!coverAsset) {
      coverAsset = asset
    }
    importedMedia.push({ ...asset, alt })
  }

  for (let i = 0; i < primaryBatch.length; i++) {
    pushCandidateAsset(primaryResults[i] ?? null, primaryBatch[i]?.alt ?? null)
  }

  const remainingSlots = targetMediaCount - importedMedia.length
  if (remainingSlots > 0 && candidates.length > maxImages && !options?.signal?.aborted) {
    const fallbackBatch = candidates.slice(maxImages)
    for (const cand of fallbackBatch) importedUrls.add(cand.url)
    const fallbackResults = await Promise.all(
      fallbackBatch.map((cand) =>
        importRemoteImage(cand.url, { tagNames, signal: options?.signal }),
      ),
    )
    for (let i = 0; i < fallbackBatch.length; i++) {
      pushCandidateAsset(fallbackResults[i] ?? null, fallbackBatch[i]?.alt ?? null)
    }
  }

  const screenshotMode = options?.captureScreenshot ?? "auto"
  let screenshotUsed = false
  const shouldTakeScreenshot =
    !options?.signal?.aborted &&
    (screenshotMode === "always" ||
      (screenshotMode === "auto" && !coverAsset && importedMedia.length === 0))

  if (shouldTakeScreenshot) {
    const shot = await capturePageScreenshot(finalUrl, { tagNames, signal: options?.signal })
    if (shot) {
      screenshotUsed = true
      if (!coverAsset) {
        coverAsset = shot
      }
      importedMedia.push({
        ...shot,
        alt: title ? `Screenshot of ${title}` : `Screenshot of ${siteName}`,
        isScreenshot: true,
      })
    } else if (!coverAsset && importedMedia.length === 0) {
      warnings.push("No page image found and headless screenshot capture was unavailable.")
    }
  }

  return {
    finalUrl,
    siteName,
    title,
    description,
    author,
    publishedTime,
    textContent,
    coverAsset,
    mediaAssets: importedMedia,
    screenshotUsed,
    warnings,
  }
}
