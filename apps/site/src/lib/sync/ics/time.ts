/**
 * Clock readings and timezones for the ICS code. Pure.
 *
 * A "wall" value is a clock reading packed with `Date.UTC` (so 09:00 on
 * 2026-03-29 is the same number in every zone). An "instant" is real epoch
 * milliseconds. Converting between the two needs a zone; `Intl` supplies the
 * rules, including daylight saving.
 */
import type { IcsTime } from "./types"

export const DAY_MS = 86_400_000

const FIXED_OFFSET_RE = /^([+-])(\d{2}):?(\d{2})$/

/**
 * Windows zone names (Outlook and Exchange write these) → IANA. Covers the
 * zones people actually meet; anything else falls back to the VTIMEZONE block.
 */
const WINDOWS_ZONES: Record<string, string> = {
  "afghanistan standard time": "Asia/Kabul",
  "alaskan standard time": "America/Anchorage",
  "arab standard time": "Asia/Riyadh",
  "arabian standard time": "Asia/Dubai",
  "argentina standard time": "America/Argentina/Buenos_Aires",
  "atlantic standard time": "America/Halifax",
  "aus eastern standard time": "Australia/Sydney",
  "bangladesh standard time": "Asia/Dhaka",
  "cen. australia standard time": "Australia/Adelaide",
  "central america standard time": "America/Guatemala",
  "central asia standard time": "Asia/Almaty",
  "central europe standard time": "Europe/Budapest",
  "central european standard time": "Europe/Warsaw",
  "central pacific standard time": "Pacific/Guadalcanal",
  "central standard time": "America/Chicago",
  "central standard time (mexico)": "America/Mexico_City",
  "china standard time": "Asia/Shanghai",
  "e. africa standard time": "Africa/Nairobi",
  "e. australia standard time": "Australia/Brisbane",
  "e. europe standard time": "Europe/Chisinau",
  "e. south america standard time": "America/Sao_Paulo",
  "eastern standard time": "America/New_York",
  "egypt standard time": "Africa/Cairo",
  "fle standard time": "Europe/Kiev",
  "gmt standard time": "Europe/London",
  "greenwich standard time": "Atlantic/Reykjavik",
  "gtb standard time": "Europe/Bucharest",
  "hawaiian standard time": "Pacific/Honolulu",
  "india standard time": "Asia/Kolkata",
  "iran standard time": "Asia/Tehran",
  "israel standard time": "Asia/Jerusalem",
  "korea standard time": "Asia/Seoul",
  "mountain standard time": "America/Denver",
  "myanmar standard time": "Asia/Yangon",
  "n. central asia standard time": "Asia/Novosibirsk",
  "nepal standard time": "Asia/Kathmandu",
  "new zealand standard time": "Pacific/Auckland",
  "north asia east standard time": "Asia/Irkutsk",
  "north asia standard time": "Asia/Krasnoyarsk",
  "pacific sa standard time": "America/Santiago",
  "pacific standard time": "America/Los_Angeles",
  "pakistan standard time": "Asia/Karachi",
  "romance standard time": "Europe/Paris",
  "russian standard time": "Europe/Moscow",
  "sa pacific standard time": "America/Bogota",
  "se asia standard time": "Asia/Bangkok",
  "singapore standard time": "Asia/Singapore",
  "south africa standard time": "Africa/Johannesburg",
  "sri lanka standard time": "Asia/Colombo",
  "taipei standard time": "Asia/Taipei",
  "tokyo standard time": "Asia/Tokyo",
  "turkey standard time": "Europe/Istanbul",
  "us eastern standard time": "America/Indiana/Indianapolis",
  "us mountain standard time": "America/Phoenix",
  utc: "UTC",
  "w. australia standard time": "Australia/Perth",
  "w. central africa standard time": "Africa/Lagos",
  "w. europe standard time": "Europe/Berlin",
  "west asia standard time": "Asia/Tashkent",
  "west pacific standard time": "Pacific/Port_Moresby",
}

const formatters = new Map<string, Intl.DateTimeFormat | null>()

function formatterFor(timeZone: string): Intl.DateTimeFormat | null {
  const cached = formatters.get(timeZone)
  if (cached !== undefined) return cached
  let formatter: Intl.DateTimeFormat | null = null
  try {
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    })
  } catch {
    formatter = null
  }
  // Zone names come from files: keep the cache small.
  if (formatters.size > 400) formatters.clear()
  formatters.set(timeZone, formatter)
  return formatter
}

/** "+07:00" → 25 200 000; `null` for anything that is not a fixed offset. */
export function parseFixedOffset(value: string): number | null {
  const match = FIXED_OFFSET_RE.exec(value.trim())
  if (!match) return null
  const hours = Number(match[2])
  const minutes = Number(match[3])
  if (hours > 14 || minutes > 59) return null
  const total = (hours * 60 + minutes) * 60_000
  return match[1] === "-" ? -total : total
}

export function formatFixedOffset(offsetMs: number): string {
  const sign = offsetMs < 0 ? "-" : "+"
  const minutes = Math.round(Math.abs(offsetMs) / 60_000)
  const hh = String(Math.floor(minutes / 60)).padStart(2, "0")
  const mm = String(minutes % 60).padStart(2, "0")
  return `${sign}${hh}:${mm}`
}

