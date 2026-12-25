/** Display helpers for the settings page. Pure. */

/** Labels for ISO weekdays 1 (Monday) … 7 (Sunday) in a locale. */
export function weekdayLabels(dateLocale: string, width: "short" | "long" = "short"): string[] {
  const format = new Intl.DateTimeFormat(dateLocale, { weekday: width, timeZone: "UTC" })
  // 2024-01-01 was a Monday.
  return Array.from({ length: 7 }, (_, index) =>
    format.format(new Date(Date.UTC(2024, 0, 1 + index))),
  )
}

/** Adds or removes a number in a list and returns it sorted (ascending by default). */
export function toggleNumber(
  list: readonly number[],
  value: number,
  on: boolean,
  order: "asc" | "desc" = "asc",
): number[] {
  const next = new Set(list)
  if (on) next.add(value)
  else next.delete(value)
  return [...next].sort((a, b) => (order === "desc" ? b - a : a - b))
}
