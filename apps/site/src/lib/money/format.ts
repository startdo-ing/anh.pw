/** Display helpers of the Money view. Pure. */
import type { BillingPeriod } from "./spend"

/** "$19.00", "59.000 ₫": the currency's own digits; an unknown code falls back to "19 XYZ". */
export function formatMoney(amount: number, currency: string, dateLocale: string): string {
  try {
    return new Intl.NumberFormat(dateLocale, { style: "currency", currency }).format(amount)
  } catch {
    return `${new Intl.NumberFormat(dateLocale, { maximumFractionDigits: 2 }).format(amount)} ${currency}`
  }
}

/** Short axis label: "1.2K", "3 Tr". */
export function formatCompactNumber(value: number, dateLocale: string): string {
  return new Intl.NumberFormat(dateLocale, {
    notation: "compact",
    maximumFractionDigits: value < 10 ? 1 : 0,
  }).format(value)
}

/** "27 Dec 2026" (the year is left out for dates in `currentYear`). */
export function formatDateKeyShort(
  dateKey: string,
  dateLocale: string,
  currentYear?: string,
): string {
  const sameYear = currentYear !== undefined && dateKey.startsWith(`${currentYear}-`)
  return new Intl.DateTimeFormat(dateLocale, {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
    ...(sameYear ? {} : { year: "numeric" as const }),
  }).format(new Date(`${dateKey}T00:00:00Z`))
}

/** "2027-01" as "Jan" or "Jan 2027". */
export function formatMonthKey(monthKey: string, dateLocale: string, withYear = false): string {
  return new Intl.DateTimeFormat(dateLocale, {
    timeZone: "UTC",
    month: "short",
    ...(withYear ? { year: "numeric" as const } : {}),
  }).format(new Date(`${monthKey}-01T00:00:00Z`))
}

/** "renewsOn" as "Renews on", "warranty_until" as "Warranty until". */
export function humanizePropertyKey(key: string): string {
  const words = key
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .trim()
    .toLowerCase()
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : key
}

/**
 * A month label that fits under a chart column: the short name ("Jan",
 * "1月"), or just the month number where the short name is long ("Tháng 1").
 */
export function formatMonthKeyAxis(monthKey: string, dateLocale: string): string {
  const short = formatMonthKey(monthKey, dateLocale)
  return short.length <= 4 ? short : String(Number(monthKey.slice(5, 7)))
}

export const PERIOD_LABEL_KEYS = {
  weekly: "life.money.period.weekly",
  monthly: "life.money.period.monthly",
  quarterly: "life.money.period.quarterly",
  yearly: "life.money.period.yearly",
  once: "life.money.period.once",
} as const satisfies Record<BillingPeriod, string>

/**
 * Tick values for a column chart: 0 and two or three round steps that reach
 * at least `max`.
 */
export function niceTicks(max: number): number[] {
  if (!(max > 0)) return [0]
  const rough = max / 3
  const magnitude = 10 ** Math.floor(Math.log10(rough))
  const step = [1, 2, 2.5, 5, 10]
    .map((factor) => factor * magnitude)
    .find((value) => value >= rough)
  const size = step ?? rough
  const ticks = [0]
  while (ticks[ticks.length - 1] < max - size * 1e-9) ticks.push(ticks.length * size)
  return ticks
}
