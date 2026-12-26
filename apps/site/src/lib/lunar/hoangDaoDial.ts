import type { Locale } from "../i18n"
import { type DayChiHourSlot, type DIA_CHI, getDayChiHoursForJd } from "./vietnameseLunar"

export const DIAL_SIZE = 240
export const DIAL_CENTER = DIAL_SIZE / 2

export const OUTER_RING = { innerR: 67, outerR: 101, halfGapDeg: 1.4 } as const
export const INNER_RING = { innerR: 30, outerR: 61, halfGapDeg: 2.0 } as const
export const HUB_RADIUS = 25

export interface DialSegment extends DayChiHourSlot {
  midAngleDeg: number
  startAngleDeg: number
  endAngleDeg: number
  path: string
  iconX: number
  iconY: number
  nowDotX: number
  nowDotY: number
  icon: string
  localizedChi: string
  localizedStar: string
  shortRange: string
}

const CHI_ICONS_BASE: Record<(typeof DIA_CHI)[number], string> = {
  Tý: "🐭",
  Sửu: "🐂",
  Dần: "🐯",
  Mão: "🐰",
  Thìn: "🐉",
  Tỵ: "🐍",
  Ngọ: "🐴",
  Mùi: "🐐",
  Thân: "🐒",
  Dậu: "🐓",
  Tuất: "🐕",
  Hợi: "🐖",
}

const CHI_EN: Record<(typeof DIA_CHI)[number], string> = {
  Tý: "Rat",
  Sửu: "Ox",
  Dần: "Tiger",
  Mão: "Rabbit",
  Thìn: "Dragon",
  Tỵ: "Snake",
  Ngọ: "Horse",
  Mùi: "Goat",
  Thân: "Monkey",
  Dậu: "Rooster",
  Tuất: "Dog",
  Hợi: "Pig",
}

const CHI_ZH: Record<(typeof DIA_CHI)[number], string> = {
  Tý: "子",
  Sửu: "丑",
  Dần: "寅",
  Mão: "卯",
  Thìn: "辰",
  Tỵ: "巳",
  Ngọ: "午",
  Mùi: "未",
  Thân: "申",
  Dậu: "酉",
  Tuất: "戌",
  Hợi: "亥",
}

function degToRad(deg: number): number {
  return (deg * Math.PI) / 180
}

function roundCoord(value: number): number {
  return Math.round(value * 100) / 100
}

export function polarPoint(
  cx: number,
  cy: number,
  radius: number,
  angleDeg: number,
): { x: number; y: number } {
  const rad = degToRad(angleDeg)
  return {
    x: roundCoord(cx + radius * Math.cos(rad)),
    y: roundCoord(cy + radius * Math.sin(rad)),
  }
}

export function buildAnnularSectorPath(
  cx: number,
  cy: number,
  innerR: number,
  outerR: number,
  startAngleDeg: number,
  endAngleDeg: number,
): string {
  const outerStart = polarPoint(cx, cy, outerR, startAngleDeg)
  const outerEnd = polarPoint(cx, cy, outerR, endAngleDeg)
  const innerEnd = polarPoint(cx, cy, innerR, endAngleDeg)
  const innerStart = polarPoint(cx, cy, innerR, startAngleDeg)
  const largeArc = endAngleDeg - startAngleDeg > 180 ? 1 : 0
  return [
    `M ${outerStart.x} ${outerStart.y}`,
    `A ${outerR} ${outerR} 0 ${largeArc} 1 ${outerEnd.x} ${outerEnd.y}`,
    `L ${innerEnd.x} ${innerEnd.y}`,
    `A ${innerR} ${innerR} 0 ${largeArc} 0 ${innerStart.x} ${innerStart.y}`,
    "Z",
  ].join(" ")
}

export function chiIconForLocale(chi: (typeof DIA_CHI)[number], locale: Locale): string {
  if (chi === "Mão" && locale === "vi") return "🐱"
  return CHI_ICONS_BASE[chi]
}

export function chiLabelForLocale(chi: (typeof DIA_CHI)[number], locale: Locale): string {
  if (locale === "zh") return `${CHI_ZH[chi]}时`
  if (locale === "en") return CHI_EN[chi]
  return chi
}

export function chiIndexForHour(hour24: number): number {
  const normalized = ((Math.floor(hour24) % 24) + 24) % 24
  return Math.floor(((normalized + 1) % 24) / 2)
}

export function buildHoangDaoDialSegments(jd: number, locale: Locale): DialSegment[] {
  const slots = getDayChiHoursForJd(jd)
  return slots.map((slot) => {
    const geom = slot.ring === "day" ? OUTER_RING : INNER_RING
    const midAngleDeg = (slot.chiIndex % 6) * 60 - 90
    const startAngleDeg = midAngleDeg - 30 + geom.halfGapDeg
    const endAngleDeg = midAngleDeg + 30 - geom.halfGapDeg
    const midR = (geom.innerR + geom.outerR) / 2
    const iconPt = polarPoint(DIAL_CENTER, DIAL_CENTER, midR, midAngleDeg)
    const nowDotPt = polarPoint(DIAL_CENTER, DIAL_CENTER, geom.outerR - 4.5, midAngleDeg)
    const startStr = String(slot.startHour).padStart(2, "0")
    const endStr = String(slot.endHour).padStart(2, "0")

    return {
      ...slot,
      midAngleDeg,
      startAngleDeg,
      endAngleDeg,
      path: buildAnnularSectorPath(
        DIAL_CENTER,
        DIAL_CENTER,
        geom.innerR,
        geom.outerR,
        startAngleDeg,
        endAngleDeg,
      ),
      iconX: iconPt.x,
      iconY: iconPt.y,
      nowDotX: nowDotPt.x,
      nowDotY: nowDotPt.y,
      icon: chiIconForLocale(slot.chi, locale),
      localizedChi: chiLabelForLocale(slot.chi, locale),
      localizedStar: locale === "zh" ? slot.starZh : locale === "en" ? slot.starEn : slot.starVi,
      shortRange: `${startStr}–${endStr}`,
    }
  })
}
