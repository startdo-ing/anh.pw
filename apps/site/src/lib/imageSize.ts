/**
 * Markdown image size syntax (Obsidian-style alias suffix on the alt text):
 *
 *   ![alt|inline](url)  inline, scaled to text height
 *   ![alt|tiny](url)    ![alt|small](url)   ![alt|medium](url)   ![alt|large](url)
 *   ![alt|350](url)     free size: width in px
 *   ![|small](url)      empty alt is fine
 *
 * Images without a suffix keep the default (responsive, full width up to the container).
 */

export const IMAGE_SIZE_PRESETS = {
  tiny: 120,
  small: 240,
  medium: 480,
  large: 720,
} as const

export type ImageSizePreset = keyof typeof IMAGE_SIZE_PRESETS
/** A preset name, `inline`, or a free width in px as a numeric string. */
export type ImageSize = ImageSizePreset | "inline" | `${number}`

export const IMAGE_SIZE_PRESET_NAMES = Object.keys(IMAGE_SIZE_PRESETS) as ImageSizePreset[]
export const MIN_FREE_IMAGE_WIDTH = 16
export const MAX_FREE_IMAGE_WIDTH = 4000

const SIZE_TOKEN_RE = /^(inline|tiny|small|medium|large|\d{1,4})$/i

export interface ParsedImageAlt {
  alt: string
  size: ImageSize | null
  /** Width in px for the size, or null for default sizing. */
  width: number | null
}

export function parseImageAlt(rawAlt: string): ParsedImageAlt {
  const idx = rawAlt.lastIndexOf("|")
  if (idx === -1) return { alt: rawAlt, size: null, width: null }
  const token = rawAlt.slice(idx + 1).trim()
  if (!SIZE_TOKEN_RE.test(token)) return { alt: rawAlt, size: null, width: null }
  const altRaw = rawAlt.slice(0, idx)
  const alt = /(?<!\\)\\$/.test(altRaw) ? altRaw.slice(0, -1) : altRaw
  const lower = token.toLowerCase()
  if (lower === "inline") {
    return { alt, size: "inline", width: null }
  }
  if (lower in IMAGE_SIZE_PRESETS) {
    const preset = lower as ImageSizePreset
    return { alt, size: preset, width: IMAGE_SIZE_PRESETS[preset] }
  }
  const width = Number(lower)
  if (width < MIN_FREE_IMAGE_WIDTH) return { alt: rawAlt, size: null, width: null }
  return { alt, size: String(width) as ImageSize, width }
}

export function clampFreeWidth(width: number): number {
  return Math.min(MAX_FREE_IMAGE_WIDTH, Math.max(MIN_FREE_IMAGE_WIDTH, Math.round(width)))
}

/** Build alt text with the given size suffix (null removes it). */
export function formatImageAlt(alt: string, size: ImageSize | null): string {
  return size ? `${alt}|${size}` : alt
}

/** Matches a markdown image: `![alt](url "title")`. Groups: 1 = alt, 2 = rest `(...)`. */
const MARKDOWN_IMAGE_RE = /!\[([^\]\n]*)\](\([^)\n]*\))/g

export interface EditorImageMatch {
  start: number
  end: number
  /** Offsets of the alt text inside the markdown source. */
  altStart: number
  altEnd: number
  alt: string
  size: ImageSize | null
}

