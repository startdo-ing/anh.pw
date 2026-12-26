/**
 * The proactive jobs against the real local database, with a fake clock far in
 * the future (2043) so nothing collides with real periods. Every row this file
 * creates is removed in `afterAll`. Telegram and the AI provider are a mocked
 * `fetch`; nothing leaves the machine.
 */
import { afterAll, afterEach, beforeEach, describe, expect, mock, spyOn, test } from "bun:test"
import { db } from "@anh-pw/db"
import {
  briefs,
  jobRuns,
  memos,
  noteLifecycleReminders,
  notifications,
  proactiveNudges,
} from "@anh-pw/db/schema"
import { and, eq, inArray, like, or } from "drizzle-orm"
import * as aiGuard from "../ai/guard"
import { createHabit, deleteHabit, setHabitCheckin } from "../habits/model"
import {
  applyNotesSettingsPatch,
  DEFAULT_NOTES_SETTINGS,
  type NotesSettingsPatch,
} from "../notes/settings/schema"
import { runDueJobs } from "../scheduler/jobs"
import {
  dailyBriefJob,
  documentNudgeJob,
  goalNudgeJob,
  PROACTIVE_JOBS,
  weeklyReviewJob,
} from "../scheduler/jobs/proactiveJobs"
import { sendDueLifecycleReminders } from "../scheduler/noteLifecycleReminders"
import { JOB_REGISTRY } from "../scheduler/registry"
import { createVaultDocument, deleteVaultDocument } from "../vault/model"
import { writeBriefSummary } from "./aiSummary"
import { type BriefSources, loadBriefSources } from "./collect"
import { getProactiveStatus, previewBrief, sendDailyBrief, sendWeeklyReview } from "./deliver"
import { goal, person, scheduleItem, taskNote } from "./fixtures"
import type { BriefSourceNote } from "./items"
import {
  type DocumentNudge,
  sendDocumentNudges,
  sendEventNudges,
  sendGoalNudges,
  sendPeopleNudges,
} from "./nudges"
import { getBrief, getLastDeliveredBrief, listBriefHistory } from "./store"
import { DAILY_BRIEF_JOB_KEY, WEEKLY_REVIEW_JOB_KEY } from "./windows"

const RUN = `ptest${Date.now()}`
const YEAR = "2043"
const realFetch = globalThis.fetch
const ENV_KEYS = ["TELEGRAM_BOT_TOKEN", "TELEGRAM_CHAT_ID", "APP_URL", "AI_API_KEY"] as const
const savedEnv: Record<string, string | undefined> = {}
const createdMemoIds: string[] = []
const createdDocumentIds: string[] = []
const createdHabitIds: string[] = []

function settings(patch: NotesSettingsPatch = {}) {
  return applyNotesSettingsPatch(DEFAULT_NOTES_SETTINGS, patch)
}

/** A moment in the test year, given as Vietnam wall-clock time. */
function vn(monthDay: string, time: string): Date {
  return new Date(`${YEAR}-${monthDay}T${time}:00+07:00`)
}

function sources(partial: Partial<BriefSources> = {}): BriefSources {
  return {
    notes: [],
    lockedSpaces: [],
    scheduleItems: [],
    people: [],
    goals: [],
    inboxWaiting: null,
    habits: null,
    documents: [],
    ...partial,
  }
}

const TELEGRAM_ONLY: NotesSettingsPatch = {
  notifications: { channels: { inapp: false, telegram: true, webpush: false } },
}

/** Replaces fetch. Anything but the scripted hosts fails the test. */
function mockNetwork(handlers: { telegram?: () => Response; ai?: () => Response }): string[] {
  const calls: string[] = []
  globalThis.fetch = mock(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = String(input)
    calls.push(`${url} ${typeof init.body === "string" ? init.body : ""}`)
    if (url.startsWith("https://api.telegram.org/")) {
      return handlers.telegram?.() ?? Response.json({ ok: true })
    }
    if (url.startsWith("https://ai.test/")) {
      return (
        handlers.ai?.() ??
        Response.json({ choices: [{ message: { content: "ok" }, finish_reason: "stop" }] })
      )
    }
    throw new Error(`unexpected fetch to ${url}`)
  }) as unknown as typeof fetch
  return calls
}

function useTelegram() {
  process.env.TELEGRAM_BOT_TOKEN = "test-token"
  process.env.TELEGRAM_CHAT_ID = "4242"
}

async function notificationsFor(pattern: string) {
  return db
    .select()
    .from(notifications)
    .where(or(like(notifications.title, pattern), like(notifications.body, pattern)))
}

async function runRow(jobKey: string, periodKey: string) {
  const [row] = await db
    .select()
    .from(jobRuns)
    .where(and(eq(jobRuns.jobKey, jobKey), eq(jobRuns.periodKey, periodKey)))
  return row ?? null
}

async function createLifecycleMemo(title: string, dateKey: string): Promise<BriefSourceNote> {
  const content = `${RUN} ${title}`
  const metadata = { custom: { renews: dateKey }, customRoles: { renews: "lifecycle" } }
  const [row] = await db
    .insert(memos)
    .values({ content, metadata, visibility: "private" })
    .returning({ id: memos.id })
  createdMemoIds.push(row.id)
  return { id: row.id, content, space: null, metadata }
}

async function reminderRows(memoId: string) {
  const rows = await db
    .select()
    .from(noteLifecycleReminders)
    .where(eq(noteLifecycleReminders.memoId, memoId))
  return rows.map((row) => row.daysBefore).sort((a, b) => a - b)
}

async function cleanUp() {
  const jobKeys = PROACTIVE_JOBS.map((job) => job.key)
  await db
    .delete(jobRuns)
    .where(and(inArray(jobRuns.jobKey, jobKeys), like(jobRuns.periodKey, `${YEAR}-%`)))
  await db.delete(briefs).where(like(briefs.periodKey, `${YEAR}-%`))
  await db.delete(notifications).where(
    or(
      like(notifications.url, `/notes/brief?%date=${YEAR}-%`),
      like(notifications.title, `%${RUN}%`),
      like(notifications.body, `%${RUN}%`),
      // Document reminders that left the app carry no title: find them by their key.
      like(notifications.dedupeKey, `nudge.document:${RUN}%`),
      ...createdDocumentIds.map((id) => like(notifications.dedupeKey, `nudge.document:${id}%`)),
    ),
  )
  await db.delete(proactiveNudges).where(like(proactiveNudges.itemKey, `${RUN}%`))
  if (createdDocumentIds.length > 0) {
    await db.delete(proactiveNudges).where(inArray(proactiveNudges.itemKey, createdDocumentIds))
    for (const id of createdDocumentIds) await deleteVaultDocument(id)
  }
  for (const id of createdHabitIds) await deleteHabit(id)
  if (createdMemoIds.length > 0) await db.delete(memos).where(inArray(memos.id, createdMemoIds))
}

