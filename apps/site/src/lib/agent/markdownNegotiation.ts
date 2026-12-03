import { CACHE_NO_STORE, CACHE_SHORT } from "../http/cacheControl"
import type { SitePage } from "../models/sitePages"

export function wantsMarkdownResponse(request: Request, url: URL): boolean {
  const format = url.searchParams.get("format")?.toLowerCase()
  if (format === "md" || format === "markdown") return true

  const accept = (request.headers.get("accept") ?? "").toLowerCase()
  return accept.includes("text/markdown") && !accept.includes("text/html")
}

export function serveSitePageMarkdownIfRequested(
  request: Request,
  url: URL,
  page: SitePage,
): Response | null {
  if (!wantsMarkdownResponse(request, url)) return null
  const origin = (process.env.APP_URL?.trim() || url.origin).replace(/\/$/, "")
  const md = formatFrontmatterMarkdown(
    {
      key: page.pageKey,
      title: page.title,
      eyebrow: page.eyebrow,
      lede: page.lede,
      locale: page.locale,
      url: `${origin}/${page.pageKey}`,
      updatedAt: page.updatedAt.toISOString(),
    },
    page.body,
  )
  return markdownResponse(md, CACHE_SHORT)
}

function serializeYamlValue(value: unknown): string {
  if (value === null || value === undefined) return "null"
  if (typeof value === "boolean" || typeof value === "number") return String(value)
  if (Array.isArray(value)) {
    return `[${value.map((v) => JSON.stringify(String(v))).join(", ")}]`
  }
  return JSON.stringify(String(value))
}

export function formatFrontmatterMarkdown(meta: Record<string, unknown>, body: string): string {
  const lines: string[] = ["---"]
  for (const [key, value] of Object.entries(meta)) {
    if (value === undefined) continue
    lines.push(`${key}: ${serializeYamlValue(value)}`)
  }
  lines.push("---", "")
  return `${lines.join("\n")}${body.trimStart()}`
}

export function markdownResponse(
  markdown: string,
  cacheControl: string = CACHE_NO_STORE,
): Response {
  return new Response(markdown, {
    status: 200,
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      Vary: "Accept",
      "Cache-Control": cacheControl,
    },
  })
}
