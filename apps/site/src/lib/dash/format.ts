/** Small, dependency-free formatters shared by the dash pages. */

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

export function pluralize(count: number, singular: string, plural = `${singular}s`): string {
  return count === 1 ? singular : plural
}

/** "3 drafts", "1 comment". */
export function countLabel(count: number, singular: string, plural?: string): string {
  return `${count.toLocaleString("en-US")} ${pluralize(count, singular, plural)}`
}

/** Whole days between two instants, rounded towards zero. Negative when `date` is in the past. */
export function daysBetween(now: Date, date: Date): number {
  return Math.trunc((date.getTime() - now.getTime()) / DAY)
}

/**
 * Compact relative time in English: "just now", "5 min ago", "3 h ago", "yesterday",
 * "4 days ago", "in 2 days". Falls back to months and years for old dates.
 */
export function formatRelativeTime(date: Date, now: Date = new Date()): string {
  const diff = date.getTime() - now.getTime()
  const abs = Math.abs(diff)
  const past = diff <= 0

  if (abs < MINUTE) return past ? "just now" : "in a moment"

  let value: number
  let unit: string
  if (abs < HOUR) {
    value = Math.floor(abs / MINUTE)
    unit = "min"
  } else if (abs < DAY) {
    value = Math.floor(abs / HOUR)
    unit = "h"
  } else if (abs < 2 * DAY) {
    return past ? "yesterday" : "tomorrow"
  } else if (abs < 14 * DAY) {
    value = Math.floor(abs / DAY)
    unit = "days"
  } else if (abs < 60 * DAY) {
    value = Math.floor(abs / (7 * DAY))
    unit = "weeks"
  } else if (abs < 365 * DAY) {
    value = Math.floor(abs / (30 * DAY))
    unit = "months"
  } else {
    value = Math.floor(abs / (365 * DAY))
    unit = pluralize(value, "year")
  }

  return past ? `${value} ${unit} ago` : `in ${value} ${unit}`
}

/** "25 Dec 2026". The year is dropped when it matches `now`. */
export function formatShortDate(date: Date, now: Date = new Date(), timeZone?: string): string {
  const sameYear =
    new Intl.DateTimeFormat("en-GB", { year: "numeric", timeZone }).format(date) ===
    new Intl.DateTimeFormat("en-GB", { year: "numeric", timeZone }).format(now)
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    ...(sameYear ? {} : { year: "numeric" }),
    timeZone,
  }).format(date)
}

/** "Mon 28 Dec, 09:30". */
export function formatDateTime(date: Date, timeZone?: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone,
  }).format(date)
}

/** 1536 -> "1.5 KB". Binary units, one decimal below 10. */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B"
  const units = ["B", "KB", "MB", "GB", "TB"]
  let value = bytes
  let index = 0
  while (value >= 1024 && index < units.length - 1) {
    value /= 1024
    index += 1
  }
  const rounded = index === 0 || value >= 10 ? Math.round(value) : Math.round(value * 10) / 10
  return `${rounded} ${units[index]}`
}

/** Cut long text for one-line previews without splitting a surrogate pair. */
export function truncate(text: string, max: number): string {
  const chars = Array.from(text.trim().replace(/\s+/g, " "))
  if (chars.length <= max) return chars.join("")
  return `${chars
    .slice(0, Math.max(1, max - 1))
    .join("")
    .trimEnd()}…`
}
