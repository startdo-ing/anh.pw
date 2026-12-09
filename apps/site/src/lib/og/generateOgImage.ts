import { existsSync, mkdirSync, renameSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Resvg } from "@resvg/resvg-js"
import { AVATAR_DATA_URI } from "./assets/avatar"
import { FONT_INTER_400_BASE64, FONT_INTER_700_BASE64 } from "./assets/font"

export interface OgImageOptions {
  title: string
  description?: string | null
  type?: string | null
  date?: string | null
  tags?: string[]
}

const TYPE_LABELS: Record<string, string> = {
  post: "POST",
  article: "ARTICLE",
  image: "IMAGE",
  link: "LINK",
  code: "CODE",
  video: "VIDEO",
  quote: "QUOTE",
  note: "NOTE",
  seedling: "SEEDLING",
  budding: "BUDDING",
  evergreen: "EVERGREEN",
  now: "NOW",
  features: "FEATURES",
  shelf: "SHELF",
  ask: "ASK ANH.PW",
}

let cachedFontDir: string | null = null

function ensureFontDir(): string {
  if (cachedFontDir && existsSync(cachedFontDir)) {
    return cachedFontDir
  }

  const dir = join(tmpdir(), "anh-pw-og-fonts")
  mkdirSync(dir, { recursive: true })

  const fonts = [
    { name: "Inter-Regular.ttf", b64: FONT_INTER_400_BASE64 },
    { name: "Inter-Bold.ttf", b64: FONT_INTER_700_BASE64 },
  ]

  for (const f of fonts) {
    const filePath = join(dir, f.name)
    if (!existsSync(filePath)) {
      const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`
      writeFileSync(tmpPath, Buffer.from(f.b64, "base64"))
      renameSync(tmpPath, filePath)
    }
  }

  cachedFontDir = dir
  return cachedFontDir
}

export function escapeXml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;")
}

export function wrapText(text: string, maxCharsPerLine: number, maxLines: number): string[] {
  const rawWords = text.trim().split(/\s+/).filter(Boolean)
  if (rawWords.length === 0) return []

  // Split overly long tokens (e.g. CJK or URLs) so they wrap cleanly
  const words: string[] = []
  for (const word of rawWords) {
    if (word.length <= maxCharsPerLine) {
      words.push(word)
    } else {
      for (let i = 0; i < word.length; i += maxCharsPerLine) {
        words.push(word.slice(i, i + maxCharsPerLine))
      }
    }
  }

  const lines: string[] = []
  let currentLine = ""
  let truncated = false

  for (let i = 0; i < words.length; i++) {
    const word = words[i] ?? ""
    if (!currentLine) {
      currentLine = word
    } else if (currentLine.length + 1 + word.length <= maxCharsPerLine) {
      currentLine += ` ${word}`
    } else {
      lines.push(currentLine)
      if (lines.length === maxLines) {
        truncated = true
        currentLine = ""
        break
      }
      currentLine = word
    }
  }

  if (currentLine && lines.length < maxLines) {
    lines.push(currentLine)
  } else if (currentLine) {
    truncated = true
  }

  if (truncated && lines.length > 0) {
    const lastIdx = lines.length - 1
    let lastLine = lines[lastIdx] ?? ""
    if (lastLine.length + 1 <= maxCharsPerLine) {
      lastLine += "…"
    } else {
      lastLine = `${lastLine.slice(0, Math.max(1, maxCharsPerLine - 1)).trimEnd()}…`
    }
    lines[lastIdx] = lastLine
  }

  return lines
}

export function buildOgSvg(options: OgImageOptions): string {
  const { title, description, type, date, tags = [] } = options

  const badgeText = (type ? TYPE_LABELS[type.toLowerCase()] : null) ?? "ANH.PW"

  // Title wrapping: shorter text can use larger font
  const titleLen = title.length
  const titleFontSize = titleLen > 60 ? 44 : titleLen > 35 ? 50 : 58
  const titleLineHeight = titleFontSize + 14
  const maxTitleChars = titleFontSize === 58 ? 26 : titleFontSize === 50 ? 32 : 36
  const maxTitleLines = description ? 3 : 4
  const titleLines = wrapText(title, maxTitleChars, maxTitleLines)

  // Description wrapping
  const hasDesc = Boolean(description?.trim())
  const descFontSize = 24
  const descLineHeight = 36
  const descLines = hasDesc ? wrapText(description ?? "", 52, 2) : []

  // Vertical layout positioning
  const headerY = 100
  const titleStartY = description
    ? 190 + (3 - Math.min(titleLines.length, 3)) * 12
    : 220 + (3 - Math.min(titleLines.length, 3)) * 15

  const titleEndY = titleStartY + (titleLines.length - 1) * titleLineHeight
  const descStartY = titleEndY + 44

  // Footer metadata (date or tags)
  let footerMeta = ""
  if (tags.length > 0) {
    footerMeta = tags
      .slice(0, 4)
      .map((t) => `#${t.toLowerCase().replace(/\s+/g, "-")}`)
      .join("  ")
  } else if (date) {
    footerMeta = date
  } else {
    footerMeta = "anh.pw — Brian Cao's Online Corner"
  }

  return `
<svg width="1200" height="630" viewBox="0 0 1200 630" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="bg-grad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#191918" />
      <stop offset="50%" stop-color="#141413" />
      <stop offset="100%" stop-color="#0f0f0e" />
    </linearGradient>
    <linearGradient id="card-grad" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#242320" />
      <stop offset="100%" stop-color="#1c1b19" />
    </linearGradient>
    <linearGradient id="accent-grad" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#d4786a" />
      <stop offset="100%" stop-color="#b55c4d" />
    </linearGradient>
    <clipPath id="avatar-clip">
      <circle cx="92" cy="${headerY}" r="26" />
    </clipPath>
  </defs>

  <!-- Canvas Background -->
  <rect width="1200" height="630" fill="url(#bg-grad)" />

  <!-- Inner Card -->
  <rect x="44" y="44" width="1112" height="542" rx="20" fill="url(#card-grad)" stroke="#33312c" stroke-width="1.5" />

  <!-- Accent Top Border -->
  <rect x="44" y="44" width="1112" height="4" rx="2" fill="url(#accent-grad)" />

  <!-- Header: Avatar + Site Info -->
  <image href="${AVATAR_DATA_URI}" x="66" y="${headerY - 26}" width="52" height="52" clip-path="url(#avatar-clip)" preserveAspectRatio="xMidYMid slice" />
  <circle cx="92" cy="${headerY}" r="26" fill="none" stroke="#4d4a43" stroke-width="1.5" />

  <text x="132" y="${headerY - 4}" font-family="Inter" font-size="21" font-weight="700" fill="#f7f6f3">Brian Cao</text>
  <text x="132" y="${headerY + 18}" font-family="Inter" font-size="16" font-weight="500" fill="#9a9288">anh.pw</text>

  <!-- Header: Type Badge -->
  <g transform="translate(970, ${headerY - 18})">
    <rect x="0" y="0" width="150" height="36" rx="8" fill="#292825" stroke="#3d3a36" stroke-width="1" />
    <text x="75" y="23" font-family="Inter" font-size="14" font-weight="700" fill="#d4786a" text-anchor="middle">${escapeXml(badgeText)}</text>
  </g>

  ${
    type?.toLowerCase() === "quote"
      ? `<text x="74" y="${titleStartY - 36}" font-family="Inter" font-size="72" font-weight="700" fill="#b55c4d" opacity="0.55">“</text>`
      : ""
  }

  <!-- Title -->
  <text x="80" y="${titleStartY}" font-family="Inter" font-size="${titleFontSize}" font-weight="700" fill="#f7f6f3">
    ${titleLines
      .map(
        (line, idx) =>
          `<tspan x="80" dy="${idx === 0 ? 0 : titleLineHeight}">${escapeXml(line)}</tspan>`,
      )
      .join("\n    ")}
  </text>

  <!-- Description / Excerpt -->
  ${
    descLines.length > 0
      ? `<text x="80" y="${descStartY}" font-family="Inter" font-size="${descFontSize}" font-weight="400" fill="#9a9288">
    ${descLines
      .map(
        (line, idx) =>
          `<tspan x="80" dy="${idx === 0 ? 0 : descLineHeight}">${escapeXml(line)}</tspan>`,
      )
      .join("\n    ")}
  </text>`
      : ""
  }

  <!-- Footer Divider -->
  <line x1="80" y1="510" x2="1120" y2="510" stroke="#33312c" stroke-width="1" />

  <!-- Footer Metadata -->
  <text x="80" y="546" font-family="Inter" font-size="17" font-weight="500" fill="#706a60">${escapeXml(footerMeta)}</text>
  <text x="1120" y="546" font-family="Inter" font-size="17" font-weight="600" fill="#d4786a" text-anchor="end">anh.pw ↗</text>
</svg>
`.trim()
}

export async function generateOgImage(options: OgImageOptions): Promise<Buffer> {
  const svg = buildOgSvg(options)
  const fontDir = ensureFontDir()

  const resvg = new Resvg(svg, {
    fitTo: {
      mode: "width",
      value: 1200,
    },
    font: {
      fontDirs: [fontDir],
      defaultFontFamily: "Inter",
      loadSystemFonts: false,
    },
  })

  const pngData = resvg.render()
  return Buffer.from(pngData.asPng())
}
