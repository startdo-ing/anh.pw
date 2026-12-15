import type { LifeStats, LifeWeekCell, LifeYearBlock } from "./lifeCalendar"
import { LIFE_CHAPTER_PALETTE, type LifeChapterDto } from "./types"

function escapeXml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;")
}

export interface ExportLifeSvgOptions {
  stats: LifeStats
  mode: "years" | "weeks"
  yearBlocks: LifeYearBlock[]
  weekCells: LifeWeekCell[]
  chapters: LifeChapterDto[]
  motto?: string
  dark?: boolean
}

/** Generate a standalone poster-quality SVG string of the Life Calendar. */
export function buildLifeCalendarSvg(options: ExportLifeSvgOptions): string {
  const { stats, mode, yearBlocks, weekCells, chapters, motto = "", dark = false } = options

  const bg = dark ? "#0f1115" : "#faf9f6"
  const fg = dark ? "#f3f4f6" : "#18181b"
  const muted = dark ? "#9ca3af" : "#71717a"
  const pastFill = dark ? "#64748b" : "#3f3f46"
  const futureFill = dark ? "#1f242d" : "#e7e5e4"
  const futureStroke = dark ? "#2e3542" : "#d6d3d1"
  const currentFill = "#f59e0b"

  const padX = 48
  const headerH = 108
  const footerH = chapters.length > 0 ? 78 : 48

  let gridW = 0
  let gridH = 0
  const rects: string[] = []
  const labels: string[] = []

  if (mode === "years") {
    const cols = 10
    const rows = Math.ceil(yearBlocks.length / cols)
    const cell = 44
    const gap = 8
    const axisW = 44
    gridW = axisW + cols * cell + (cols - 1) * gap
    gridH = rows * cell + (rows - 1) * gap

    for (let r = 0; r < rows; r++) {
      const y = headerH + r * (cell + gap) + cell / 2 + 4
      labels.push(
        `<text x="${padX + axisW - 10}" y="${y}" text-anchor="end" font-size="11" fill="${muted}" font-family="ui-monospace, monospace">${r * 10}</text>`,
      )
    }

    for (const block of yearBlocks) {
      const col = block.index % cols
      const row = Math.floor(block.index / cols)
      const x = padX + axisW + col * (cell + gap)
      const y = headerH + row * (cell + gap)
      const chColor = block.chapterColor ? LIFE_CHAPTER_PALETTE[block.chapterColor].fill : null

      let fill = futureFill
      let opacity = "1"
      let stroke = futureStroke
      if (block.state === "current") {
        fill = currentFill
        stroke = currentFill
      } else if (block.state === "past") {
        fill = chColor ?? pastFill
        stroke = fill
      } else if (chColor) {
        fill = chColor
        opacity = "0.22"
        stroke = chColor
      }

      rects.push(
        `<rect x="${x}" y="${y}" width="${cell}" height="${cell}" rx="6" fill="${fill}" fill-opacity="${opacity}" stroke="${stroke}" stroke-width="1" />`,
      )
      const textFill = block.state === "future" ? muted : "#ffffff"
      labels.push(
        `<text x="${x + cell / 2}" y="${y + cell / 2 + 4}" text-anchor="middle" font-size="11" font-weight="600" fill="${textFill}" font-family="ui-monospace, monospace">${block.calendarYear}</text>`,
      )
    }
  } else {
    const cols = 52
    const rows = stats.totalYears
    const cell = 11
    const gap = 3
    const axisW = 42
    gridW = axisW + cols * cell + (cols - 1) * gap
    gridH = rows * cell + (rows - 1) * gap

    for (let r = 0; r < rows; r += 5) {
      const y = headerH + r * (cell + gap) + cell - 1
      labels.push(
        `<text x="${padX + axisW - 8}" y="${y}" text-anchor="end" font-size="9" fill="${muted}" font-family="ui-monospace, monospace">${r}</text>`,
      )
    }

    for (const w of weekCells) {
      const x = padX + axisW + w.weekInYear * (cell + gap)
      const y = headerH + w.yearIndex * (cell + gap)
      const chColor = w.chapterColor ? LIFE_CHAPTER_PALETTE[w.chapterColor].fill : null

      let fill = futureFill
      let opacity = "1"
      if (w.state === "current") {
        fill = currentFill
      } else if (w.state === "past") {
        fill = chColor ?? pastFill
      } else if (chColor) {
        fill = chColor
        opacity = "0.24"
      }

      rects.push(
        `<rect x="${x}" y="${y}" width="${cell}" height="${cell}" rx="2" fill="${fill}" fill-opacity="${opacity}" />`,
      )
      if (w.hasMilestone) {
        rects.push(
          `<circle cx="${x + cell / 2}" cy="${y + cell / 2}" r="2.2" fill="#ffffff" stroke="${fg}" stroke-width="0.6" />`,
        )
      }
    }
  }

  const width = Math.max(640, padX * 2 + gridW)
  const height = headerH + gridH + footerH

  const title = mode === "years" ? "LIFE IN YEARS" : "LIFE IN WEEKS"
  const subtitle = `${stats.birthDateStr} → ${stats.estimatedEndDateStr}  ·  ${stats.percentLived.toFixed(1)}% lived  ·  ${stats.weeksLived.toLocaleString()} / ${stats.totalWeeks.toLocaleString()} weeks`

  const legendItems: string[] = []
  if (chapters.length > 0) {
    let lx = padX
    const ly = headerH + gridH + 34
    for (const ch of chapters.slice(0, 8)) {
      const color = LIFE_CHAPTER_PALETTE[ch.color].fill
      const label = ch.title.slice(0, 18)
      legendItems.push(
        `<rect x="${lx}" y="${ly - 9}" width="10" height="10" rx="2" fill="${color}" />`,
        `<text x="${lx + 15}" y="${ly}" font-size="11" fill="${muted}" font-family="system-ui, sans-serif">${escapeXml(label)}</text>`,
      )
      lx += 24 + label.length * 6.5 + 14
      if (lx > width - padX - 80) break
    }
  }

  const mottoLine = motto.trim()
    ? `<text x="${padX}" y="${headerH - 18}" font-size="12" font-style="italic" fill="${muted}" font-family="Georgia, serif">“${escapeXml(motto.trim())}”</text>`
    : ""

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    `<rect width="100%" height="100%" fill="${bg}" />`,
    `<text x="${padX}" y="46" font-size="22" font-weight="700" letter-spacing="0.08em" fill="${fg}" font-family="system-ui, -apple-system, sans-serif">${title}</text>`,
    `<text x="${padX}" y="70" font-size="12" fill="${muted}" font-family="ui-monospace, monospace">${escapeXml(subtitle)}</text>`,
    mottoLine,
    ...rects,
    ...labels,
    ...legendItems,
    `<text x="${width - padX}" y="${height - 18}" text-anchor="end" font-size="10" fill="${muted}" font-family="ui-monospace, monospace">anh.pw/notes · ${stats.todayDateStr}</text>`,
    `</svg>`,
  ].join("\n")
}

