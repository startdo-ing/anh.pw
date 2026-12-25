/**
 * Wall-clock helpers in the notes timezone, for anything scheduled
 * (jobs, quiet hours). Pure: safe in the browser and in tests.
 */
import { DEFAULT_NOTES_TIMEZONE } from "./metadata"

export interface ZonedNow {
  /** YYYY-MM-DD in the zone. */
  dateKey: string
  /** Minutes since local midnight, 0…1439. */
  minutes: number
  /** ISO weekday, 1 = Monday … 7 = Sunday. */
  isoWeekday: number
}

const formatters = new Map<string, Intl.DateTimeFormat>()

function formatterFor(timeZone: string): Intl.DateTimeFormat {
  let formatter = formatters.get(timeZone)
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
    formatters.set(timeZone, formatter)
  }
  return formatter
}

/** ISO weekday (1 = Monday … 7 = Sunday) of a YYYY-MM-DD key. */
export function isoWeekdayOfDateKey(dateKey: string): number {
  const [year, month, day] = dateKey.split("-").map(Number)
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay()
  return weekday === 0 ? 7 : weekday
}

export function shiftDateKey(dateKey: string, days: number): string {
  const [year, month, day] = dateKey.split("-").map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

/** ISO 8601 week key of a YYYY-MM-DD key, e.g. "2026-W52". */
export function isoWeekKey(dateKey: string): string {
  const [year, month, day] = dateKey.split("-").map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  // Thursday of this week decides the ISO year.
  const weekday = date.getUTCDay() === 0 ? 7 : date.getUTCDay()
  date.setUTCDate(date.getUTCDate() + 4 - weekday)
  const isoYear = date.getUTCFullYear()
  const yearStart = Date.UTC(isoYear, 0, 1)
  const week = Math.ceil(((date.getTime() - yearStart) / 86_400_000 + 1) / 7)
  return `${isoYear}-W${String(week).padStart(2, "0")}`
}

export function zonedNow(now: Date = new Date(), timeZone = DEFAULT_NOTES_TIMEZONE): ZonedNow {
  const parts: Record<string, string> = {}
  for (const part of formatterFor(timeZone).formatToParts(now)) {
    parts[part.type] = part.value
  }
  const dateKey = `${parts.year}-${parts.month}-${parts.day}`
  const minutes = (Number(parts.hour) % 24) * 60 + Number(parts.minute)
  return { dateKey, minutes, isoWeekday: isoWeekdayOfDateKey(dateKey) }
}

/**
 * True when `minutes` falls inside [start, end). A window whose end is not after
 * its start wraps past midnight (22:00–07:00); equal start and end is empty.
 */
export function isWithinDailyWindow(minutes: number, start: number, end: number): boolean {
  if (start === end) return false
  return start < end ? minutes >= start && minutes < end : minutes >= start || minutes < end
}
