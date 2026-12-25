/**
 * RSS 2.0, Atom 1.0 and sitemap builders. Pure string builders: the endpoints decide what is
 * public and pass only that in, so nothing here can reach private content.
 */

export interface SyndicationEntry {
  /** Stable identifier (never shown). */
  id: string
  title: string
  /** Absolute URL of the entry on this site. */
  url: string
  /** Plain-text summary. */
  summary: string
  publishedAt: Date
  updatedAt?: Date
  categories?: string[]
  /** Absolute image URL, when the entry has a cover. */
  imageUrl?: string | null
}

export interface SyndicationChannel {
  title: string
  description: string
  /** Absolute site URL without a trailing slash. */
  siteUrl: string
  /** Absolute URL of the feed document itself. */
  selfUrl: string
  language: string
  author: string
  entries: SyndicationEntry[]
}

export interface SitemapUrl {
  loc: string
  lastmod?: Date | null
}

/** XML 1.0 forbids most C0 control characters outright; an escaped one is still a fatal parse error. */
function isXmlChar(code: number): boolean {
  if (code === 0x9 || code === 0xa || code === 0xd) return true
  return code >= 0x20 && code !== 0xfffe && code !== 0xffff
}

function stripInvalidXmlChars(value: string): string {
  let out = ""
  for (let i = 0; i < value.length; i++) {
    if (isXmlChar(value.charCodeAt(i))) out += value[i]
  }
  return out
}

