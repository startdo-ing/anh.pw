import { lookup } from "node:dns/promises"
import { isIP } from "node:net"
import { saveUpload } from "./media/storage"
import { previewUrl } from "./media/thumbnails"
import { addMediaTag } from "./models/mediaTags"

export const LINK_PREVIEW_MEDIA_TAG = "link-preview"

const FETCH_TIMEOUT_MS = 8_000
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

function looksLikeHttpUrl(value: string): boolean {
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
    return false
  }
  if (version === 6) {
    const normalized = ip.toLowerCase()
    if (normalized === "::1") return true
    if (normalized === "::") return true
    if (normalized.startsWith("fc") || normalized.startsWith("fd")) return true // ULA
    if (normalized.startsWith("fe80:")) return true // link-local
    // IPv4-mapped
    if (normalized.startsWith("::ffff:")) {
      const v4 = normalized.slice("::ffff:".length)
      if (isIP(v4) === 4) return isPrivateOrLocalIp(v4)
    }
    return false
  }
  return true
}

async function assertSafeUrl(raw: string): Promise<URL> {
  if (!looksLikeHttpUrl(raw)) {
    throw new Error("Enter a valid http(s) URL.")
  }
  const url = new URL(raw)
  if (url.username || url.password) {
    throw new Error("URLs with credentials are not allowed.")
  }
  const hostname = url.hostname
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

async function fetchWithTimeout(url: string, init?: RequestInit): Promise<Response> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS)
  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
      redirect: "follow",
      headers: {
        "User-Agent": USER_AGENT,
        Accept:
          init?.headers && "Accept" in (init.headers as Record<string, string>)
            ? (init.headers as Record<string, string>).Accept
            : "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
        ...(init?.headers ?? {}),
      },
    })
  } finally {
    clearTimeout(timer)
  }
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
  options?: { tagNames?: readonly string[] },
): Promise<UnfurlImageAsset | null> {
  let safe: URL
  try {
    safe = await assertSafeUrl(imageUrl)
  } catch {
    return null
  }

  try {
    const response = await fetchWithTimeout(safe.toString(), {
      headers: { Accept: "image/*,*/*;q=0.8" },
    })
    if (!response.ok) return null
    const finalUrl = response.url || safe.toString()
    const finalSafe = await assertSafeUrl(finalUrl)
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
  const response = await fetchWithTimeout(url.toString())
  if (!response.ok) {
    throw new Error(`Could not load page (${response.status}).`)
  }

  // Re-check final URL after redirects
  const finalUrl = response.url || url.toString()
  await assertSafeUrl(finalUrl)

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
