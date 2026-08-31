import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import sharp from "sharp"

export interface OgImageOptions {
  title: string
  description?: string | null
  type?: string | null
  date?: string | null
  tags?: string[]
}

const TYPE_LABELS: Record<string, { label: string; icon: string }> = {
  post: { label: "POST", icon: "✏️" },
  article: { label: "ARTICLE", icon: "📰" },
  image: { label: "IMAGE", icon: "📸" },
  link: { label: "LINK", icon: "🔗" },
  code: { label: "CODE", icon: "💻" },
  video: { label: "VIDEO", icon: "🎥" },
  quote: { label: "QUOTE", icon: "🗨️" },
}

let cachedAvatarBase64: string | null = null

function getAvatarBase64(): string {
  if (cachedAvatarBase64) return cachedAvatarBase64
  try {
    const avatarPath = fileURLToPath(
      new URL("../../../public/images/brian-avatar.jpg", import.meta.url),
    )
    const buffer = readFileSync(avatarPath)
    cachedAvatarBase64 = `data:image/jpeg;base64,${buffer.toString("base64")}`
    return cachedAvatarBase64
  } catch {
    return ""
  }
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
  const words = text.trim().split(/\s+/)
  const lines: string[] = []
  let currentLine = ""

  for (const word of words) {
    if (!currentLine) {
      currentLine = word
    } else if (currentLine.length + 1 + word.length <= maxCharsPerLine) {
      currentLine += ` ${word}`
    } else {
      lines.push(currentLine)
      currentLine = word
      if (lines.length === maxLines - 1) break
    }
  }

  if (currentLine && lines.length < maxLines) {
    lines.push(currentLine)
  }

  // If text exceeded capacity, append ellipsis to last line
  const totalWordsInLines = lines.reduce((acc, l) => acc + l.split(/\s+/).length, 0)
  if (totalWordsInLines < words.length && lines.length > 0) {
    let lastLine = lines[lines.length - 1]
    if (lastLine.length + 1 <= maxCharsPerLine) {
      lastLine += "…"
    } else {
      lastLine = `${lastLine.slice(0, maxCharsPerLine - 1).trimEnd()}…`
    }
    lines[lines.length - 1] = lastLine
  }

  return lines
}

export function buildOgSvg(options: OgImageOptions): string {
  const { title, description, type, date, tags = [] } = options
  const avatarData = getAvatarBase64()

  const typeInfo = type ? TYPE_LABELS[type.toLowerCase()] : null
  const badgeText = typeInfo ? `${typeInfo.icon} ${typeInfo.label}` : "ANH.PW"

  // Title wrapping: shorter text can use larger font
  const titleLen = title.length
  const titleFontSize = titleLen > 60 ? 44 : titleLen > 35 ? 50 : 56
  const titleLineHeight = titleFontSize + 12
  const maxTitleChars = titleFontSize === 56 ? 28 : titleFontSize === 50 ? 32 : 36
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
    ? 180 + (3 - Math.min(titleLines.length, 3)) * 10
    : 210 + (3 - Math.min(titleLines.length, 3)) * 15

  const titleEndY = titleStartY + (titleLines.length - 1) * titleLineHeight
  const descStartY = titleEndY + 42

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
  ${
    avatarData
      ? `<image href="${avatarData}" x="66" y="${headerY - 26}" width="52" height="52" clip-path="url(#avatar-clip)" preserveAspectRatio="xMidYMid slice" />`
      : `<circle cx="92" cy="${headerY}" r="26" fill="#33312c" stroke="#4d4a43" stroke-width="1" />
         <text x="92" y="${headerY + 7}" font-family="Inter, -apple-system, sans-serif" font-size="20" font-weight="700" fill="#e8e6e1" text-anchor="middle">BC</text>`
  }
  <circle cx="92" cy="${headerY}" r="26" fill="none" stroke="#4d4a43" stroke-width="1.5" />

  <text x="132" y="${headerY - 3}" font-family="Inter, -apple-system, sans-serif" font-size="21" font-weight="700" fill="#f7f6f3" letter-spacing="-0.01em">Brian Cao</text>
  <text x="132" y="${headerY + 18}" font-family="Inter, -apple-system, sans-serif" font-size="16" font-weight="500" fill="#9a9288" letter-spacing="0.02em">anh.pw</text>

  <!-- Header: Type Badge -->
  <g transform="translate(1000, ${headerY - 18})">
    <rect x="-10" y="0" width="120" height="36" rx="8" fill="#292825" stroke="#3d3a36" stroke-width="1" />
    <text x="50" y="23" font-family="Inter, -apple-system, sans-serif" font-size="14" font-weight="700" fill="#d4786a" letter-spacing="0.05em" text-anchor="middle">${escapeXml(badgeText)}</text>
  </g>

  <!-- Title -->
  <text x="80" y="${titleStartY}" font-family="Inter, -apple-system, sans-serif" font-size="${titleFontSize}" font-weight="700" fill="#f7f6f3" letter-spacing="-0.02em">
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
      ? `<text x="80" y="${descStartY}" font-family="Inter, -apple-system, sans-serif" font-size="${descFontSize}" font-weight="400" fill="#9a9288" line-height="${descLineHeight}">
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
  <text x="80" y="546" font-family="Inter, -apple-system, sans-serif" font-size="17" font-weight="500" fill="#706a60" letter-spacing="0.02em">${escapeXml(footerMeta)}</text>
  <text x="1120" y="546" font-family="Inter, -apple-system, sans-serif" font-size="17" font-weight="600" fill="#d4786a" text-anchor="end" letter-spacing="0.02em">anh.pw ↗</text>
</svg>
`.trim()
}

export async function generateOgImage(options: OgImageOptions): Promise<Buffer> {
  const svg = buildOgSvg(options)
  return sharp(Buffer.from(svg)).png().toBuffer()
}
