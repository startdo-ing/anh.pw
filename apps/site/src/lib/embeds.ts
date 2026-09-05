export interface EmbedInfo {
  provider: "vietcotuong" | "youtube" | "generic"
  embedUrl: string
  aspectRatio: string
  maxWidth: string
  allow?: string
}

/**
 * Resolve an embed URL (VietCoTuong, YouTube, etc.) to its proper iframe attributes.
 */
export function resolveEmbed(url: string): EmbedInfo | null {
  try {
    const trimmed = url.trim()
    if (!trimmed) return null
    const u = new URL(trimmed)

    // 1. VietCoTuong
    if (
      u.hostname === "share.vietcotuong.com" ||
      u.hostname === "vietcotuong.com" ||
      u.hostname.endsWith(".vietcotuong.com")
    ) {
      const gameMatch = u.pathname.match(/\/(?:game|embed)\/([a-zA-Z0-9_-]+)/)
      if (gameMatch?.[1]) {
        return {
          provider: "vietcotuong",
          embedUrl: `https://share.vietcotuong.com/game/${gameMatch[1]}`,
          aspectRatio: "5/4",
          maxWidth: "720px",
          allow: "fullscreen",
        }
      }
    }

    // 2. YouTube
    if (
      u.hostname === "www.youtube.com" ||
      u.hostname === "youtube.com" ||
      u.hostname === "m.youtube.com" ||
      u.hostname === "youtu.be"
    ) {
      let videoId = ""
      if (u.hostname === "youtu.be") {
        videoId = u.pathname.slice(1).split("?")[0]
      } else if (u.pathname.startsWith("/embed/")) {
        videoId = u.pathname.replace("/embed/", "").split("?")[0]
      } else if (u.pathname.startsWith("/shorts/")) {
        videoId = u.pathname.replace("/shorts/", "").split("?")[0]
      } else {
        videoId = u.searchParams.get("v") ?? ""
      }

      if (videoId) {
        return {
          provider: "youtube",
          embedUrl: `https://www.youtube-nocookie.com/embed/${videoId}`,
          aspectRatio: "16/9",
          maxWidth: "720px",
          allow:
            "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share",
        }
      }
    }

    // 3. Generic HTTP(S) URL
    if (u.protocol === "http:" || u.protocol === "https:") {
      return {
        provider: "generic",
        embedUrl: trimmed,
        aspectRatio: "16/9",
        maxWidth: "720px",
        allow: "fullscreen",
      }
    }

    return null
  } catch {
    return null
  }
}

/**
 * Render an HTML iframe string for an embed URL.
 */
export function renderEmbedHtml(url: string): string | null {
  const embed = resolveEmbed(url)
  if (!embed) return null

  const style = `width:100%;max-width:${embed.maxWidth};aspect-ratio:${embed.aspectRatio};border:0`
  const allowAttr = embed.allow ? ` allow="${embed.allow}"` : ""

  return `<div class="embed-responsive embed--${embed.provider}"><iframe src="${embed.embedUrl}" style="${style}" loading="lazy"${allowAttr} allowfullscreen></iframe></div>`
}

/**
 * Extract the src URL from raw pasted iframe HTML string, if present.
 */
export function extractIframeSrc(text: string): string | null {
  if (!text?.includes("<iframe")) return null
  const match = text.match(/<iframe\s+[^>]*src=["']([^"']+)["']/i)
  return match?.[1]?.trim() ?? null
}

/**
 * Convert raw iframe HTML tags in a text string to clean Markdown embed syntax @[embed](url).
 */
export function convertIframeToMarkdown(text: string): string {
  return text.replace(/<iframe\s+[^>]*src=["']([^"']+)["'][^>]*>[\s\S]*?<\/iframe>/gi, (_, src) => {
    return `@[embed](${src.trim()})`
  })
}

/**
 * Pre-process Markdown source text, turning embed markers and standalone embed URLs
 * into responsive iframes, preserving code blocks.
 */
export function transformMarkdownEmbeds(source: string): string {
  if (!source) return ""

  // Split by code fences (``` or ~~~) to avoid transforming inside code blocks
  const parts = source.split(/(```[\s\S]*?```|~~~[\s\S]*?~~~)/g)

  return parts
    .map((part, index) => {
      // Odd indices are code blocks; keep verbatim
      if (index % 2 === 1) return part

      let res = part

      // 1. @[embed](url), @[vietcotuong](url), @[youtube](url)
      res = res.replace(
        /^[ \t]*@\[(?:embed|vietcotuong|youtube)\]\((https?:\/\/[^\s)]+)\)[ \t]*$/gim,
        (_, url) => renderEmbedHtml(url) ?? `@[embed](${url})`,
      )

      // 2. ::embed[url]
      res = res.replace(
        /^[ \t]*::embed\[(https?:\/\/[^\s\]]+)\][ \t]*$/gim,
        (_, url) => renderEmbedHtml(url) ?? `::embed[${url}]`,
      )

      // 3. Standalone known embed URL on its own line (VietCoTuong or YouTube)
      res = res.replace(
        /^[ \t]*(https?:\/\/(?:share\.vietcotuong\.com\/game\/|vietcotuong\.com\/(?:game|embed)\/|(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/))[a-zA-Z0-9_.-]+(?:\?[^\s]*)?)[ \t]*$/gim,
        (_, url) => {
          const embed = resolveEmbed(url)
          if (embed && embed.provider !== "generic") {
            return renderEmbedHtml(url) ?? url
          }
          return url
        },
      )

      return res
    })
    .join("")
}

/**
 * Transform rendered HTML from Carta / Remark where embed syntax became anchor tags.
 */
export function transformHtmlEmbeds(html: string): string {
  if (!html) return ""

  let res = html

  // 1. Matches <p>@<a href="URL">...</a></p> or <p>@[embed](<a href="URL">...</a>)</p>
  res = res.replace(
    /<p>\s*(?:@|@\[(?:embed|vietcotuong|youtube)\]\(?)\s*<a\s+[^>]*href=["']([^"']+)["'][^>]*>[\s\S]*?<\/a>\)?\s*<\/p>/gi,
    (match, url) => renderEmbedHtml(url) ?? match,
  )

  // 2. Matches <p>::embed\[<a href="URL">...</a>\]<\/p>
  res = res.replace(
    /<p>\s*::embed\[\s*<a\s+[^>]*href=["']([^"']+)["'][^>]*>[\s\S]*?<\/a>\s*\]\s*<\/p>/gi,
    (match, url) => renderEmbedHtml(url) ?? match,
  )

  // 3. Matches standalone link on its own line: <p><a href="URL">URL</a></p> (only for recognized providers)
  res = res.replace(
    /<p>\s*<a\s+[^>]*href=["'](https?:\/\/[^"']+)["'][^>]*>\s*\1\s*<\/a>\s*<\/p>/gi,
    (match, url) => {
      const embed = resolveEmbed(url)
      if (embed && embed.provider !== "generic") {
        return renderEmbedHtml(url) ?? match
      }
      return match
    },
  )

  return res
}