/** Find markdown images in editor text, skipping fenced code blocks. */
export function findMarkdownImagesInText(markdown: string): EditorImageMatch[] {
  if (!markdown.includes("![")) return []
  const out: EditorImageMatch[] = []

  const fenced: Array<[number, number]> = []
  const fenceRe = /^ {0,3}(```|~~~)[^\n]*\n[\s\S]*?(?:\n {0,3}\1[^\n]*(?=\n|$)|$)/gm
  for (let m = fenceRe.exec(markdown); m; m = fenceRe.exec(markdown)) {
    fenced.push([m.index, m.index + m[0].length])
  }

  MARKDOWN_IMAGE_RE.lastIndex = 0
  for (let m = MARKDOWN_IMAGE_RE.exec(markdown); m; m = MARKDOWN_IMAGE_RE.exec(markdown)) {
    const start = m.index
    if (fenced.some(([s, e]) => start >= s && start < e)) continue
    const rawAlt = m[1] ?? ""
    const parsed = parseImageAlt(rawAlt)
    out.push({
      start,
      end: start + m[0].length,
      altStart: start + 2,
      altEnd: start + 2 + rawAlt.length,
      alt: parsed.alt,
      size: parsed.size,
    })
  }
  return out
}

/** Return `markdown` with the image's size replaced (null clears it). */
export function setImageSizeInText(
  markdown: string,
  image: Pick<EditorImageMatch, "altStart" | "altEnd" | "alt">,
  size: ImageSize | null,
): string {
  return (
    markdown.slice(0, image.altStart) +
    formatImageAlt(image.alt, size) +
    markdown.slice(image.altEnd)
  )
}

const SIZED_IMAGE_ALT_OR_CODE_RE =
  /(`+)[^\n]*?\1|!\[([^\]\n]*?)(?<!\\)\|(inline|tiny|small|medium|large|\d{1,4})\s*\](?=\()/gi

/**
 * Escape the `|` of `![alt|size](url)` as `\|` so GFM tables don't treat it as a
 * cell separator. Marked/remark unescapes it back, so the rendered alt still holds `|size`.
 * Skips fenced code blocks and inline code spans.
 */
export function escapeImageSizePipes(markdown: string): string {
  if (!markdown.includes("|") || !markdown.includes("![")) return markdown
  let fence: string | null = null
  return markdown
    .split("\n")
    .map((line) => {
      const f = /^ {0,3}(```|~~~)/.exec(line)
      if (f) {
        if (fence === null) fence = f[1] ?? null
        else if (f[1] === fence) fence = null
        return line
      }
      if (fence !== null) return line
      return line.replace(
        SIZED_IMAGE_ALT_OR_CODE_RE,
        (match, codeTicks: string | undefined, alt: string, size: string) =>
          codeTicks ? match : `![${alt}\\|${size}]`,
      )
    })
    .join("\n")
}

function escapeAttr(text: string): string {
  return text.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;")
}

const IMG_TAG_RE = /<img\b[^>]*>/gi
const ALT_ATTR_RE = /\balt="([^"]*)"/i

function decodeAttr(text: string): string {
  return text
    .replaceAll("&quot;", '"')
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&amp;", "&")
}

/** Post-process rendered HTML: strip the `|size` suffix from alt and apply the width. */
export function applyImageSizesToHtml(html: string): string {
  if (!html.includes("|")) return html
  return html.replace(IMG_TAG_RE, (tag) => {
    const altMatch = ALT_ATTR_RE.exec(tag)
    if (!altMatch) return tag
    const parsed = parseImageAlt(decodeAttr(altMatch[1] ?? ""))
    if (!parsed.size) return tag

    let next = tag
      .replace(ALT_ATTR_RE, `alt="${escapeAttr(parsed.alt)}"`)
      .replace(/\sdata-size="[^"]*"/i, "")
    if (parsed.size === "inline") {
      const inlineStyle =
        "height:1.2em;width:auto;max-width:100%;display:inline-block;vertical-align:middle;"
      next = /\bstyle="/i.test(next)
        ? next.replace(/\bstyle="/i, `style="${inlineStyle}`)
        : next.replace(/^<img\b/i, `<img style="${inlineStyle}"`)
      return next.replace(/^<img\b/i, `<img data-size="inline"`)
    }
    if (parsed.width === null) return tag
    const sizeStyle = `width:${parsed.width}px;max-width:100%;height:auto;`
    next = /\bstyle="/i.test(next)
      ? next.replace(/\bstyle="/i, `style="${sizeStyle}`)
      : next.replace(/^<img\b/i, `<img style="${sizeStyle}"`)
    return next.replace(/^<img\b/i, `<img data-size="${parsed.size}"`)
  })
}
