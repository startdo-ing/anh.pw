/** Display helpers for the Inbox view. Pure. */
import type { Locale } from "../i18n"

const LOCALE_TAGS: Record<string, string> = { en: "en-GB", zh: "zh-CN", vi: "vi-VN" }
const NOTES_TIME_ZONE = "Asia/Ho_Chi_Minh"

export function localeTag(locale: Locale | string): string {
  return LOCALE_TAGS[locale] ?? "en-GB"
}

/** "5 phút trước", "hôm qua", then a short date. */
export function formatRelativeTime(iso: string, locale: Locale | string, now: Date = new Date()) {
  const then = new Date(iso)
  if (Number.isNaN(then.getTime())) return ""
  const seconds = Math.round((then.getTime() - now.getTime()) / 1000)
  const abs = Math.abs(seconds)
  const rtf = new Intl.RelativeTimeFormat(localeTag(locale), { numeric: "auto", style: "short" })
  if (abs < 45) return rtf.format(0, "second")
  if (abs < 3_600) return rtf.format(Math.round(seconds / 60), "minute")
  if (abs < 86_400) return rtf.format(Math.round(seconds / 3_600), "hour")
  if (abs < 7 * 86_400) return rtf.format(Math.round(seconds / 86_400), "day")
  return new Intl.DateTimeFormat(localeTag(locale), {
    timeZone: NOTES_TIME_ZONE,
    day: "numeric",
    month: "short",
    year: then.getFullYear() === now.getFullYear() ? undefined : "numeric",
  }).format(then)
}

export function formatFullTime(iso: string, locale: Locale | string): string {
  const then = new Date(iso)
  if (Number.isNaN(then.getTime())) return ""
  return new Intl.DateTimeFormat(localeTag(locale), {
    timeZone: NOTES_TIME_ZONE,
    dateStyle: "full",
    timeStyle: "short",
  }).format(then)
}

/** "Th 2, 28/12" (+ " 09:00"), with the year when it is not this year. */
export function formatDateChip(
  dateKey: string,
  time: string | undefined,
  locale: Locale | string,
  todayKey: string,
): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey)
  if (!match) return dateKey
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12))
  const label = new Intl.DateTimeFormat(localeTag(locale), {
    timeZone: "UTC",
    weekday: "short",
    day: "numeric",
    month: "numeric",
    year: dateKey.slice(0, 4) === todayKey.slice(0, 4) ? undefined : "numeric",
  }).format(date)
  return time ? `${label} ${time}` : label
}

export function formatDuration(totalSeconds: number): string {
  const seconds = Math.max(0, Math.floor(totalSeconds))
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`
}

/** Fills `{name}` placeholders. */
export function fill(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (all, key: string) =>
    key in values ? String(values[key]) : all,
  )
}
