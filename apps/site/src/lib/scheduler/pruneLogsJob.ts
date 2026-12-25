import { db } from "@anh-pw/db"
import { aiUsage, jobRuns } from "@anh-pw/db/schema"
import { lt } from "drizzle-orm"
import type { JobDefinition } from "./jobs"
import { dailyPeriodDue } from "./periods"

export const JOB_RUNS_RETENTION_DAYS = 60
export const AI_USAGE_RETENTION_DAYS = 180

const DAY_MS = 86_400_000

export async function pruneLogs(
  now: Date = new Date(),
): Promise<{ jobRuns: number; aiUsage: number }> {
  const [runs, usage] = await Promise.all([
    db
      .delete(jobRuns)
      .where(lt(jobRuns.startedAt, new Date(now.getTime() - JOB_RUNS_RETENTION_DAYS * DAY_MS)))
      .returning({ jobKey: jobRuns.jobKey }),
    db
      .delete(aiUsage)
      .where(lt(aiUsage.createdAt, new Date(now.getTime() - AI_USAGE_RETENTION_DAYS * DAY_MS)))
      .returning({ id: aiUsage.id }),
  ])
  return { jobRuns: runs.length, aiUsage: usage.length }
}

/** Daily housekeeping: old job runs and AI usage rows are deleted. */
export const pruneLogsJob: JobDefinition = {
  key: "system.prune-logs",
  // Any time from 03:30 until late evening, so a server that was down overnight still prunes today.
  due: (now) =>
    dailyPeriodDue(now, { time: "03:30", days: [1, 2, 3, 4, 5, 6, 7], graceMinutes: 1200 }),
  async run({ now }) {
    const removed = await pruneLogs(now)
    return `job_runs: ${removed.jobRuns}, ai_usage: ${removed.aiUsage}`
  },
}
