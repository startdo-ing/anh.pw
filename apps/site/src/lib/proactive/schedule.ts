/**
 * "When does it fire next?" for the settings page, using the same window rule
 * as the job runner, so what the page promises is what the runner does. Pure.
 */
import { DEFAULT_NOTES_TIMEZONE } from "../notes/metadata"
import { timeToMinutes } from "../notes/settings/helpers"
import { isoWeekdayOfDateKey, shiftDateKey, zonedNow } from "../notes/zonedTime"
import { type DailyWindow, dailyPeriodDue } from "../scheduler/periods"

export type NextRun =
  /** Inside the window and not sent yet: the runner sends it on its next tick (within a minute). */
  | { state: "due_now"; dateKey: string; time: string }
  /** The next day and time it will be sent. */
  | { state: "scheduled"; dateKey: string; time: string }
  /** Switched off, or there is nothing to schedule. */
  | { state: "off" }

/**
 * The next run of a daily window. `isClaimed(dateKey)` says whether that day's
 * period has already run (or been skipped): a claimed day is never sent again.
 */
export function nextDailyRun(
  now: Date,
  window: DailyWindow,
  isClaimed: (dateKey: string) => boolean = () => false,
): NextRun {
  const start = timeToMinutes(window.time)
  if (start === null || window.days.length === 0) return { state: "off" }

  const dueKey = dailyPeriodDue(now, window)
  if (dueKey && !isClaimed(dueKey)) return { state: "due_now", dateKey: dueKey, time: window.time }

  const local = zonedNow(now, window.timeZone ?? DEFAULT_NOTES_TIMEZONE)
  for (let offset = 0; offset <= 7; offset += 1) {
    const dateKey = shiftDateKey(local.dateKey, offset)
    if (!window.days.includes(isoWeekdayOfDateKey(dateKey))) continue
    // Today only counts while the time is still ahead; past the cut-off the day is skipped.
    if (offset === 0 && local.minutes >= start) continue
    if (isClaimed(dateKey)) continue
    return { state: "scheduled", dateKey, time: window.time }
  }
  return { state: "off" }
}
