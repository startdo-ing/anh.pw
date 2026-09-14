import { getAppUrl } from "./config"
import type { PosseItem } from "./types"

export function buildCanonicalUrl(item: PosseItem): string {
  const base = getAppUrl()
  return `${base}/posts/${item.slug}`
}

/** Plain-text body for social posts: title, optional summary, canonical URL. */
export function buildPostText(item: PosseItem, maxLen?: number): string {
  const url = buildCanonicalUrl(item)
  const summary = item.summary?.trim()
  let text = summary ? `${item.title}\n\n${summary}\n\n${url}` : `${item.title}\n\n${url}`
  if (maxLen && text.length > maxLen) {
    const overhead = url.length + 5 // "\n\n…\n\n"
    const budget = Math.max(40, maxLen - overhead)
    const head = `${item.title}${summary ? `\n\n${summary}` : ""}`
    const clipped = head.length > budget ? `${head.slice(0, budget - 1)}…` : head
    text = `${clipped}\n\n${url}`
  }
  return text
}

export function buildTestText(channelLabel: string): string {
  const base = getAppUrl() || "https://anh.pw"
  return `POSSE connectivity test (${channelLabel}) — ${new Date().toISOString()}\n\n${base}`
}