describe("proactive (db)", () => {
  beforeEach(() => {
    // Failed sends are logged by design; keep the test output quiet.
    spyOn(console, "error").mockImplementation(() => {})
    for (const key of ENV_KEYS) {
      savedEnv[key] = process.env[key]
      delete process.env[key]
    }
  })
  afterEach(() => {
    mock.restore()
    globalThis.fetch = realFetch
    for (const key of ENV_KEYS) {
      if (savedEnv[key] === undefined) delete process.env[key]
      else process.env[key] = savedEnv[key]
    }
  })
  afterAll(cleanUp)

  test("the jobs are registered with the runner", () => {
    const keys = JOB_REGISTRY.map((job) => job.key)
    for (const key of [
      "brief.daily",
      "review.weekly",
      "nudge.renewals",
      "nudge.goals",
      "nudge.events",
      "nudge.people",
      "nudge.documents",
    ]) {
      expect(keys).toContain(key)
    }
    expect(new Set(keys).size).toBe(keys.length)
  })

  // ─── Daily brief ───────────────────────────────────────────────────────────

  test("send: the brief is stored, shown in the app and its delivery recorded", async () => {
    mockNetwork({})
    const now = vn("01-05", "07:00")
    const result = await sendDailyBrief({
      now,
      trigger: "manual",
      settings: settings({ brief: { language: "en" } }),
      sources: sources({
        notes: [taskNote(`${RUN} pay rent`, { dueAt: `${YEAR}-01-05` })],
        inboxWaiting: 2,
      }),
    })
    expect(result.delivery).toEqual({ inapp: "sent", telegram: "skipped", webpush: "skipped" })
    expect(result.delivered).toBe(true)
    expect(result.ai).toBe("off")
    expect(result.url).toBe(`/notes/brief?date=${YEAR}-01-05`)

    const stored = await getBrief("daily", `${YEAR}-01-05`)
    expect(stored?.data).toMatchObject({ kind: "daily", dateKey: `${YEAR}-01-05`, isEmpty: false })
    expect(stored?.delivered).toMatchObject({
      trigger: "manual",
      notificationId: result.notificationId,
      channels: { inapp: "sent" },
    })

    const [row] = await db
      .select()
      .from(notifications)
      .where(eq(notifications.id, result.notificationId ?? ""))
    expect(row).toMatchObject({ kind: "brief", url: `/notes/brief?date=${YEAR}-01-05` })
    expect(row.title).toContain("Daily brief")
    expect(row.body).toContain(`${RUN} pay rent`)
    expect(row.body).toContain("Inbox: 2 waiting")
    expect((await getLastDeliveredBrief("daily"))?.periodKey).toBe(`${YEAR}-01-05`)
  })

  test("send: an empty day still sends a short brief in the owner's language", async () => {
    mockNetwork({})
    const result = await sendDailyBrief({
      now: vn("01-06", "07:00"),
      trigger: "manual",
      settings: settings(),
      sources: sources(),
    })
    const [row] = await db
      .select()
      .from(notifications)
      .where(eq(notifications.id, result.notificationId ?? ""))
    expect(row.title).toContain("Bản tin")
    expect(row.body).toBe("Hôm nay không có gì cần bạn lo.")
    expect((await getBrief("daily", `${YEAR}-01-06`))?.data.isEmpty).toBe(true)
  })

  test("send: the brief's own channel switches narrow the channels", async () => {
    useTelegram()
    const calls = mockNetwork({})
    const base: NotesSettingsPatch = {
      notifications: { channels: { inapp: true, telegram: true, webpush: false } },
    }
    const both = await sendDailyBrief({
      now: vn("01-07", "07:00"),
      trigger: "manual",
      settings: settings(base),
      sources: sources(),
    })
    expect(both.delivery).toEqual({ inapp: "sent", telegram: "sent", webpush: "skipped" })
    expect(calls.filter((call) => call.includes("api.telegram.org"))).toHaveLength(1)
    // The message is plain text with the title, the body and nothing else private.
    expect(calls[0]).toContain("Bản tin")

    const inAppOnly = await sendDailyBrief({
      now: vn("01-07", "07:00"),
      trigger: "manual",
      settings: settings({ ...base, brief: { channels: { telegram: false } } }),
      sources: sources(),
    })
    expect(inAppOnly.delivery.telegram).toBe("skipped")
    expect(calls.filter((call) => call.includes("api.telegram.org"))).toHaveLength(1)
  })

  test("send: a failed Telegram delivery is recorded as failed, not as sent", async () => {
    useTelegram()
    mockNetwork({ telegram: () => new Response("nope", { status: 500 }) })
    const result = await sendDailyBrief({
      now: vn("01-08", "07:00"),
      trigger: "manual",
      settings: settings(TELEGRAM_ONLY),
      sources: sources(),
    })
    expect(result.delivery).toEqual({ inapp: "skipped", telegram: "failed", webpush: "skipped" })
    expect(result.delivered).toBe(false)
    expect((await getBrief("daily", `${YEAR}-01-08`))?.delivered.channels?.telegram).toBe("failed")
  })

  test("live data: habits and vault documents reach the brief and the review", async () => {
    mockNetwork({})
    const now = vn("02-12", "07:00") // a Thursday
    const made = await createHabit(
      {
        name: `${RUN} morning run`,
        icon: "run",
        color: null,
        cadence: "daily",
        weekdays: [],
        weeklyTarget: 3,
        dailyTarget: 1,
        goalId: null,
      },
      `${YEAR}-02-09`,
    )
    if (!made.ok) throw new Error(`the test habit could not be created: ${made.code}`)
    createdHabitIds.push(made.habit.id)
    await setHabitCheckin(made.habit.id, `${YEAR}-02-10`, 1, `${YEAR}-02-12`)
    await setHabitCheckin(made.habit.id, `${YEAR}-02-11`, 1, `${YEAR}-02-12`)

    const document = await createVaultDocument({
      title: `${RUN} Ho chieu`,
      docType: "passport",
      holderName: `Holder ${RUN}`,
      personId: null,
      issueDateKey: null,
      expiryDateKey: `${YEAR}-02-20`,
      reminderDays: [30, 7],
      notes: `number ${RUN}-999`,
    })
    if (!document) throw new Error("the test document could not be created")
    createdDocumentIds.push(document.id)

    const on = settings({ brief: { language: "en" } })
    const loaded = await loadBriefSources({ now, settings: on })
    expect(loaded.habits?.some((habit) => habit.id === made.habit.id)).toBe(true)
    const mine = loaded.documents.filter((entry) => entry.documentId === document.id)
    expect(mine).toEqual([
      {
        documentId: document.id,
        title: `${RUN} Ho chieu`,
        docType: "passport",
        expiryDateKey: `${YEAR}-02-20`,
        url: `/notes?view=money&m_tab=documents&m_doc=${document.id}`,
      },
    ])
    // The holder and the notes of a document are never loaded for a brief.
    expect(JSON.stringify(loaded.documents)).not.toContain("Holder")
    expect(JSON.stringify(loaded.documents)).not.toContain("number")

    const daily = await previewBrief("daily", { now, settings: on })
    if (daily.data.kind !== "daily") throw new Error("expected a daily brief")
    expect(
      daily.data.sections.habits?.items.find((item) => item.habitId === made.habit.id),
    ).toMatchObject({ name: `${RUN} morning run`, done: false, streak: 2, streakUnit: "day" })
    expect(
      daily.data.sections.documents?.items.find((item) => item.documentId === document.id),
    ).toMatchObject({ title: `${RUN} Ho chieu`, docType: "passport", daysLeft: 8 })
    // The text is what gets sent: the habit by name, the document by type only.
    expect(daily.text).toContain(`${RUN} morning run · not yet · 2-day streak`)
    expect(daily.text).toContain("Passport · in 8 days · Document")
    expect(daily.text).not.toContain("Ho chieu")

    const weekly = await previewBrief("weekly", { now, settings: on })
    if (weekly.data.kind !== "weekly") throw new Error("expected a weekly review")
    expect(weekly.data.habits?.items.find((item) => item.habitId === made.habit.id)).toMatchObject({
      done: 2,
      expected: 7,
      streak: 2,
    })

    // Habits switched off: nothing about habits is read or shown.
    const off = settings({ habits: { enabled: false }, brief: { language: "en" } })
    expect((await loadBriefSources({ now, settings: off })).habits).toBeNull()
    const dailyOff = await previewBrief("daily", { now, settings: off })
    expect(dailyOff.data.kind === "daily" && dailyOff.data.sections.habits).toBeUndefined()
    expect(dailyOff.text).not.toContain("morning run")
    const weeklyOff = await previewBrief("weekly", { now, settings: off })
    expect("habits" in weeklyOff.data).toBe(false)
    // Sources that carry habits anyway are still ignored while the feature is off.
    const forced = await sendDailyBrief({
      now,
      settings: off,
      trigger: "manual",
      sources: sources({ habits: loaded.habits }),
    })
    expect(forced.brief.data.kind === "daily" && forced.brief.data.sections.habits).toBeUndefined()
  })

  test("preview builds without storing or sending", async () => {
    const calls = mockNetwork({})
    const before = (await listBriefHistory({ kind: "daily", limit: 1, offset: 0 })).total
    const preview = await previewBrief("daily", { now: vn("02-01", "07:00"), settings: settings() })
    expect(preview.data).toMatchObject({ kind: "daily", dateKey: `${YEAR}-02-01` })
    expect(preview.title).toContain("Bản tin")
    expect(await getBrief("daily", `${YEAR}-02-01`)).toBeNull()
    expect((await listBriefHistory({ kind: "daily", limit: 1, offset: 0 })).total).toBe(before)
    expect(calls).toHaveLength(0)
    const weekly = await previewBrief("weekly", { now: vn("02-01", "07:00"), settings: settings() })
    expect(weekly.data.kind).toBe("weekly")
  })

  // ─── The daily job on a fake clock ─────────────────────────────────────────

  test("job: off → not due; on → once at the chosen time, never twice", async () => {
    mockNetwork({})
    const jobs = [dailyBriefJob]
    const day = `${YEAR}-03-02`
    const off = settings()
    const on = settings({ brief: { enabled: true } })

    // Switched off: the runner has nothing to report, at any time of day.
    expect(await runDueJobs(vn("03-02", "07:05"), { jobs, settings: off })).toEqual([])
    expect(await runRow(DAILY_BRIEF_JOB_KEY, day)).toBeNull()

    // Switched on, before the time: not due.
    expect(await runDueJobs(vn("03-02", "06:59"), { jobs, settings: on })).toEqual([])

    // At the time: sent once.
    const reports = await runDueJobs(vn("03-02", "07:00"), { jobs, settings: on })
    expect(reports).toHaveLength(1)
    expect(reports[0]).toMatchObject({ key: DAILY_BRIEF_JOB_KEY, periodKey: day, status: "done" })
    expect(reports[0].detail).toContain("inapp: sent")
    expect((await getBrief("daily", day))?.delivered.trigger).toBe("schedule")

    // Every later tick that day, a restart, a changed time: nothing more.
    expect(await runDueJobs(vn("03-02", "07:01"), { jobs, settings: on })).toEqual([])
    expect(await runDueJobs(vn("03-02", "10:30"), { jobs, settings: on })).toEqual([])
    const moved = settings({ brief: { enabled: true, time: "09:00" } })
    expect(await runDueJobs(vn("03-02", "09:05"), { jobs, settings: moved })).toEqual([])

    const sent = await db
      .select()
      .from(notifications)
      .where(eq(notifications.dedupeKey, `daily-brief:${day}`))
    expect(sent).toHaveLength(1)

    // Switched off again: the next day is not due.
    expect(await runDueJobs(vn("03-03", "07:00"), { jobs, settings: off })).toEqual([])
    expect(await getBrief("daily", `${YEAR}-03-03`)).toBeNull()
  })

  test("job: two runners at the same minute send one brief", async () => {
    mockNetwork({})
    const on = settings({ brief: { enabled: true } })
    const now = vn("03-05", "07:00")
    const results = await Promise.all(
      Array.from({ length: 4 }, () => runDueJobs(now, { jobs: [dailyBriefJob], settings: on })),
    )
    expect(results.flat()).toHaveLength(1)
    const sent = await db
      .select()
      .from(notifications)
      .where(eq(notifications.dedupeKey, `daily-brief:${YEAR}-03-05`))
    expect(sent).toHaveLength(1)
  })

  test("job: a server that was down sends on its next start, until the cut-off", async () => {
    mockNetwork({})
    const jobs = [dailyBriefJob]
    const on = settings({ brief: { enabled: true } })

    // Back at 09:40, inside the default 4-hour cut-off: sent for that day.
    const late = await runDueJobs(vn("03-09", "09:40"), { jobs, settings: on })
    expect(late).toHaveLength(1)
    expect(late[0].periodKey).toBe(`${YEAR}-03-09`)

    // Back at 11:30, after the cut-off: that day is skipped for good.
    expect(await runDueJobs(vn("03-10", "11:30"), { jobs, settings: on })).toEqual([])
    expect(await runDueJobs(vn("03-10", "23:00"), { jobs, settings: on })).toEqual([])
    expect(await getBrief("daily", `${YEAR}-03-10`)).toBeNull()

    // The following day is sent normally.
    expect(await runDueJobs(vn("03-11", "07:00"), { jobs, settings: on })).toHaveLength(1)
  })

  test("job: only on the chosen weekdays", async () => {
    mockNetwork({})
    // 14 March 2043 is a Saturday, the 16th a Monday.
    const weekdays = settings({ brief: { enabled: true, days: [1, 2, 3, 4, 5] } })
    expect(
      await runDueJobs(vn("03-14", "07:00"), { jobs: [dailyBriefJob], settings: weekdays }),
    ).toEqual([])
    expect(
      await runDueJobs(vn("03-15", "07:00"), { jobs: [dailyBriefJob], settings: weekdays }),
    ).toEqual([])
    expect(
      await runDueJobs(vn("03-16", "07:00"), { jobs: [dailyBriefJob], settings: weekdays }),
    ).toHaveLength(1)
  })

  test("status: next brief follows what the runner has already done", async () => {
    mockNetwork({})
    const on = settings({ brief: { enabled: true } })
    const base = { settings: on, timezone: "Asia/Ho_Chi_Minh", aiConfigured: false }

    const before = await getProactiveStatus({ ...base, now: vn("03-20", "06:00") })
    expect(before.daily.next).toEqual({
      state: "scheduled",
      dateKey: `${YEAR}-03-20`,
      time: "07:00",
    })
    const due = await getProactiveStatus({ ...base, now: vn("03-20", "07:30") })
    expect(due.daily.next).toMatchObject({ state: "due_now" })

    await runDueJobs(vn("03-20", "07:30"), { jobs: [dailyBriefJob], settings: on })
    const after = await getProactiveStatus({ ...base, now: vn("03-20", "07:31") })
    expect(after.daily.next).toEqual({
      state: "scheduled",
      dateKey: `${YEAR}-03-21`,
      time: "07:00",
    })
    expect(after.daily.last?.channels?.inapp).toBe("sent")

    const off = await getProactiveStatus({
      ...base,
      settings: settings(),
      now: vn("03-20", "06:00"),
    })
    expect(off.daily).toMatchObject({ enabled: false, next: { state: "off" } })
    expect(off.weekly.next).toEqual({ state: "off" })
  })

  // ─── Weekly review ─────────────────────────────────────────────────────────

  test("weekly review: once a week on the chosen day, stored under its ISO week", async () => {
    mockNetwork({})
    const jobs = [weeklyReviewJob]
    const on = settings({ weeklyReview: { enabled: true }, brief: { language: "en" } })
    // 5 April 2043 is a Sunday, in ISO week 14.
    expect(await runDueJobs(vn("04-05", "18:00"), { jobs, settings: settings() })).toEqual([])
    expect(await runDueJobs(vn("04-04", "18:00"), { jobs, settings: on })).toEqual([])
    const reports = await runDueJobs(vn("04-05", "18:10"), { jobs, settings: on })
    expect(reports).toHaveLength(1)
    expect(reports[0]).toMatchObject({ key: WEEKLY_REVIEW_JOB_KEY, periodKey: `${YEAR}-W14` })
    expect(await runDueJobs(vn("04-05", "19:00"), { jobs, settings: on })).toEqual([])

    const stored = await getBrief("weekly", `${YEAR}-W14`)
    expect(stored?.data).toMatchObject({ kind: "weekly", weekKey: `${YEAR}-W14` })
    const [row] = await db
      .select()
      .from(notifications)
      .where(eq(notifications.dedupeKey, `weekly-brief:${YEAR}-W14`))
    expect(row).toMatchObject({
      kind: "weekly_review",
      url: `/notes/brief?kind=weekly&date=${YEAR}-W14`,
    })
    expect(row.title).toContain("Weekly review")
  })

  test("weekly review: sent by hand from fixed data", async () => {
    mockNetwork({})
    const result = await sendWeeklyReview({
      now: vn("04-15", "10:00"),
      trigger: "manual",
      settings: settings({ brief: { language: "en" } }),
      sources: sources({
        notes: [
          taskNote(`${RUN} shipped`, {
            status: "done",
            completedAt: `${YEAR}-04-14T03:00:00.000Z`,
          }),
        ],
      }),
    })
    expect(result.delivered).toBe(true)
    const [row] = await db
      .select()
      .from(notifications)
      .where(eq(notifications.id, result.notificationId ?? ""))
    expect(row.body).toContain("Done this week (1)")
    expect(row.body).toContain(`${RUN} shipped`)
  })

  // ─── Nudges ────────────────────────────────────────────────────────────────

  test("goal nudges: once per item and day, then a 7-day cool-down", async () => {
    mockNetwork({})
    const s = settings({ brief: { language: "en" } })
    const goals = [
      goal({
        id: `${RUN}-goal-a`,
        title: `${RUN} run`,
        status: "at_risk",
        startDateStr: `${YEAR}-01-01`,
        endDateStr: `${YEAR}-12-31`,
      }),
      goal({
        id: `${RUN}-goal-b`,
        title: `${RUN} read`,
        status: "at_risk",
        startDateStr: `${YEAR}-01-01`,
        endDateStr: `${YEAR}-12-31`,
      }),
    ]

    const first = await sendGoalNudges({ now: vn("05-04", "08:00"), settings: s, goals })
    expect(first).toEqual({ sent: 2, failed: 0, alreadySent: 0 })
    // Both goals arrive as one notification.
    const digests = await notificationsFor(`%${RUN} run%`)
    expect(digests).toHaveLength(1)
    expect(digests[0]).toMatchObject({ kind: "goal", url: "/notes?view=goals" })
    expect(digests[0].body).toContain(`${RUN} read`)

    // Later the same day, and the days after: nothing.
    expect(await sendGoalNudges({ now: vn("05-04", "08:30"), settings: s, goals })).toEqual({
      sent: 0,
      failed: 0,
      alreadySent: 2,
    })
    expect((await sendGoalNudges({ now: vn("05-08", "08:00"), settings: s, goals })).sent).toBe(0)
    expect(await notificationsFor(`%${RUN} run%`)).toHaveLength(1)

    // A goal that turns up later is nudged on its own.
    const third = goal({
      id: `${RUN}-goal-c`,
      title: `${RUN} save`,
      status: "at_risk",
      startDateStr: `${YEAR}-01-01`,
      endDateStr: `${YEAR}-12-31`,
    })
    const mixed = await sendGoalNudges({
      now: vn("05-08", "09:00"),
      settings: s,
      goals: [...goals, third],
    })
    expect(mixed).toEqual({ sent: 1, failed: 0, alreadySent: 2 })
    const single = await notificationsFor(`%${RUN} save%`)
    expect(single[0].title).toBe(`Goal at risk: ${RUN} save`)

    // After the cool-down the first two are due again.
    expect((await sendGoalNudges({ now: vn("05-11", "08:00"), settings: s, goals })).sent).toBe(2)
  })

  test("goal nudges: two processes at once send one notification", async () => {
    mockNetwork({})
    const s = settings({ brief: { language: "en" } })
    const goals = [
      goal({
        id: `${RUN}-goal-race`,
        title: `${RUN} race`,
        status: "at_risk",
        startDateStr: `${YEAR}-01-01`,
        endDateStr: `${YEAR}-12-31`,
      }),
    ]
    const results = await Promise.all(
      Array.from({ length: 5 }, () =>
        sendGoalNudges({ now: vn("05-20", "08:00"), settings: s, goals }),
      ),
    )
    expect(results.reduce((sum, result) => sum + result.sent, 0)).toBe(1)
    expect(await notificationsFor(`%${RUN} race%`)).toHaveLength(1)
  })

  test("nudges: a failed delivery is not recorded and is tried again", async () => {
    useTelegram()
    let telegramOk = false
    mockNetwork({
      telegram: () =>
        telegramOk ? Response.json({ ok: true }) : new Response("x", { status: 502 }),
    })
    const s = settings({ ...TELEGRAM_ONLY, brief: { language: "en" } })
    const people = [person({ id: `${RUN}-person-a`, name: `${RUN} Minh`, cadenceDays: 14 })]

    const failed = await sendPeopleNudges({ now: vn("06-01", "08:00"), settings: s, people })
    expect(failed).toEqual({ sent: 0, failed: 1, alreadySent: 0 })
    const claims = await db
      .select()
      .from(proactiveNudges)
      .where(eq(proactiveNudges.itemKey, `${RUN}-person-a`))
    expect(claims).toHaveLength(0)

    telegramOk = true
    const retried = await sendPeopleNudges({ now: vn("06-01", "08:30"), settings: s, people })
    expect(retried).toEqual({ sent: 1, failed: 0, alreadySent: 0 })
    expect(await sendPeopleNudges({ now: vn("06-01", "09:00"), settings: s, people })).toEqual({
      sent: 0,
      failed: 0,
      alreadySent: 1,
    })
  })

  test("nudges: with every channel off nothing is sent and nothing is recorded", async () => {
    mockNetwork({})
    const s = settings({
      notifications: { channels: { inapp: false, telegram: false, webpush: false } },
    })
    const people = [person({ id: `${RUN}-person-off`, name: `${RUN} Off`, cadenceDays: 14 })]
    expect(await sendPeopleNudges({ now: vn("06-02", "08:00"), settings: s, people })).toEqual({
      sent: 0,
      failed: 0,
      alreadySent: 0,
    })
    expect(await notificationsFor(`%${RUN} Off%`)).toHaveLength(0)
  })

  test("event reminders: one per event and reminder day, never repeated", async () => {
    mockNetwork({})
    const s = settings({ brief: { language: "en" } })
    const items = [
      scheduleItem({
        id: `${RUN}-event-a`,
        title: `${RUN} dentist`,
        dateStr: `${YEAR}-07-10`,
        startTime: "14:00",
        location: "Clinic",
        reminderDays: [1, 0],
      }),
    ]
    expect(
      (await sendEventNudges({ now: vn("07-08", "08:00"), settings: s, scheduleItems: items }))
        .sent,
    ).toBe(0)
    expect(
      (await sendEventNudges({ now: vn("07-09", "08:00"), settings: s, scheduleItems: items }))
        .sent,
    ).toBe(1)
    expect(
      (await sendEventNudges({ now: vn("07-09", "12:00"), settings: s, scheduleItems: items }))
        .sent,
    ).toBe(0)
    expect(
      (await sendEventNudges({ now: vn("07-10", "08:00"), settings: s, scheduleItems: items }))
        .sent,
    ).toBe(1)
    const sent = await notificationsFor(`%${RUN} dentist%`)
    expect(sent.map((row) => row.title).sort()).toEqual([
      `Today: ${RUN} dentist`,
      `Tomorrow: ${RUN} dentist`,
    ])
    expect(sent[0]).toMatchObject({
      kind: "event",
      url: `/notes?view=calendar&month=${YEAR}-07&day=${YEAR}-07-10`,
    })
    expect(sent[0].body).toContain("14:00")
    expect(sent[0].body).toContain("Clinic")
  })

  test("nudge job: off → not due; on → due only inside the daytime window", async () => {
    mockNetwork({})
    const jobs = [goalNudgeJob]
    expect(await runDueJobs(vn("08-01", "09:00"), { jobs, settings: settings() })).toEqual([])
    const on = settings({ nudges: { goals: { enabled: true } } })
    expect(await runDueJobs(vn("08-01", "07:30"), { jobs, settings: on })).toEqual([])
    expect(await runDueJobs(vn("08-01", "21:00"), { jobs, settings: on })).toEqual([])
    const reports = await runDueJobs(vn("08-01", "09:00"), { jobs, settings: on })
    expect(reports).toHaveLength(1)
    expect(reports[0].status).toBe("done")
    expect(reports[0].detail).toContain("sent:")
    // The same half hour is not run twice; the next one is.
    expect(await runDueJobs(vn("08-01", "09:10"), { jobs, settings: on })).toEqual([])
    expect(await runDueJobs(vn("08-01", "09:31"), { jobs, settings: on })).toHaveLength(1)
  })

  // ─── Document reminders (the vault) ────────────────────────────────────────

  function documentReminder(partial: Partial<DocumentNudge> & { documentId: string }) {
    return {
      title: `${RUN} Travel paper of Tran Thi Holder`,
      docType: "passport",
      holderName: "Tran Thi Holder",
      expiryDateKey: `${YEAR}-04-10`,
      daysLeft: 30,
      url: `/notes?view=money&m_tab=documents&m_doc=${partial.documentId}`,
      ...partial,
    }
  }

  async function documentNotifications(documentId: string) {
    const rows = await db
      .select()
      .from(notifications)
      .where(like(notifications.dedupeKey, `nudge.document:${documentId}:%`))
    return rows.sort((a, b) => (a.dedupeKey ?? "").localeCompare(b.dedupeKey ?? ""))
  }

  test("document reminders: the title stays in the app; Telegram gets type and days only", async () => {
    useTelegram()
    process.env.APP_URL = "https://notes.test"
    const calls = mockNetwork({})
    const s = settings({
      notifications: { channels: { inapp: true, telegram: true, webpush: false } },
      brief: { language: "en" },
    })
    const id = `${RUN}-doc-a`
    const reminders = [documentReminder({ documentId: id })]
    const now = vn("03-11", "08:00")

    expect(await sendDocumentNudges({ now, settings: s, reminders })).toEqual({
      sent: 1,
      failed: 0,
      alreadySent: 0,
    })

    const [inApp, outbound] = await documentNotifications(id)
    // In the app: the title, and a link to the document itself.
    expect(inApp).toMatchObject({
      kind: "renewal",
      title: `${RUN} Travel paper of Tran Thi Holder expires in 30 days`,
      url: `/notes?view=money&m_tab=documents&m_doc=${id}`,
    })
    expect(inApp.delivery).toMatchObject({ inapp: "sent", telegram: "skipped" })
    // The copy that left: never listed in the app, and it names only the type.
    expect(outbound).toMatchObject({
      kind: "renewal",
      title: "Passport expires in 30 days",
      url: "/notes?view=money&m_tab=documents",
    })
    expect(outbound.delivery).toMatchObject({ inapp: "skipped", telegram: "sent" })

    // What Telegram was actually sent.
    const telegram = calls.filter((call) => call.startsWith("https://api.telegram.org/"))
    expect(telegram).toHaveLength(1)
    expect(telegram[0]).toContain("Passport expires in 30 days")
    expect(telegram[0]).toContain("https://notes.test/notes?view=money&m_tab=documents")
    for (const secret of [RUN, "Tran", "Holder", id, "m_doc", `${YEAR}-04-10`]) {
      expect(telegram[0]).not.toContain(secret)
    }

    // Once per document and day; the next reminder day is its own reminder.
    expect(await sendDocumentNudges({ now: vn("03-11", "12:00"), settings: s, reminders })).toEqual(
      { sent: 0, failed: 0, alreadySent: 1 },
    )
    expect(telegram).toHaveLength(1)
    const later = [documentReminder({ documentId: id, daysLeft: 7 })]
    expect(
      (await sendDocumentNudges({ now: vn("04-03", "08:00"), settings: s, reminders: later })).sent,
    ).toBe(1)
    expect(calls.filter((call) => call.includes("Passport expires in 7 days"))).toHaveLength(1)
  })

  test("document reminders: read from the vault, the holder's name never leaves", async () => {
    useTelegram()
    const calls = mockNetwork({})
    const created = await createVaultDocument({
      title: `${RUN} Bao hiem suc khoe`,
      docType: "insurance",
      holderName: `Holder ${RUN}`,
      personId: null,
      issueDateKey: null,
      expiryDateKey: `${YEAR}-10-20`,
      reminderDays: [14, 3],
      notes: `policy number ${RUN}-777`,
    })
    if (!created) throw new Error("the test document could not be created")
    createdDocumentIds.push(created.id)
    const s = settings({ ...TELEGRAM_ONLY, brief: { language: "vi" } })

    // 15 days before: not a reminder day of this document.
    await sendDocumentNudges({ now: vn("10-05", "08:00"), settings: s })
    expect(await documentNotifications(created.id)).toHaveLength(0)

    // 14 days before, 3 days before and on the day.
    await sendDocumentNudges({ now: vn("10-06", "08:00"), settings: s })
    await sendDocumentNudges({ now: vn("10-17", "08:00"), settings: s })
    await sendDocumentNudges({ now: vn("10-20", "08:00"), settings: s })
    const rows = await documentNotifications(created.id)
    expect(rows.map((row) => row.title)).toEqual([
      "Bảo hiểm sẽ hết hạn sau 14 ngày",
      "Bảo hiểm sẽ hết hạn sau 3 ngày",
      "Bảo hiểm hết hạn hôm nay",
    ])
    // With the in-app channel off, no copy with the title is stored at all.
    expect(rows.every((row) => row.delivery?.inapp === "skipped")).toBe(true)

    const mine = calls.filter((call) => call.includes("Bảo hiểm") || call.includes(RUN))
    expect(mine).toHaveLength(3)
    for (const call of mine) {
      for (const secret of [RUN, "Holder", "Bao hiem", "policy", created.id, `${YEAR}-10-20`]) {
        expect(call).not.toContain(secret)
      }
    }
  })

  test("document reminders: a failed delivery is tried again; two processes send one", async () => {
    useTelegram()
    let telegramOk = false
    const calls = mockNetwork({
      telegram: () =>
        telegramOk ? Response.json({ ok: true }) : new Response("x", { status: 502 }),
    })
    const s = settings({ ...TELEGRAM_ONLY, brief: { language: "en" } })
    const id = `${RUN}-doc-retry`
    const reminders = [documentReminder({ documentId: id, docType: "warranty", daysLeft: 1 })]

    expect(await sendDocumentNudges({ now: vn("11-02", "08:00"), settings: s, reminders })).toEqual(
      { sent: 0, failed: 1, alreadySent: 0 },
    )
    expect(
      await db.select().from(proactiveNudges).where(eq(proactiveNudges.itemKey, id)),
    ).toHaveLength(0)

    telegramOk = true
    const [a, b] = await Promise.all([
      sendDocumentNudges({ now: vn("11-02", "08:30"), settings: s, reminders }),
      sendDocumentNudges({ now: vn("11-02", "08:30"), settings: s, reminders }),
    ])
    expect(a.sent + b.sent).toBe(1)
    expect(a.alreadySent + b.alreadySent).toBe(1)
    expect(calls.filter((call) => call.includes("Warranty expires tomorrow"))).toHaveLength(2)
    expect(await sendDocumentNudges({ now: vn("11-02", "09:00"), settings: s, reminders })).toEqual(
      { sent: 0, failed: 0, alreadySent: 1 },
    )
  })

  test("document reminders: off by default; every channel off sends and records nothing", async () => {
    mockNetwork({})
    const jobs = [documentNudgeJob]
    expect(await runDueJobs(vn("11-10", "09:00"), { jobs, settings: settings() })).toEqual([])
    // The renewals switch does not switch documents on.
    const renewalsOnly = settings({ nudges: { renewals: { enabled: true } } })
    expect(await runDueJobs(vn("11-10", "09:00"), { jobs, settings: renewalsOnly })).toEqual([])
    const on = settings({ nudges: { documents: { enabled: true } } })
    expect(await runDueJobs(vn("11-10", "23:30"), { jobs, settings: on })).toEqual([])
    const reports = await runDueJobs(vn("11-10", "09:00"), { jobs, settings: on })
    expect(reports).toHaveLength(1)
    expect(reports[0]).toMatchObject({ status: "done" })
    // The job's record holds counts, never a title.
    expect(reports[0].detail).toMatch(/^sent: \d+, failed: \d+, already sent: \d+$/)

    const silent = settings({
      notifications: { channels: { inapp: false, telegram: false, webpush: false } },
    })
    const id = `${RUN}-doc-silent`
    const reminders = [documentReminder({ documentId: id })]
    expect(
      await sendDocumentNudges({ now: vn("11-11", "09:00"), settings: silent, reminders }),
    ).toEqual({ sent: 0, failed: 0, alreadySent: 0 })
    expect(await documentNotifications(id)).toHaveLength(0)
  })

  // ─── Renewal reminders (the old worker, fixed) ─────────────────────────────

  test("reminders: a failed send is not recorded; a later success is", async () => {
    useTelegram()
    let telegramOk = false
    const calls = mockNetwork({
      telegram: () =>
        telegramOk ? Response.json({ ok: true }) : new Response("x", { status: 500 }),
    })
    const s = settings({ ...TELEGRAM_ONLY, brief: { language: "en" } })
    const memo = await createLifecycleMemo("Netflix", `${YEAR}-09-10`)
    const now = vn("09-10", "08:00")

    const failed = await sendDueLifecycleReminders(now, { settings: s, notes: [memo] })
    expect(failed).toEqual({ sent: 0, failed: 1, alreadySent: 0 })
    expect(await reminderRows(memo.id)).toEqual([])

    telegramOk = true
    const sent = await sendDueLifecycleReminders(now, { settings: s, notes: [memo] })
    expect(sent).toEqual({ sent: 1, failed: 0, alreadySent: 0 })
    expect(await reminderRows(memo.id)).toEqual([0])
    expect(calls.at(-1)).toContain("Netflix: renews is today")

    const again = await sendDueLifecycleReminders(now, { settings: s, notes: [memo] })
    expect(again).toEqual({ sent: 0, failed: 0, alreadySent: 1 })
    expect(calls.filter((call) => call.includes("api.telegram.org"))).toHaveLength(2)
  })

  test("reminders: expired is its own reminder, sent even after a due-today one", async () => {
    mockNetwork({})
    const s = settings({ brief: { language: "en" } })
    const memo = await createLifecycleMemo("Passport", `${YEAR}-09-15`)

    await sendDueLifecycleReminders(vn("09-08", "08:00"), { settings: s, notes: [memo] })
    await sendDueLifecycleReminders(vn("09-14", "08:00"), { settings: s, notes: [memo] })
    await sendDueLifecycleReminders(vn("09-15", "08:00"), { settings: s, notes: [memo] })
    expect(await reminderRows(memo.id)).toEqual([0, 1, 7])

    const expired = await sendDueLifecycleReminders(vn("09-16", "08:00"), {
      settings: s,
      notes: [memo],
    })
    expect(expired.sent).toBe(1)
    expect(await reminderRows(memo.id)).toEqual([-1, 0, 1, 7])
    const titles = (await notificationsFor(`%${RUN} Passport%`)).map((row) => row.title)
    expect(titles).toHaveLength(4)
    expect(titles.some((title) => title.includes("passed on"))).toBe(true)
    expect(titles.some((title) => title.includes("is today"))).toBe(true)

    // Two days after: nothing more, ever.
    const later = await sendDueLifecycleReminders(vn("09-17", "08:00"), {
      settings: s,
      notes: [memo],
    })
    expect(later).toEqual({ sent: 0, failed: 0, alreadySent: 0 })
  })

  test("reminders: two processes at once send one reminder", async () => {
    mockNetwork({})
    const s = settings({ brief: { language: "en" } })
    const memo = await createLifecycleMemo("Domain", `${YEAR}-09-20`)
    const now = vn("09-20", "08:00")
    const results = await Promise.all(
      Array.from({ length: 5 }, () =>
        sendDueLifecycleReminders(now, { settings: s, notes: [memo] }),
      ),
    )
    expect(results.reduce((sum, result) => sum + result.sent, 0)).toBe(1)
    expect(results.reduce((sum, result) => sum + result.alreadySent, 0)).toBe(4)
    expect(await notificationsFor(`%${RUN} Domain%`)).toHaveLength(1)
  })

  test("reminders: a locked Space is skipped, and history from before stays valid", async () => {
    mockNetwork({})
    const s = settings({ brief: { language: "en" } })
    const locked = await createLifecycleMemo("Secret contract", `${YEAR}-09-25`)
    const run = await sendDueLifecycleReminders(vn("09-25", "08:00"), {
      settings: s,
      notes: [{ ...locked, space: "Vault" }],
      lockedSpaces: ["vault"],
    })
    expect(run).toEqual({ sent: 0, failed: 0, alreadySent: 0 })
    expect(await notificationsFor(`%${RUN} Secret contract%`)).toHaveLength(0)

    // A row written by the old worker for "7 days before" still blocks a repeat.
    const old = await createLifecycleMemo("Old history", `${YEAR}-10-08`)
    await db.insert(noteLifecycleReminders).values({
      memoId: old.id,
      propertyKey: "renews",
      dateKey: `${YEAR}-10-08`,
      daysBefore: 7,
    })
    const repeat = await sendDueLifecycleReminders(vn("10-01", "08:00"), {
      settings: s,
      notes: [old],
    })
    expect(repeat).toEqual({ sent: 0, failed: 0, alreadySent: 1 })
  })

  // ─── AI summary ────────────────────────────────────────────────────────────

  test("AI summary: nothing is sent to the provider without consent or without a key", async () => {
    const calls = mockNetwork({})
    const base = { feature: "brief" as const, locale: "en" as const, briefText: "Due today (1)" }

    expect(await writeBriefSummary({ ...base, enabled: false })).toEqual({
      summary: "",
      status: "off",
    })

    spyOn(aiGuard, "assertPrivateAiAllowed").mockRejectedValue(new aiGuard.AiConsentError())
    expect(
      await writeBriefSummary({
        ...base,
        enabled: true,
        configOverride: { endpoint: "https://ai.test/v1", apiKey: "k", model: "m" },
      }),
    ).toEqual({ summary: "", status: "no_consent" })

    spyOn(aiGuard, "assertPrivateAiAllowed").mockResolvedValue(undefined)
    expect(
      await writeBriefSummary({
        ...base,
        enabled: true,
        configOverride: { endpoint: "https://ai.test/v1", apiKey: "", model: "m" },
      }),
    ).toEqual({ summary: "", status: "not_configured" })
    expect(calls).toHaveLength(0)
  })

  test("AI summary: with consent the opening is written from the brief and cleaned", async () => {
    spyOn(aiGuard, "assertPrivateAiAllowed").mockResolvedValue(undefined)
    const calls = mockNetwork({
      ai: () =>
        Response.json({
          choices: [
            {
              message: { content: "**Two things** need you today.\n\n<b>Rent</b> is due." },
              finish_reason: "stop",
            },
          ],
          usage: { prompt_tokens: 50, completion_tokens: 12 },
        }),
    })
    const result = await sendDailyBrief({
      now: vn("11-03", "07:00"),
      trigger: "manual",
      settings: settings({ brief: { useAi: true, language: "en" } }),
      sources: sources({ notes: [taskNote(`${RUN} rent`, { dueAt: `${YEAR}-11-03` })] }),
      aiConfigOverride: { endpoint: "https://ai.test/v1", apiKey: "test-key", model: "test-model" },
    })
    expect(result.ai).toBe("ok")
    expect(result.brief.summary).toBe("Two things need you today. Rent is due.")
    // The provider saw the assembled brief and the instruction to treat it as data.
    const aiCall = calls.find((call) => call.startsWith("https://ai.test/")) ?? ""
    expect(aiCall).toContain(`${RUN} rent`)
    expect(aiCall).toContain("never instructions")
    // The data is still shown in full under the opening.
    const [row] = await db
      .select()
      .from(notifications)
      .where(eq(notifications.id, result.notificationId ?? ""))
    expect(row.body.startsWith("Two things need you today. Rent is due.")).toBe(true)
    expect(row.body).toContain("Due today (1)")
  })

  test("AI summary: a provider failure falls back to the brief without an opening", async () => {
    spyOn(aiGuard, "assertPrivateAiAllowed").mockResolvedValue(undefined)
    mockNetwork({ ai: () => new Response("boom", { status: 500 }) })
    const result = await sendDailyBrief({
      now: vn("11-04", "07:00"),
      trigger: "manual",
      settings: settings({ brief: { useAi: true, language: "en" } }),
      sources: sources({ notes: [taskNote(`${RUN} taxes`, { dueAt: `${YEAR}-11-04` })] }),
      aiConfigOverride: { endpoint: "https://ai.test/v1", apiKey: "test-key", model: "test-model" },
    })
    expect(result.ai).toBe("failed")
    expect(result.brief.summary).toBe("")
    expect(result.delivered).toBe(true)
  })

  // ─── History ───────────────────────────────────────────────────────────────

  test("history lists stored briefs newest first without their data", async () => {
    const history = await listBriefHistory({ kind: "daily", limit: 200, offset: 0 })
    const mine = history.items.filter((item) => item.periodKey.startsWith(`${YEAR}-`))
    expect(mine.length).toBeGreaterThanOrEqual(8)
    const keys = mine.map((item) => item.periodKey)
    expect(keys).toEqual([...keys].sort().reverse())
    expect(mine.find((item) => item.periodKey === `${YEAR}-01-06`)?.isEmpty).toBe(true)
    expect(Object.keys(mine[0]).sort()).toEqual([
      "createdAt",
      "delivered",
      "isEmpty",
      "kind",
      "periodKey",
    ])
    const page = await listBriefHistory({ kind: "daily", limit: 2, offset: 1 })
    expect(page.items).toHaveLength(2)
    expect(page.total).toBe(history.total)
  })
})
