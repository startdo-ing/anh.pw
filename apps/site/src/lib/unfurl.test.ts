import { afterEach, describe, expect, it } from "bun:test"
import {
  assertSafeUrl,
  extractCandidatePageImages,
  extractReadableHtmlText,
  extractResearchUrls,
  isPrivateOrLocalAddress,
  unfurlUrl,
} from "./unfurl"

describe("unfurl research helpers", () => {
  it("extracts readable main article text and strips nav/scripts/styles", () => {
    const html = `
      <html>
        <head><title>Ignored</title><style>.x{color:red}</style></head>
        <body>
          <nav><a href="/">Home</a><a href="/about">About</a></nav>
          <article>
            <h1>Bun 1.3 Release</h1>
            <p>Bun is a fast all-in-one JavaScript runtime &amp; bundler.</p>
            <h2>Key Highlights</h2>
            <ul>
              <li>Faster startup time</li>
              <li>Native Redis client</li>
            </ul>
          </article>
          <footer>Copyright 2026</footer>
          <script>console.log("ignore me")</script>
        </body>
      </html>
    `
    const text = extractReadableHtmlText(html)
    expect(text).toContain("# Bun 1.3 Release")
    expect(text).toContain("Bun is a fast all-in-one JavaScript runtime & bundler.")
    expect(text).toContain("## Key Highlights")
    expect(text).toContain("- Faster startup time")
    expect(text).not.toContain("console.log")
    expect(text).not.toContain("Home")
    expect(text).not.toContain("Copyright 2026")
  })

  it("extracts meaningful page images while skipping icons, badges, svgs, and tiny thumbnails", () => {
    const baseUrl = new URL("https://example.com/posts/demo")
    const html = `
      <html>
        <body>
          <article>
            <img src="/favicon.ico" alt="icon" />
            <img src="https://img.shields.io/badge/build-passing-green.svg" alt="badge" />
            <img src="/images/tiny.png" width="32" height="32" alt="avatar" />
            <img src="/images/hero-diagram.png" alt="Architecture diagram" width="1200" height="630" />
            <img data-src="https://cdn.example.com/screenshot.webp" alt="App UI" />
          </article>
        </body>
      </html>
    `
    const images = extractCandidatePageImages(html, baseUrl)
    expect(images).toEqual([
      { url: "https://example.com/images/hero-diagram.png", alt: "Architecture diagram" },
      { url: "https://cdn.example.com/screenshot.webp", alt: "App UI" },
    ])
  })

  it("extracts unique research URLs while skipping media assets, code blocks, and link-details", () => {
    const markdown = [
      "Check out https://bun.sh/blog/bun-v1.3 and [Astro Docs](https://docs.astro.build).",
      "",
      ":::link-details[https://bun.sh/blog/bun-v1.3]",
      "title: Bun 1.3",
      "image: https://assets.anh.pw/media/preview.webp",
      ":::",
      "",
      "![screenshot](https://assets.anh.pw/media/abc/shot.png)",
      "https://example.com/photo.jpg",
      "```ts",
      'const ignored = "https://ignored-in-code.example.com"',
      "```",
    ].join("\n")

    const urls = extractResearchUrls(markdown, ["https://bun.sh/blog/bun-v1.3"])
    expect(urls).toEqual(["https://bun.sh/blog/bun-v1.3", "https://docs.astro.build/"])
  })
})

describe("private address detection (SSRF guard)", () => {
  it("flags loopback, RFC 1918, link-local, CGNAT and reserved IPv4 ranges", () => {
    for (const ip of [
      "127.0.0.1",
      "10.1.2.3",
      "172.16.0.1",
      "172.31.255.255",
      "192.168.1.1",
      "169.254.169.254",
      "100.64.0.1",
      "0.0.0.0",
      "192.0.0.8",
      "198.18.0.1",
      "224.0.0.1",
      "255.255.255.255",
    ]) {
      expect(isPrivateOrLocalAddress(ip)).toBe(true)
    }
  })

  it("allows ordinary public addresses", () => {
    for (const ip of [
      "1.1.1.1",
      "8.8.8.8",
      "172.32.0.1",
      "103.77.160.220",
      "2606:4700:4700::1111",
    ]) {
      expect(isPrivateOrLocalAddress(ip)).toBe(false)
    }
  })

  it("flags IPv6 loopback, ULA, link-local, multicast and embedded IPv4", () => {
    for (const ip of [
      "::1",
      "::",
      "fc00::1",
      "fd12:3456::1",
      "fe80::1",
      "febf::1",
      "ff02::1",
      "::ffff:127.0.0.1",
      "::ffff:7f00:1",
      "::ffff:a9fe:a9fe",
      "64:ff9b::7f00:1",
      "64:ff9b::10.0.0.1",
    ]) {
      expect(isPrivateOrLocalAddress(ip)).toBe(true)
    }
  })

  it("treats anything that is not an IP as unsafe", () => {
    expect(isPrivateOrLocalAddress("example.com")).toBe(true)
  })

  it("rejects local and private URL literals without touching the network", async () => {
    for (const url of [
      "http://localhost:3512/",
      "http://app.localhost/",
      "http://printer.local/",
      "http://127.0.0.1:5432/",
      "http://169.254.169.254/latest/meta-data/",
      "http://[::1]:3512/",
      "http://[::ffff:127.0.0.1]/",
      "http://[fd00::1]/",
      "http://user:pass@1.1.1.1/",
      "ftp://1.1.1.1/",
      "file:///etc/passwd",
    ]) {
      await expect(assertSafeUrl(url)).rejects.toThrow()
    }
  })

  it("accepts a public IP literal", async () => {
    const url = await assertSafeUrl("https://1.1.1.1/dns-query")
    expect(url.hostname).toBe("1.1.1.1")
  })
})

