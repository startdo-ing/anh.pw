/**
 * Jobs of workstream E.
 *
 * - Calendar subscriptions: every five minutes, refresh the ones whose own
 *   interval has passed. Off until "Calendar sync" is switched on in settings.
 * - Daily automation rules: once a day, run the rules with the "every day"
 *   trigger. Off until "Run automations" is switched on.
 */
import { runDailyRules } from "../../automations/engine"
import { pruneRuns } from "../../automations/rules"
import { refreshDueSubscriptions } from "../../sync/subscriptions"
import type { JobDefinition } from "../jobs"
import { dailyPeriodDue, intervalPeriodDue } from "../periods"

export const SYNC_ICS_JOB_KEY = "sync.ics"
const TICK_MINUTES = 5

export const syncIcsJob: JobDefinition = {
  key: SYNC_ICS_JOB_KEY,
  due: (now, settings) => (settings.sync.enabled ? intervalPeriodDue(now, TICK_MINUTES) : null),
  async run({ now, settings }) {
    const report = await refreshDueSubscriptions({ now, settings })
    if (report.checked === 0) return { skipped: true, detail: "nothing due" }
    return `refreshed: ${report.refreshed}, unchanged: ${report.unchanged}, failed: ${report.failed}`
  },
}

export const AUTOMATION_DAILY_JOB_KEY = "automation.schedule"

export const automationDailyJob: JobDefinition = {
  key: AUTOMATION_DAILY_JOB_KEY,
  // From 06:00 until midnight, so a server that was down in the morning still runs today.
  due: (now, settings) =>
    settings.automations.enabled
      ? dailyPeriodDue(now, { time: "06:00", days: [1, 2, 3, 4, 5, 6, 7], graceMinutes: 1080 })
      : null,
  async run({ now, settings }) {
    const report = await runDailyRules({ now, settings })
    const pruned = await pruneRuns(now)
    if (report.rules === 0) return { skipped: true, detail: "no daily rules" }
    return `rules: ${report.rules}, notes: ${report.scanned}, applied: ${report.applied}, failed: ${report.failed}${report.capped ? ", capped" : ""}, pruned: ${pruned}`
  },
}

/** Everything workstream E registers with the runner. */
export const SYNC_JOBS: JobDefinition[] = [syncIcsJob, automationDailyJob]
