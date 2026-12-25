/** Weekly bucketing for the "publishing activity" chart on the dash overview. */

const DAY_MS = 86_400_000
const WEEK_MS = 7 * DAY_MS

/** The owner's wall clock (Asia/Ho_Chi_Minh has no DST, so a fixed offset is exact). */
export const DEFAULT_TZ_OFFSET_MINUTES = 7 * 60

export interface WeekBucket {
  /** Instant of Monday 00:00 in the chosen offset. */
  start: Date
  /** Exclusive end (next Monday 00:00). */
  end: Date
  count: number
  /** "21 Dec" — the Monday the week starts on. */
  label: string
  /** "21–27 Dec" or "28 Dec – 3 Jan". */
  rangeLabel: string
  isCurrent: boolean
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

/** Monday 00:00 (in the offset) of the week containing `instant`, as an instant. */
export function startOfWeek(instant: Date, tzOffsetMinutes = DEFAULT_TZ_OFFSET_MINUTES): Date {
  const offsetMs = tzOffsetMinutes * 60_000
  const local = new Date(instant.getTime() + offsetMs)
  const dayIndex = (local.getUTCDay() + 6) % 7 // Monday = 0
  const localMidnight = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate())
  return new Date(localMidnight - dayIndex * DAY_MS - offsetMs)
}

function dayMonth(instant: Date, tzOffsetMinutes: number): { day: number; month: string } {
  const local = new Date(instant.getTime() + tzOffsetMinutes * 60_000)
  return { day: local.getUTCDate(), month: MONTHS[local.getUTCMonth()] ?? "" }
}

/**
 * Count `dates` per calendar week for the last `weeks` weeks, oldest first.
 * The last bucket is the week containing `now`. Dates outside the range are ignored.
 */
export function bucketByWeek(
  dates: ReadonlyArray<Date>,
  now: Date,
  options: { weeks?: number; tzOffsetMinutes?: number } = {},
): WeekBucket[] {
  const weeks = Math.max(1, Math.floor(options.weeks ?? 12))
  const tz = options.tzOffsetMinutes ?? DEFAULT_TZ_OFFSET_MINUTES
  const currentStart = startOfWeek(now, tz).getTime()
  const firstStart = currentStart - (weeks - 1) * WEEK_MS

  const counts = new Array<number>(weeks).fill(0)
  for (const date of dates) {
    const time = date.getTime()
    if (Number.isNaN(time) || time < firstStart || time >= currentStart + WEEK_MS) continue
    const index = Math.floor((time - firstStart) / WEEK_MS)
    counts[index] = (counts[index] ?? 0) + 1
  }

  return counts.map((count, index) => {
    const start = new Date(firstStart + index * WEEK_MS)
    const end = new Date(start.getTime() + WEEK_MS)
    const first = dayMonth(start, tz)
    const last = dayMonth(new Date(end.getTime() - DAY_MS), tz)
    return {
      start,
      end,
      count,
      label: `${first.day} ${first.month}`,
      rangeLabel:
        first.month === last.month
          ? `${first.day}–${last.day} ${last.month}`
          : `${first.day} ${first.month} – ${last.day} ${last.month}`,
      isCurrent: index === weeks - 1,
    }
  })
}

/** A "nice" axis maximum (1, 2, 5 × 10ⁿ steps) at or above `max`, never below 4. */
export function niceMax(max: number): number {
  if (!Number.isFinite(max) || max <= 4) return 4
  const magnitude = 10 ** Math.floor(Math.log10(max))
  for (const step of [1, 2, 4, 5, 8, 10]) {
    const candidate = step * magnitude
    if (candidate >= max) return candidate
  }
  return 10 * magnitude
}
