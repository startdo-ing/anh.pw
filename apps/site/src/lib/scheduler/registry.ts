/**
 * Every job the runner knows. To add one: write it in its own file (see
 * `pruneLogsJob.ts` for the shape), then add one import and one entry here.
 *
 * Keys are namespaced by feature ("brief.daily", "nudge.renewals", "sync.ics",
 * "automation.schedule") and must never change once shipped: the key is half of
 * the `job_runs` primary key.
 */
import type { JobDefinition } from "./jobs"
import { PROACTIVE_JOBS } from "./jobs/proactiveJobs"
import { SYNC_JOBS } from "./jobs/syncJobs"
import { pruneLogsJob } from "./pruneLogsJob"

export const JOB_REGISTRY: JobDefinition[] = [pruneLogsJob, ...PROACTIVE_JOBS, ...SYNC_JOBS]