export function downloadSvgString(svg: string, filename: string): void {
  const blob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" })
  const url = URL.createObjectURL(blob)
  const link = document.createElement("a")
  link.href = url
  link.download = filename
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export async function downloadSvgAsPng(svg: string, filename: string, scale = 2): Promise<void> {
  const blob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" })
  const url = URL.createObjectURL(blob)
  try {
    const img = new Image()
    img.decoding = "async"
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve()
      img.onerror = () => reject(new Error("Failed to render SVG to image."))
      img.src = url
    })
    const canvas = document.createElement("canvas")
    canvas.width = Math.ceil(img.width * scale)
    canvas.height = Math.ceil(img.height * scale)
    const ctx = canvas.getContext("2d")
    if (!ctx) throw new Error("Canvas 2D context unavailable.")
    ctx.scale(scale, scale)
    ctx.drawImage(img, 0, 0)

    const pngBlob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), "image/png"),
    )
    if (!pngBlob) throw new Error("Failed to encode PNG.")

    const pngUrl = URL.createObjectURL(pngBlob)
    const link = document.createElement("a")
    link.href = pngUrl
    link.download = filename
    link.click()
    setTimeout(() => URL.revokeObjectURL(pngUrl), 1000)
  } finally {
    URL.revokeObjectURL(url)
  }
}
