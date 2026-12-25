import { describe, expect, it } from "bun:test"
import {
  absoluteUrl,
  buildAtomXml,
  buildRobotsTxt,
  buildRssXml,
  buildSitemapXml,
  escapeXml,
  type SyndicationChannel,
} from "./syndication"

const NOW = new Date("2026-12-25T00:00:00Z")

function channel(overrides: Partial<SyndicationChannel> = {}): SyndicationChannel {
  return {
    title: "anh.pw — Brian Cao",
    description: "Notes & links",
    siteUrl: "https://anh.pw",
    selfUrl: "https://anh.pw/rss.xml",
    language: "vi",
    author: "Brian Cao",
    entries: [
      {
        id: "1",
        title: 'Thiết kế <bình thản> & "ít hộp"',
        url: "https://anh.pw/posts/thiet-ke?a=1&b=2",
        summary: "Bớt đi một đường viền.",
        publishedAt: new Date("2026-12-24T03:00:00Z"),
        categories: ["thiết kế", "ui & ux"],
        imageUrl: "https://cdn.anh.pw/a.png",
      },
      {
        id: "2",
        title: "Older",
        url: "https://anh.pw/quotes/older",
        summary: "",
        publishedAt: new Date("2026-12-01T03:00:00Z"),
      },
    ],
    ...overrides,
  }
}

describe("escapeXml", () => {
  it("escapes the five XML entities", () => {
    expect(escapeXml(`<a href="x">Tom & 'Jerry'</a>`)).toBe(
      "&lt;a href=&quot;x&quot;&gt;Tom &amp; &apos;Jerry&apos;&lt;/a&gt;",
    )
  })

  it("drops control characters that would make the document unparseable", () => {
    expect(escapeXml("a\u0000b\u0008c\u001Fd\te\nf")).toBe("abcd\te\nf")
  })
})

describe("absoluteUrl", () => {
  it("joins paths and leaves absolute URLs alone", () => {
    expect(absoluteUrl("https://anh.pw/", "/posts/a")).toBe("https://anh.pw/posts/a")
    expect(absoluteUrl("https://anh.pw", "posts/a")).toBe("https://anh.pw/posts/a")
    expect(absoluteUrl("https://anh.pw", "https://cdn.x/y.png")).toBe("https://cdn.x/y.png")
  })
})

describe("buildRssXml", () => {
  const xml = buildRssXml(channel(), NOW)

  it("is a well-formed RSS 2.0 document with a self link", () => {
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true)
    expect(xml).toContain('<rss version="2.0"')
    expect(xml).toContain(
      '<atom:link href="https://anh.pw/rss.xml" rel="self" type="application/rss+xml" />',
    )
    expect(xml).toContain("<language>vi</language>")
    expect(xml.match(/<item>/g)?.length).toBe(2)
    expect(xml.match(/<\/item>/g)?.length).toBe(2)
  })

  it("escapes titles, links and categories", () => {
    expect(xml).toContain("<title>Thiết kế &lt;bình thản&gt; &amp; &quot;ít hộp&quot;</title>")
    expect(xml).toContain("<link>https://anh.pw/posts/thiet-ke?a=1&amp;b=2</link>")
    expect(xml).toContain("<category>ui &amp; ux</category>")
    expect(xml).not.toContain("<bình thản>")
  })

  it("uses RFC 822 dates and the newest entry as the build date", () => {
    expect(xml).toContain("<pubDate>Thu, 24 Dec 2026 03:00:00 GMT</pubDate>")
    expect(xml).toContain("<lastBuildDate>Thu, 24 Dec 2026 03:00:00 GMT</lastBuildDate>")
  })

  it("omits an empty description and adds an enclosure only for http images", () => {
    expect(xml.match(/<description>/g)?.length).toBe(2) // channel + first item
    expect(xml).toContain(
      '<enclosure url="https://cdn.anh.pw/a.png" type="image/png" length="0" />',
    )
    const inline = buildRssXml(
      channel({
        entries: [
          {
            id: "x",
            title: "Inline",
            url: "https://anh.pw/posts/x",
            summary: "",
            publishedAt: NOW,
            imageUrl: "data:image/svg+xml;utf8,<svg/>",
          },
        ],
      }),
      NOW,
    )
    expect(inline).not.toContain("<enclosure")
  })

  it("still renders a valid channel with no entries", () => {
    const empty = buildRssXml(channel({ entries: [] }), NOW)
    expect(empty).not.toContain("<item>")
    expect(empty).toContain("<lastBuildDate>Fri, 25 Dec 2026 00:00:00 GMT</lastBuildDate>")
    expect(empty.trimEnd().endsWith("</rss>")).toBe(true)
  })
})

describe("buildAtomXml", () => {
  const xml = buildAtomXml(channel({ selfUrl: "https://anh.pw/atom.xml" }), NOW)

  it("is an Atom 1.0 feed with ids, self link and author", () => {
    expect(xml).toContain('<feed xmlns="http://www.w3.org/2005/Atom" xml:lang="vi">')
    expect(xml).toContain(
      '<link rel="self" type="application/atom+xml" href="https://anh.pw/atom.xml" />',
    )
    expect(xml).toContain("<id>https://anh.pw/</id>")
    expect(xml).toContain("<name>Brian Cao</name>")
    expect(xml.match(/<entry>/g)?.length).toBe(2)
  })

  it("uses ISO dates and escapes attribute values", () => {
    expect(xml).toContain("<published>2026-12-24T03:00:00.000Z</published>")
    expect(xml).toContain("<updated>2026-12-24T03:00:00.000Z</updated>")
    expect(xml).toContain('href="https://anh.pw/posts/thiet-ke?a=1&amp;b=2"')
    expect(xml).toContain('<category term="ui &amp; ux" />')
  })
})

describe("buildSitemapXml", () => {
  it("lists each URL once, with lastmod when known", () => {
    const xml = buildSitemapXml([
      { loc: "https://anh.pw/" },
      { loc: "https://anh.pw/posts/a?x=1&y=2", lastmod: new Date("2026-12-24T03:00:00Z") },
      { loc: "https://anh.pw/" },
      { loc: "" },
      { loc: "https://anh.pw/bad-date", lastmod: new Date("nope") },
    ])
    expect(xml.match(/<url>/g)?.length).toBe(3)
    expect(xml).toContain(
      "<loc>https://anh.pw/posts/a?x=1&amp;y=2</loc><lastmod>2026-12-24T03:00:00.000Z</lastmod>",
    )
    expect(xml).toContain("<url><loc>https://anh.pw/bad-date</loc></url>")
  })
})

describe("buildRobotsTxt", () => {
  const txt = buildRobotsTxt("https://anh.pw/")

  it("points at the sitemap and keeps crawlers out of the private areas", () => {
    expect(txt).toContain("Sitemap: https://anh.pw/sitemap.xml")
    for (const path of ["/dash", "/auth/", "/api/dash", "/api/notes", "/api/agent", "/notes$"]) {
      expect(txt).toContain(`Disallow: ${path}`)
    }
  })

  it("leaves public pages and public notes crawlable", () => {
    expect(txt).toContain("Allow: /")
    expect(txt).not.toContain("Disallow: /notes/")
    expect(txt).not.toContain("Disallow: /posts")
    expect(txt).not.toMatch(/^Disallow: \/$/m)
  })
})
