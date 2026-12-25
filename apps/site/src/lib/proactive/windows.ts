/**
 * When the daily brief and the weekly review are due, from the owner's
 * settings. One place, used by the jobs and by "next brief" on the settings
 * page, so the two cannot drift apart. Pure.
 *
 * The rule for the daily brief, as the settings page states it:
 * off until switched on; once a day at the chosen time (default 07:00 Vietnam
 * time) on the chosen weekdays; never twice (the runner claims the day); if the
 * server was down it is sent on the next start until the cut-off (default
 * 4 hours), after which that day is skipped.
 */
import type { NotesSettings } from "../notes/settings/schema"
import { isoWeekKey } from "../notes/zonedTime"
import {
  type DailyWindow,
  dailyPeriodDue,
  type WeeklyWindow,
  weeklyPeriodDue,
} from "../scheduler/periods"
import { type NextRun, nextDailyRun } from "./schedule"

export const DAILY_BRIEF_JOB_KEY = "brief.daily"
export const WEEKLY_REVIEW_JOB_KEY = "review.weekly"
/** The weekly review has no cut-off setting: it is sent up to 4 hours late. */
export const WEEKLY_REVIEW_GRACE_MINUTES = 240

export function dailyBriefWindow(settings: NotesSettings): DailyWindow {
  return {
    time: settings.brief.time,
    days: settings.brief.days,
    graceMinutes: settings.brief.graceMinutes,
  }
}

export function weeklyReviewWindow(settings: NotesSettings): WeeklyWindow {
  return {
    day: settings.weeklyReview.day,
    time: settings.weeklyReview.time,
    graceMinutes: WEEKLY_REVIEW_GRACE_MINUTES,
  }
}

/** The date key to claim when the daily brief should be sent now, else `null`. */
export function dailyBriefDue(now: Date, settings: NotesSettings): string | null {
  if (!settings.brief.enabled) return null
  return dailyPeriodDue(now, dailyBriefWindow(settings))
}

/** The ISO week key to claim when the weekly review should be sent now, else `null`. */
export function weeklyReviewDue(now: Date, settings: NotesSettings): string | null {
  if (!settings.weeklyReview.enabled) return null
  return weeklyPeriodDue(now, weeklyReviewWindow(settings))
}

/** `claimed` holds the period keys (dates) the runner has already claimed for the brief. */
export function nextDailyBrief(
  now: Date,
  settings: NotesSettings,
  claimed: ReadonlySet<string> = new Set(),
): NextRun {
  if (!settings.brief.enabled) return { state: "off" }
  return nextDailyRun(now, dailyBriefWindow(settings), (dateKey) => claimed.has(dateKey))
}

/** `claimed` holds the ISO week keys the runner has already claimed for the review. */
export function nextWeeklyReview(
  now: Date,
  settings: NotesSettings,
  claimed: ReadonlySet<string> = new Set(),
): NextRun {
  if (!settings.weeklyReview.enabled) return { state: "off" }
  const window = weeklyReviewWindow(settings)
  return nextDailyRun(
    now,
    { time: window.time, days: [window.day], graceMinutes: WEEKLY_REVIEW_GRACE_MINUTES },
    (dateKey) => claimed.has(isoWeekKey(dateKey)),
  )
}