export function escapeXml(value: string): string {
  return stripInvalidXmlChars(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;")
}

/** Join a path onto the site origin; absolute URLs pass through untouched. */
export function absoluteUrl(siteUrl: string, pathOrUrl: string): string {
  if (/^https?:\/\//i.test(pathOrUrl)) return pathOrUrl
  const base = siteUrl.replace(/\/+$/, "")
  return `${base}${pathOrUrl.startsWith("/") ? "" : "/"}${pathOrUrl}`
}

function latestDate(entries: SyndicationEntry[], fallback: Date): Date {
  let latest = 0
  for (const entry of entries) {
    const time = (entry.updatedAt ?? entry.publishedAt).getTime()
    if (Number.isFinite(time) && time > latest) latest = time
  }
  return latest > 0 ? new Date(latest) : fallback
}

function imageMime(url: string): string {
  const path = url.split(/[?#]/)[0]?.toLowerCase() ?? ""
  if (path.endsWith(".png")) return "image/png"
  if (path.endsWith(".webp")) return "image/webp"
  if (path.endsWith(".gif")) return "image/gif"
  if (path.endsWith(".avif")) return "image/avif"
  if (path.endsWith(".svg")) return "image/svg+xml"
  return "image/jpeg"
}

/** Only real http(s) images are worth advertising to a feed reader. */
function feedImage(url: string | null | undefined): string | null {
  return url && /^https?:\/\//i.test(url) ? url : null
}

export function buildRssXml(channel: SyndicationChannel, now = new Date()): string {
  const items = channel.entries
    .map((entry) => {
      const image = feedImage(entry.imageUrl)
      return [
        "    <item>",
        `      <title>${escapeXml(entry.title)}</title>`,
        `      <link>${escapeXml(entry.url)}</link>`,
        `      <guid isPermaLink="true">${escapeXml(entry.url)}</guid>`,
        `      <pubDate>${entry.publishedAt.toUTCString()}</pubDate>`,
        entry.summary ? `      <description>${escapeXml(entry.summary)}</description>` : "",
        ...(entry.categories ?? []).map((c) => `      <category>${escapeXml(c)}</category>`),
        image
          ? `      <enclosure url="${escapeXml(image)}" type="${imageMime(image)}" length="0" />`
          : "",
        "    </item>",
      ]
        .filter(Boolean)
        .join("\n")
    })
    .join("\n")

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
    "  <channel>",
    `    <title>${escapeXml(channel.title)}</title>`,
    `    <link>${escapeXml(channel.siteUrl)}/</link>`,
    `    <description>${escapeXml(channel.description)}</description>`,
    `    <language>${escapeXml(channel.language)}</language>`,
    `    <lastBuildDate>${latestDate(channel.entries, now).toUTCString()}</lastBuildDate>`,
    `    <atom:link href="${escapeXml(channel.selfUrl)}" rel="self" type="application/rss+xml" />`,
    items,
    "  </channel>",
    "</rss>",
    "",
  ]
    .filter((line, index, all) => line !== "" || index === all.length - 1)
    .join("\n")
}

export function buildAtomXml(channel: SyndicationChannel, now = new Date()): string {
  const entries = channel.entries
    .map((entry) => {
      const image = feedImage(entry.imageUrl)
      return [
        "  <entry>",
        `    <title>${escapeXml(entry.title)}</title>`,
        `    <link rel="alternate" type="text/html" href="${escapeXml(entry.url)}" />`,
        `    <id>${escapeXml(entry.url)}</id>`,
        `    <published>${entry.publishedAt.toISOString()}</published>`,
        `    <updated>${(entry.updatedAt ?? entry.publishedAt).toISOString()}</updated>`,
        entry.summary ? `    <summary>${escapeXml(entry.summary)}</summary>` : "",
        ...(entry.categories ?? []).map((c) => `    <category term="${escapeXml(c)}" />`),
        image
          ? `    <link rel="enclosure" type="${imageMime(image)}" href="${escapeXml(image)}" />`
          : "",
        "  </entry>",
      ]
        .filter(Boolean)
        .join("\n")
    })
    .join("\n")

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<feed xmlns="http://www.w3.org/2005/Atom" xml:lang="${escapeXml(channel.language)}">`,
    `  <title>${escapeXml(channel.title)}</title>`,
    `  <subtitle>${escapeXml(channel.description)}</subtitle>`,
    `  <link rel="alternate" type="text/html" href="${escapeXml(channel.siteUrl)}/" />`,
    `  <link rel="self" type="application/atom+xml" href="${escapeXml(channel.selfUrl)}" />`,
    `  <id>${escapeXml(channel.siteUrl)}/</id>`,
    `  <updated>${latestDate(channel.entries, now).toISOString()}</updated>`,
    "  <author>",
    `    <name>${escapeXml(channel.author)}</name>`,
    `    <uri>${escapeXml(channel.siteUrl)}/about</uri>`,
    "  </author>",
    entries,
    "</feed>",
    "",
  ]
    .filter((line, index, all) => line !== "" || index === all.length - 1)
    .join("\n")
}

export function buildSitemapXml(urls: SitemapUrl[]): string {
  const seen = new Set<string>()
  const rows: string[] = []
  for (const url of urls) {
    if (!url.loc || seen.has(url.loc)) continue
    seen.add(url.loc)
    const lastmod =
      url.lastmod && Number.isFinite(url.lastmod.getTime())
        ? `<lastmod>${url.lastmod.toISOString()}</lastmod>`
        : ""
    rows.push(`  <url><loc>${escapeXml(url.loc)}</loc>${lastmod}</url>`)
  }
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...rows,
    "</urlset>",
    "",
  ].join("\n")
}

export function buildRobotsTxt(siteUrl: string): string {
  return [
    "User-agent: *",
    "Allow: /",
    // The owner's desk, sign-in and write APIs: nothing for a crawler there.
    "Disallow: /dash",
    "Disallow: /auth/",
    "Disallow: /setup/",
    "Disallow: /me",
    "Disallow: /notes$",
    "Disallow: /api/dash",
    "Disallow: /api/notes",
    "Disallow: /api/agent",
    "Disallow: /api/me",
    "",
    `Sitemap: ${siteUrl.replace(/\/+$/, "")}/sitemap.xml`,
    "",
  ].join("\n")
}
