/**
 * The /notes job runner: named jobs, one run per period.
 *
 * A job says when it is due by returning a period key ("2026-12-25", "2026-W52",
 * an interval bucket). The runner claims `(job, period)` in `job_runs` with a
 * single INSERT … ON CONFLICT DO NOTHING, so a period runs at most once, also
 * across restarts and across processes. A claimed period is never retried: a job
 * that failed or was interrupted stays recorded as it was.
 *
 * Feature teams add jobs in `./registry.ts`, not here.
 */
import { db } from "@anh-pw/db"
import { jobRuns } from "@anh-pw/db/schema"
import { and, eq } from "drizzle-orm"
import { getNotesSettings, type NotesSettings } from "../notes/settings"

export {
  type DailyWindow,
  dailyPeriodDue,
  intervalPeriodDue,
  type WeeklyWindow,
  weeklyPeriodDue,
} from "./periods"

export interface JobRunContext {
  now: Date
  periodKey: string
  settings: NotesSettings
}

/** Return this from `run` to record the period as skipped instead of done. */
export interface JobSkipped {
  skipped: true
  detail?: string
}

export interface JobDefinition {
  /** Stable, unique, namespaced: "brief.daily", "sync.ics", "system.prune-logs". */
  key: string
  /** The period key when the job should run now, else `null`. Must be cheap and must not throw. */
  due(now: Date, settings: NotesSettings): string | null
  /** The returned string is stored as the run's detail (keep it short, never private content). */
  // biome-ignore lint/suspicious/noConfusingVoidType: a job may simply return nothing
  run(context: JobRunContext): Promise<string | void | JobSkipped>
}

export type JobRunOutcome = "done" | "failed" | "skipped"

export interface JobRunReport {
  key: string
  periodKey: string
  status: JobRunOutcome
  detail: string | null
}

const TICK_INTERVAL_MS = 60_000
const DETAIL_MAX_LENGTH = 500
const STATE_KEY = Symbol.for("anh.pw.notesJobRunner")

interface RunnerState {
  started: boolean
  timer: ReturnType<typeof setInterval> | null
  inFlight: Promise<JobRunReport[]> | null
  /** Always the newest module instance's tick, so a dev reload does not run stale code. */
  tick: (() => Promise<JobRunReport[]>) | null
  /** Jobs added with registerJob(); the registry's own list is read on every run. */
  jobs: Map<string, JobDefinition>
}

function getState(): RunnerState {
  const g = globalThis as Record<PropertyKey, unknown>
  const existing = g[STATE_KEY] as RunnerState | undefined
  if (existing) return existing
  const created: RunnerState = {
    started: false,
    timer: null,
    inFlight: null,
    tick: null,
    jobs: new Map(),
  }
  g[STATE_KEY] = created
  return created
}

/**
 * Adds (or replaces, by key) a job at runtime. Jobs that ship with the app are
 * listed in `./registry.ts` instead and need no call to this.
 */
export function registerJob(def: JobDefinition): void {
  getState().jobs.set(def.key, def)
}

/** Every job the runner will consider: the registry plus anything added with `registerJob`. */
export async function listJobs(): Promise<JobDefinition[]> {
  // Imported lazily: job files import helpers from this module.
  const { JOB_REGISTRY } = await import("./registry")
  const byKey = new Map<string, JobDefinition>()
  for (const def of getState().jobs.values()) byKey.set(def.key, def)
  for (const def of JOB_REGISTRY) byKey.set(def.key, def)
  return [...byKey.values()]
}

function clip(detail: string | null | undefined): string | null {
  if (!detail) return null
  return detail.length > DETAIL_MAX_LENGTH ? `${detail.slice(0, DETAIL_MAX_LENGTH - 1)}…` : detail
}

/**
 * Claims one period of a job. True only for the caller whose INSERT created the
 * row; every other caller, in this process or another, gets false.
 */
export async function claimJobRun(jobKey: string, periodKey: string): Promise<boolean> {
  const rows = await db
    .insert(jobRuns)
    .values({ jobKey, periodKey, status: "running" })
    .onConflictDoNothing()
    .returning({ jobKey: jobRuns.jobKey })
  return rows.length > 0
}

export async function finishJobRun(
  jobKey: string,
  periodKey: string,
  status: JobRunOutcome,
  detail?: string | null,
): Promise<void> {
  await db
    .update(jobRuns)
    .set({ status, detail: clip(detail), finishedAt: new Date() })
    .where(and(eq(jobRuns.jobKey, jobKey), eq(jobRuns.periodKey, periodKey)))
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

async function runOne(
  def: JobDefinition,
  now: Date,
  settings: NotesSettings,
): Promise<JobRunReport | null> {
  let periodKey: string | null
  try {
    periodKey = def.due(now, settings)
  } catch (error) {
    console.error(`[Jobs] ${def.key}: due() threw:`, error)
    return null
  }
  if (!periodKey) return null
  if (!(await claimJobRun(def.key, periodKey))) return null

  let status: JobRunOutcome = "done"
  let detail: string | null = null
  try {
    const result = await def.run({ now, periodKey, settings })
    if (typeof result === "string") {
      detail = result
    } else if (typeof result === "object" && result !== null && result.skipped) {
      status = "skipped"
      detail = result.detail ?? null
    }
  } catch (error) {
    status = "failed"
    detail = errorMessage(error)
    console.error(`[Jobs] ${def.key} (${periodKey}) failed:`, error)
  }

  try {
    await finishJobRun(def.key, periodKey, status, detail)
  } catch (error) {
    console.error(`[Jobs] ${def.key} (${periodKey}): could not record the result:`, error)
  }
  return { key: def.key, periodKey, status, detail: clip(detail) }
}

/**
 * Runs every job that is due and not yet claimed for its period, one after the
 * other. A job that throws is recorded as failed and never stops the others.
 * `options.jobs` replaces the registry (tests).
 */
export async function runDueJobs(
  now: Date = new Date(),
  options: { jobs?: readonly JobDefinition[]; settings?: NotesSettings } = {},
): Promise<JobRunReport[]> {
  const jobs = options.jobs ?? (await listJobs())
  const settings = options.settings ?? (await getNotesSettings())
  const reports: JobRunReport[] = []
  for (const def of jobs) {
    try {
      const report = await runOne(def, now, settings)
      if (report) reports.push(report)
    } catch (error) {
      console.error(`[Jobs] ${def.key}: unexpected runner error:`, error)
    }
  }
  return reports
}

async function tick(): Promise<JobRunReport[]> {
  const state = getState()
  if (state.inFlight) return state.inFlight
  state.inFlight = runDueJobs()
    .catch((error) => {
      console.error("[Jobs] tick failed:", error)
      return [] as JobRunReport[]
    })
    .finally(() => {
      state.inFlight = null
    })
  return state.inFlight
}

/** Starts the 60 s tick once per process. Does nothing in tests or without a database. */
export function startJobRunner(): void {
  if (!process.env.DATABASE_URL?.trim()) return
  if (process.env.NODE_ENV === "test") return
  const state = getState()
  state.tick = tick
  if (state.started) return
  state.started = true
  state.timer = setInterval(() => {
    void getState().tick?.()
  }, TICK_INTERVAL_MS)
  if (typeof state.timer === "object" && state.timer !== null && "unref" in state.timer) {
    state.timer.unref()
  }
  // Do not wait a full interval after a restart.
  void tick()
}

/** Called on every request and by /health. Never blocks and never throws. */
export function ensureJobRunner(): void {
  try {
    startJobRunner()
  } catch (error) {
    console.error("[Jobs] could not start the runner:", error)
  }
}
