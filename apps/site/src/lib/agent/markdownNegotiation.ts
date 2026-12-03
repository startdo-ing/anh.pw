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

function serializeYamlScalar(value: unknown): string {
  if (value === null || value === undefined) return "null"
  if (typeof value === "boolean" || typeof value === "number") return String(value)
  if (Array.isArray(value)) {
    return `[${value.map((v) => serializeYamlScalar(v)).join(", ")}]`
  }
  return JSON.stringify(String(value))
}

function appendYamlEntry(lines: string[], key: string, value: unknown, indent = 0): void {
  if (value === undefined) return
  const pad = "  ".repeat(indent)
  if (value !== null && typeof value === "object" && !Array.isArray(value)) {
    const entries = Object.entries(value as Record<string, unknown>).filter(
      ([, v]) => v !== undefined,
    )
    if (entries.length === 0) return
    lines.push(`${pad}${key}:`)
    for (const [subKey, subVal] of entries) {
      appendYamlEntry(lines, subKey, subVal, indent + 1)
    }
    return
  }
  lines.push(`${pad}${key}: ${serializeYamlScalar(value)}`)
}

export function formatFrontmatterMarkdown(meta: Record<string, unknown>, body: string): string {
  const lines: string[] = ["---"]
  for (const [key, value] of Object.entries(meta)) {
    appendYamlEntry(lines, key, value, 0)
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
