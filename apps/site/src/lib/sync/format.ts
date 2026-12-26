/** Small formatting helpers for the sync and automation pages. Pure. */

/** Replaces `{name}` placeholders. */
export function fill(template: string, vars: Record<string, string | number>): string {
  let text = template
  for (const [name, value] of Object.entries(vars))
    text = text.replaceAll(`{${name}}`, String(value))
  return text
}

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ["year", 365 * 86_400_000],
  ["month", 30 * 86_400_000],
  ["day", 86_400_000],
  ["hour", 3_600_000],
  ["minute", 60_000],
]

/** "5 minutes ago", "in 2 hours", in the reader's language. */
export function relativeTime(iso: string | null, now: number, dateLocale: string): string {
  if (!iso) return ""
  const then = Date.parse(iso)
  if (!Number.isFinite(then)) return ""
  const diff = then - now
  const format = new Intl.RelativeTimeFormat(dateLocale, { numeric: "auto" })
  for (const [unit, size] of UNITS) {
    if (Math.abs(diff) >= size) return format.format(Math.round(diff / size), unit)
  }
  return format.format(0, "minute")
}

/** Minutes as "30 min", "3 h", or "1 day" style labels, via message templates. */
export function intervalLabel(
  minutes: number,
  templates: { minutes: string; hours: string; day: string },
): string {
  if (minutes >= 1440) return templates.day
  if (minutes >= 60) return fill(templates.hours, { count: Math.round(minutes / 60) })
  return fill(templates.minutes, { count: minutes })
}