describe("page metadata", () => {
  const realFetch = globalThis.fetch
  afterEach(() => {
    globalThis.fetch = realFetch
  })

  /** Unfurls `html` as if a public address (an IP, so no DNS lookup) had answered with it. */
  async function unfurl(html: string) {
    globalThis.fetch = (async () =>
      new Response(html, { headers: { "content-type": "text/html" } })) as unknown as typeof fetch
    const { title, description } = await unfurlUrl("http://93.184.215.14/page")
    return { title, description }
  }

  it("reads the usual shapes: attribute order, quotes, case, entities, line breaks", async () => {
    const expected = { title: "A & B", description: "One two" }
    for (const html of [
      `<head><meta property="og:title" content="A &amp; B"><meta property="og:description" content="One  two"></head>`,
      `<head><meta content="A &#38; B" property="og:title" /><meta content='One\ntwo' name='description'/></head>`,
      `<META data-x='1' NAME="twitter:title" CONTENT='A &#x26; B'><meta charset=utf-8><meta name="twitter:description" class="y" content="One two" data-rh="true">`,
      `<head><title data-a="1">A &amp; <b>B</b></title><meta name="description" content="One two"></head>`,
      `<head><title>No</title><meta property="og:title" content=""><meta name="twitter:title" content="A & B"><meta name=description content="One two"></head>`,
    ]) {
      expect(await unfurl(html)).toEqual(expected)
    }
    expect(await unfurl("<p>nothing</p>")).toEqual({ title: null, description: null })
  })

  it("keeps the other quote and a > inside a value", async () => {
    expect(
      await unfurl(`<meta property="og:title" content="It's 2 > 1"><title>Fallback</title>`),
    ).toEqual({ title: "It's 2 > 1", description: null })
  })

  it("an impossible character reference does not lose the page", async () => {
    expect(await unfurl("<title>Fine &#99999999;</title>")).toEqual({
      title: "Fine",
      description: null,
    })
  })

  it("reads all of a large head, and body metadata near the start only", async () => {
    const filler = `<script>${"x".repeat(300 * 1024)}</script>`
    expect((await unfurl(`<head>${filler}<title>Late</title></head>`)).title).toBe("Late")
    expect((await unfurl(`<head></head>${filler}<title>Late</title>`)).title).toBeNull()
  })

  // Before: 22 s for the first one at 20 KB, growing with the cube of the length.
  it("hostile markup is read in linear time", async () => {
    const size = 20 * 1024
    for (const unit of [
      '<meta content="',
      "<meta ",
      '<meta name="og:title" ',
      '<meta content="" ',
      "<title",
      "<title>",
    ]) {
      const started = performance.now()
      await unfurl(unit.repeat(Math.floor(size / unit.length)))
      expect(performance.now() - started).toBeLessThan(500)
    }
    const megabyte = '<meta content="'.repeat(65_000)
    const started = performance.now()
    await unfurl(megabyte)
    extractReadableHtmlText(megabyte)
    expect(performance.now() - started).toBeLessThan(1_500)
  }, 60_000)

  it("readable text and images of hostile markup take linear time too", () => {
    const base = new URL("https://example.com")
    for (const unit of [
      "<!--",
      "<script>",
      "<script",
      "<h1>",
      "<li",
      "<nav>",
      "<",
      "<img",
      "<img src='",
    ]) {
      const html = unit.repeat(Math.floor((400 * 1024) / unit.length))
      const started = performance.now()
      extractReadableHtmlText(html)
      extractCandidatePageImages(html, base)
      expect(performance.now() - started).toBeLessThan(1_500)
    }
  }, 120_000)
})
