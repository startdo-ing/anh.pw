import { afterAll, describe, expect, spyOn, test } from "bun:test"
import { db } from "@anh-pw/db"
import { aiUsage, assistantActions, jobRuns } from "@anh-pw/db/schema"
import { and, eq, like } from "drizzle-orm"
import { DEFAULT_NOTES_SETTINGS } from "../notes/settings/schema"
import {
  claimJobRun,
  type JobDefinition,
  listJobs,
  registerJob,
  runDueJobs,
  startJobRunner,
} from "./jobs"
import {
  ACTION_LOG_RETENTION_DAYS,
  AI_USAGE_RETENTION_DAYS,
  JOB_RUNS_RETENTION_DAYS,
  pruneLogs,
} from "./pruneLogsJob"
import { JOB_REGISTRY } from "./registry"

const RUN = `test-jobs-${Date.now()}`
const key = (name: string) => `${RUN}.${name}`

async function runRow(jobKey: string, periodKey: string) {
  const rows = await db
    .select()
    .from(jobRuns)
    .where(and(eq(jobRuns.jobKey, jobKey), eq(jobRuns.periodKey, periodKey)))
  return rows[0] ?? null
}

describe("job runner (db)", () => {
  afterAll(async () => {
    await db.delete(jobRuns).where(like(jobRuns.jobKey, `${RUN}%`))
    await db.delete(aiUsage).where(like(aiUsage.feature, `${RUN}%`))
    await db.delete(assistantActions).where(like(assistantActions.source, `${RUN}%`))
  })

  test("only one caller can claim a period", async () => {
    const results = await Promise.all(
      Array.from({ length: 8 }, () => claimJobRun(key("claim"), "2026-12-25")),
    )
    expect(results.filter(Boolean).length).toBe(1)
    expect(await claimJobRun(key("claim"), "2026-12-25")).toBe(false)
    expect(await claimJobRun(key("claim"), "2026-12-26")).toBe(true)
  })

  test("runs due jobs once per period and records the result", async () => {
    let calls = 0
    const jobs: JobDefinition[] = [
      {
        key: key("done"),
        due: () => "p1",
        async run({ periodKey, settings }) {
          calls += 1
          expect(settings.brief.time).toBe("07:00")
          return `ran ${periodKey}`
        },
      },
      { key: key("not-due"), due: () => null, run: async () => "never" },
    ]
    const options = { jobs, settings: DEFAULT_NOTES_SETTINGS }

    const first = await runDueJobs(new Date(), options)
    expect(first).toEqual([{ key: key("done"), periodKey: "p1", status: "done", detail: "ran p1" }])
    expect(await runDueJobs(new Date(), options)).toEqual([])
    expect(calls).toBe(1)

    const row = await runRow(key("done"), "p1")
    expect(row?.status).toBe("done")
    expect(row?.detail).toBe("ran p1")
    expect(row?.finishedAt).toBeInstanceOf(Date)
    expect(await runRow(key("not-due"), "p1")).toBeNull()
  })

  test("a failing job is recorded as failed and does not stop the others", async () => {
    const order: string[] = []
    const jobs: JobDefinition[] = [
      {
        key: key("due-throws"),
        due: () => {
          throw new Error("bad due")
        },
        run: async () => "never",
      },
      {
        key: key("fails"),
        due: () => "p1",
        async run() {
          order.push("fails")
          throw new Error("boom")
        },
      },
      {
        key: key("skips"),
        due: () => "p1",
        async run() {
          order.push("skips")
          return { skipped: true, detail: "nothing to send" }
        },
      },
      {
        key: key("after"),
        due: () => "p1",
        async run() {
          order.push("after")
        },
      },
    ]
    // The runner logs the failures; keep the test output quiet and check they were reported.
    const logged = spyOn(console, "error").mockImplementation(() => {})
    const reports = await runDueJobs(new Date(), { jobs, settings: DEFAULT_NOTES_SETTINGS })
    expect(logged).toHaveBeenCalledTimes(2)
    expect(order).toEqual(["fails", "skips", "after"])
    expect(reports.map((r) => [r.key, r.status, r.detail])).toEqual([
      [key("fails"), "failed", "boom"],
      [key("skips"), "skipped", "nothing to send"],
      [key("after"), "done", null],
    ])
    expect((await runRow(key("fails"), "p1"))?.status).toBe("failed")
    expect((await runRow(key("skips"), "p1"))?.status).toBe("skipped")
    // A failed period stays claimed: it is not retried.
    expect(await runDueJobs(new Date(), { jobs, settings: DEFAULT_NOTES_SETTINGS })).toEqual([])
    logged.mockRestore()
  })

  test("the prune job removes only rows past their retention", async () => {
    const now = new Date()
    const daysAgo = (days: number) => new Date(now.getTime() - days * 86_400_000)
    await db.insert(jobRuns).values([
      {
        jobKey: key("old"),
        periodKey: "p",
        status: "done",
        startedAt: daysAgo(JOB_RUNS_RETENTION_DAYS + 1),
      },
      {
        jobKey: key("fresh"),
        periodKey: "p",
        status: "done",
        startedAt: daysAgo(JOB_RUNS_RETENTION_DAYS - 1),
      },
    ])
    await db.insert(aiUsage).values([
      { feature: `${RUN}-old`, createdAt: daysAgo(AI_USAGE_RETENTION_DAYS + 1) },
      { feature: `${RUN}-fresh`, createdAt: daysAgo(AI_USAGE_RETENTION_DAYS - 1) },
    ])
    const action = { tool: "t", summary: "s", entityType: "test", undo: { op: "none" } }
    await db.insert(assistantActions).values([
      { ...action, source: `${RUN}-old`, createdAt: daysAgo(ACTION_LOG_RETENTION_DAYS + 1) },
      { ...action, source: `${RUN}-fresh`, createdAt: daysAgo(ACTION_LOG_RETENTION_DAYS - 1) },
    ])

    const removed = await pruneLogs(now)
    expect(removed.actions).toBeGreaterThanOrEqual(1)
    const actions = await db
      .select()
      .from(assistantActions)
      .where(like(assistantActions.source, `${RUN}%`))
    expect(actions.map((row) => row.source)).toEqual([`${RUN}-fresh`])
    expect(removed.jobRuns).toBeGreaterThanOrEqual(1)
    expect(removed.aiUsage).toBeGreaterThanOrEqual(1)
    expect(await runRow(key("old"), "p")).toBeNull()
    expect(await runRow(key("fresh"), "p")).not.toBeNull()
    const usage = await db
      .select()
      .from(aiUsage)
      .where(like(aiUsage.feature, `${RUN}%`))
    expect(usage.map((u) => u.feature)).toEqual([`${RUN}-fresh`])
  })

  test("the registry lists unique, namespaced jobs and the runner stays off in tests", async () => {
    const keys = JOB_REGISTRY.map((job) => job.key)
    expect(keys).toContain("system.prune-logs")
    expect(new Set(keys).size).toBe(keys.length)
    for (const jobKey of keys) expect(jobKey).toMatch(/^[a-z0-9-]+(\.[a-z0-9-]+)+$/)
    const pruneJob = JOB_REGISTRY.find((job) => job.key === "system.prune-logs")
    expect(pruneJob?.due(new Date("2026-12-25T05:00:00+07:00"), DEFAULT_NOTES_SETTINGS)).toBe(
      "2026-12-25",
    )
    expect(pruneJob?.due(new Date("2026-12-25T02:00:00+07:00"), DEFAULT_NOTES_SETTINGS)).toBeNull()

    // The runner sees the registry plus anything registered at runtime, once per key.
    registerJob({ key: key("extra"), due: () => null, run: async () => {} })
    registerJob({ key: "system.prune-logs", due: () => null, run: async () => {} })
    const all = await listJobs()
    expect(all.filter((job) => job.key === "system.prune-logs")).toEqual([
      pruneJob as JobDefinition,
    ])
    expect(all.some((job) => job.key === key("extra"))).toBe(true)

    startJobRunner()
    const state = (globalThis as Record<PropertyKey, unknown>)[
      Symbol.for("anh.pw.notesJobRunner")
    ] as { started: boolean } | undefined
    expect(state?.started ?? false).toBe(false)
  })
})
