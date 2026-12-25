import { describe, expect, it } from "bun:test"
import {
  assertSafeUrl,
  extractCandidatePageImages,
  extractReadableHtmlText,
  extractResearchUrls,
  isPrivateOrLocalAddress,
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
