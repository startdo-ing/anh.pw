/** Pure date bucketing for the home page cadence strip. No database imports, so it is cheap to test. */

export interface ActivityWeek {
  /** Monday of the week, as YYYY-MM-DD. */
  start: string
  count: number
}

export interface PublicActivity {
  weeks: ActivityWeek[]
  /** Items published inside the window. */
  total: number
  /** Most recent day with something published, or null when the window is empty. */
  lastDate: string | null
}

export const DAY_MS = 86_400_000

function toIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10)
}

/** Monday (UTC) of the week holding `isoDate`. */
export function weekStartOf(isoDate: string): string {
  const date = new Date(`${isoDate}T00:00:00Z`)
  const offset = (date.getUTCDay() + 6) % 7
  return toIsoDate(new Date(date.getTime() - offset * DAY_MS))
}

/**
 * Fold per-day counts into `weeks` consecutive Monday-based buckets ending with the week of `today`.
 * Days outside the window are ignored, so a stale or over-wide query can never widen the strip.
 */
export function bucketByWeek(
  days: ReadonlyArray<{ date: string; count: number }>,
  weeks: number,
  today: string,
): PublicActivity {
  const size = Math.max(1, Math.floor(weeks))
  const lastStart = new Date(`${weekStartOf(today)}T00:00:00Z`).getTime()
  const buckets: ActivityWeek[] = []
  const index = new Map<string, number>()
  for (let i = size - 1; i >= 0; i--) {
    const start = toIsoDate(new Date(lastStart - i * 7 * DAY_MS))
    index.set(start, buckets.length)
    buckets.push({ start, count: 0 })
  }

  let total = 0
  let lastDate: string | null = null
  for (const day of days) {
    const count = Number(day.count) || 0
    if (count <= 0 || !/^\d{4}-\d{2}-\d{2}$/.test(day.date) || day.date > today) continue
    const slot = index.get(weekStartOf(day.date))
    if (slot === undefined) continue
    const bucket = buckets[slot]
    if (!bucket) continue
    bucket.count += count
    total += count
    if (!lastDate || day.date > lastDate) lastDate = day.date
  }

  return { weeks: buckets, total, lastDate }
}

/** Today in the site's home timezone, as YYYY-MM-DD. */
export function siteToday(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" }).format(now)
}
