/**
 * The proactive jobs: daily brief, weekly review and the five nudges.
 * Each is off until its switch in /notes/settings is on; `due` returns `null`
 * while it is off, so the runner reports nothing for it.
 */
import { describeDelivery, sendDailyBrief, sendWeeklyReview } from "../../proactive/deliver"
import {
  describeNudgeRun,
  nudgeDue,
  sendDocumentNudges,
  sendEventNudges,
  sendGoalNudges,
  sendPeopleNudges,
} from "../../proactive/nudges"
import {
  DAILY_BRIEF_JOB_KEY,
  dailyBriefDue,
  WEEKLY_REVIEW_JOB_KEY,
  weeklyReviewDue,
} from "../../proactive/windows"
import type { JobDefinition } from "../jobs"
import { sendDueLifecycleReminders } from "../noteLifecycleReminders"

/**
 * Once a day at the owner's time, on the owner's weekdays. The runner claims
 * the day before `run` starts, so a day is never sent twice; a server that was
 * down sends on its next start until the cut-off, then the day is skipped.
 */
export const dailyBriefJob: JobDefinition = {
  key: DAILY_BRIEF_JOB_KEY,
  due: dailyBriefDue,
  async run({ now, settings }) {
    return describeDelivery(await sendDailyBrief({ now, settings, trigger: "schedule" }))
  },
}

/** Once a week on the owner's day and time, up to 4 hours late. */
export const weeklyReviewJob: JobDefinition = {
  key: WEEKLY_REVIEW_JOB_KEY,
  due: weeklyReviewDue,
  async run({ now, settings }) {
    return describeDelivery(await sendWeeklyReview({ now, settings, trigger: "schedule" }))
  },
}

/** Replaces the old reminder worker and its timer. */
export const renewalNudgeJob: JobDefinition = {
  key: "nudge.renewals",
  due: (now, settings) => nudgeDue(now, settings, settings.nudges.renewals.enabled),
  async run({ now, settings }) {
    return describeNudgeRun(await sendDueLifecycleReminders(now, { settings }))
  },
}

export const goalNudgeJob: JobDefinition = {
  key: "nudge.goals",
  due: (now, settings) => nudgeDue(now, settings, settings.nudges.goals.enabled),
  async run({ now, settings }) {
    return describeNudgeRun(await sendGoalNudges({ now, settings }))
  },
}

export const eventNudgeJob: JobDefinition = {
  key: "nudge.events",
  due: (now, settings) => nudgeDue(now, settings, settings.nudges.events.enabled),
  async run({ now, settings }) {
    return describeNudgeRun(await sendEventNudges({ now, settings }))
  },
}

export const peopleNudgeJob: JobDefinition = {
  key: "nudge.people",
  due: (now, settings) => nudgeDue(now, settings, settings.nudges.people.enabled),
  async run({ now, settings }) {
    return describeNudgeRun(await sendPeopleNudges({ now, settings }))
  },
}

/** Expiry reminders for documents in the vault. Off until `nudges.documents` is on. */
export const documentNudgeJob: JobDefinition = {
  key: "nudge.documents",
  due: (now, settings) => nudgeDue(now, settings, settings.nudges.documents.enabled),
  async run({ now, settings }) {
    return describeNudgeRun(await sendDocumentNudges({ now, settings }))
  },
}

export const PROACTIVE_JOBS: JobDefinition[] = [
  dailyBriefJob,
  weeklyReviewJob,
  renewalNudgeJob,
  goalNudgeJob,
  eventNudgeJob,
  peopleNudgeJob,
  documentNudgeJob,
]