/**
 * A zone this runtime can compute with: the IANA name, the IANA name behind a
 * Windows name, or a fixed offset. `null` when the name means nothing here.
 */
export function resolveTimeZone(raw: string): string | null {
  const name = raw
    .trim()
    .replace(/^"|"$/g, "")
    // Some producers prefix the name: "/freeassociation.sourceforge.net/Europe/Paris".
    .replace(/^\/[^/]+\//, "")
  if (!name || name.length > 80) return null
  if (parseFixedOffset(name) !== null) return formatFixedOffset(parseFixedOffset(name) ?? 0)
  if (name.toUpperCase() === "UTC" || name.toUpperCase() === "GMT" || name === "Z") return "UTC"
  const windows = WINDOWS_ZONES[name.toLowerCase()]
  if (windows) return windows
  return formatterFor(name) ? name : null
}

/** How far the zone's clock is ahead of UTC at `instant`, in ms. */
export function zoneOffsetMs(instant: number, timeZone: string): number {
  const fixed = parseFixedOffset(timeZone)
  if (fixed !== null) return fixed
  const formatter = formatterFor(timeZone)
  if (!formatter || !Number.isFinite(instant)) return 0
  const parts: Record<string, number> = {}
  for (const part of formatter.formatToParts(new Date(instant))) {
    if (part.type !== "literal") parts[part.type] = Number(part.value)
  }
  const wall = Date.UTC(
    parts.year ?? 1970,
    (parts.month ?? 1) - 1,
    parts.day ?? 1,
    parts.hour ?? 0,
    parts.minute ?? 0,
    parts.second ?? 0,
  )
  // The formatter drops milliseconds; compare against the same instant without them.
  return wall - Math.floor(instant / 1000) * 1000
}

export function instantToWall(instant: number, timeZone: string): number {
  return instant + zoneOffsetMs(instant, timeZone)
}

/**
 * The instant at which the zone's clock shows `wall`.
 *
 * A reading the clock shows twice (clocks going back) means the first time, and
 * one it never shows (clocks going forward) is read with the offset from before
 * the jump, as RFC 5545 asks.
 */
export function wallToInstant(wall: number, timeZone: string): number {
  const fixed = parseFixedOffset(timeZone)
  if (fixed !== null) return wall - fixed
  const before = wall - zoneOffsetMs(wall - DAY_MS, timeZone)
  const after = wall - zoneOffsetMs(wall + DAY_MS, timeZone)
  if (before === after) return before
  const beforeFits = instantToWall(before, timeZone) === wall
  const afterFits = instantToWall(after, timeZone) === wall
  if (beforeFits && afterFits) return Math.min(before, after)
  if (beforeFits) return before
  if (afterFits) return after
  return before
}

/** The real instant of a time from a file; zone-less readings use `defaultZone`. */
export function toInstant(time: IcsTime, defaultZone: string): number {
  if (time.kind === "utc") return time.wall
  if (time.kind === "zoned" && time.tz) return wallToInstant(time.wall, time.tz)
  return wallToInstant(time.wall, defaultZone)
}

export function wallFromParts(
  year: number,
  month: number,
  day: number,
  hour = 0,
  minute = 0,
  second = 0,
): number {
  return Date.UTC(year, month - 1, day, hour, minute, second)
}

export interface WallParts {
  year: number
  month: number
  day: number
  hour: number
  minute: number
  second: number
  /** 0 (Sunday) … 6 (Saturday). */
  weekday: number
}

export function wallParts(wall: number): WallParts {
  const date = new Date(wall)
  return {
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate(),
    hour: date.getUTCHours(),
    minute: date.getUTCMinutes(),
    second: date.getUTCSeconds(),
    weekday: date.getUTCDay(),
  }
}

const pad = (value: number, width = 2) => String(value).padStart(width, "0")

/** "2026-03-29" for a wall value. */
export function wallDateKey(wall: number): string {
  const parts = wallParts(wall)
  return `${pad(parts.year, 4)}-${pad(parts.month)}-${pad(parts.day)}`
}

/** "09:30" for a wall value. */
export function wallTimeLabel(wall: number): string {
  const parts = wallParts(wall)
  return `${pad(parts.hour)}:${pad(parts.minute)}`
}

/** Midnight (as a wall value) of a "YYYY-MM-DD" key; `null` when it is not a real date. */
export function dateKeyToWall(dateKey: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey)
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const wall = Date.UTC(year, month - 1, day)
  const parts = wallParts(wall)
  return parts.year === year && parts.month === month && parts.day === day ? wall : null
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate()
}

/** "20260329" */
export function formatIcsDate(wall: number): string {
  const parts = wallParts(wall)
  return `${pad(parts.year, 4)}${pad(parts.month)}${pad(parts.day)}`
}

/** "20260329T093000" */
export function formatIcsDateTime(wall: number): string {
  const parts = wallParts(wall)
  return `${formatIcsDate(wall)}T${pad(parts.hour)}${pad(parts.minute)}${pad(parts.second)}`
}
