/**
 * "Is this job due, and for which period?" helpers. Each returns the period key
 * to claim, or `null` when the job is not due. Pure; times are in the notes timezone.
 */
import { DEFAULT_NOTES_TIMEZONE } from "../notes/metadata"
import { timeToMinutes } from "../notes/settings/helpers"
import { isoWeekKey, shiftDateKey, zonedNow } from "../notes/zonedTime"

export interface DailyWindow {
  /** "HH:MM". */
  time: string
  /** ISO weekdays the job runs on, 1 = Monday … 7 = Sunday. */
  days: readonly number[]
  /** The job may still start this long after `time` (a restart, a slow tick). */
  graceMinutes: number
  timeZone?: string
}

/**
 * The date key (YYYY-MM-DD) whose window contains `now`, else `null`.
 * A window that runs past midnight still belongs to the day it started on.
 */
export function dailyPeriodDue(now: Date, window: DailyWindow): string | null {
  const start = timeToMinutes(window.time)
  if (start === null) return null
  const grace = Math.max(1, Math.round(window.graceMinutes))
  const local = zonedNow(now, window.timeZone ?? DEFAULT_NOTES_TIMEZONE)

  if (local.minutes >= start && local.minutes < start + grace) {
    return window.days.includes(local.isoWeekday) ? local.dateKey : null
  }
  // Still inside yesterday's window (e.g. 23:00 + 4 h, and it is 01:30 now).
  if (start + grace > 1440 && local.minutes < start + grace - 1440) {
    const yesterdayWeekday = local.isoWeekday === 1 ? 7 : local.isoWeekday - 1
    return window.days.includes(yesterdayWeekday) ? shiftDateKey(local.dateKey, -1) : null
  }
  return null
}

export interface WeeklyWindow {
  /** ISO weekday, 1 = Monday … 7 = Sunday. */
  day: number
  /** "HH:MM". */
  time: string
  /** Defaults to 240. */
  graceMinutes?: number
  timeZone?: string
}

/** The ISO week key (e.g. "2026-W52") when `now` is inside this week's window, else `null`. */
export function weeklyPeriodDue(now: Date, window: WeeklyWindow): string | null {
  const dateKey = dailyPeriodDue(now, {
    time: window.time,
    days: [window.day],
    graceMinutes: window.graceMinutes ?? 240,
    timeZone: window.timeZone,
  })
  return dateKey ? isoWeekKey(dateKey) : null
}

/**
 * Always due: the key of the `minutes`-long bucket that contains `now`
 * (its start, in UTC, e.g. "2026-12-25T10:30Z"). The claim makes it run once per bucket.
 */
export function intervalPeriodDue(now: Date, minutes: number): string {
  const size = Math.max(1, Math.round(minutes)) * 60_000
  const bucketStart = new Date(Math.floor(now.getTime() / size) * size)
  return `${bucketStart.toISOString().slice(0, 16)}Z`
}
