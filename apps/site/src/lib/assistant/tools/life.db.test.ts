/**
 * The assistant's habit, money and vault tools against the real local
 * database, driven through the agent loop by a scripted provider (nothing is
 * sent anywhere). Check-ins are only allowed around the real "today", so this
 * file uses the real clock. Every row it creates is removed in `afterAll`.
 * The owner's stored settings are never touched: the settings read is stubbed.
 */

import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  type Mock,
  spyOn,
  test,
} from "bun:test"
import { randomBytes } from "node:crypto"
import { db } from "@anh-pw/db"
import { assistantActions, assistantConversations } from "@anh-pw/db/schema"
import { inArray } from "drizzle-orm"
import type { AiMessagesResult, CallAiMessagesOptions } from "../../ai/client"
import {
  createHabit,
  deleteHabit,
  getHabitCheckinCount,
  setHabitArchived,
  setHabitCheckin,
} from "../../habits/model"
import {
  createMemo,
  createSpace,
  deleteMemoWithOutcome,
  getRegisteredSpaces,
  saveRegisteredSpaces,
} from "../../models/memos"
import { extractMoneyItems, totalsByCurrency } from "../../money/spend"
import { todayKeyInNotesZone } from "../../notes/pulse"
import * as notesSettings from "../../notes/settings"
import { applyNotesSettingsPatch, DEFAULT_NOTES_SETTINGS } from "../../notes/settings/schema"
import { shiftDateKey } from "../../notes/zonedTime"
import { addVaultFile, createVaultDocument, deleteVaultDocument } from "../../vault/model"
import { getAction, undoAction } from "../actionLog"
import { type ModelCaller, runTurn } from "../agent"
import { confirmProposal } from "../proposals"
import {
  appendMessages,
  createConversation,
  createProposal,
  listMessages,
  listProposals,
} from "../store"
import { UNDO_HANDLERS } from "../undoRegistry"
import { HABIT_CHECKIN_UNDO_OP, setHabitCheckinLogged } from "./habitCheckin"
import { ASSISTANT_TOOLS } from "./index"

const RUN = `lifetool${Date.now()}`
const LOCKED_SPACE = `${RUN}-locked`
const SECRET = `quartzlemur${Date.now()}`
const NOW = new Date()
const TODAY = todayKeyInNotesZone(NOW)
const day = (offset: number) => shiftDateKey(TODAY, offset)

const habitIds: string[] = []
const memoIds: string[] = []
const documentIds: string[] = []
const conversationIds: string[] = []
let habitsEnabled = true
let settingsSpy: Mock<typeof notesSettings.getNotesSettingsOrDefaults> | null = null
let runHabit = ""
let waterHabit = ""
let conversationId = ""

function scripted(steps: Array<Partial<AiMessagesResult>>) {
  const requests: CallAiMessagesOptions[] = []
  const callModel: ModelCaller = async (options) => {
    requests.push({ ...options, messages: structuredClone(options.messages) })
    const step = steps[Math.min(requests.length - 1, steps.length - 1)]
    return {
      content: step.content ?? "",
      toolCalls: step.toolCalls ?? [],
      finishReason: "stop",
      usage: null,
    }
  }
  return { callModel, requests }
}

function call(name: string, args: Record<string, unknown> = {}) {
  return {
    id: `call_${name}_${Math.random().toString(36).slice(2, 10)}`,
    name,
    arguments: JSON.stringify(args),
  }
}

/**
 * One turn of the real agent loop with the real tools: the scripted provider
 * asks for one tool, then answers. Returns what the tool told the provider.
 */
async function ask(
  tool: string,
  args: Record<string, unknown> = {},
  options: { confirmWrites?: boolean } = {},
) {
  const conversation = await createConversation()
  conversationIds.push(conversation.id)
  const toolCall = call(tool, args)
  const { callModel, requests } = scripted([{ toolCalls: [toolCall] }, { content: "Here you go." }])
  const outcome = await runTurn({
    conversationId: conversation.id,
    userText: "please",
    history: [],
    memories: [],
    confirmWrites: options.confirmWrites ?? true,
    locale: "en",
    now: NOW,
    callModel,
    tools: ASSISTANT_TOOLS,
    store: { appendMessages, createProposal },
  })
  expect(outcome).toMatchObject({ status: "done", rounds: 2 })
  const rows = await listMessages(conversation.id)
  const row = rows.find((entry) => entry.role === "tool")
  if (!row) throw new Error("the tool did not run")
  // What the provider was shown in the second request is exactly what was stored.
  const shown = requests[1].messages.find((message) => message.role === "tool")
  expect(shown?.content).toBe(row.content)
  return {
    conversationId: conversation.id,
    content: row.content,
    data: JSON.parse(row.content) as Record<string, unknown>,
    meta: row.meta,
    offered: (requests[0].tools ?? []).map((entry) => entry.name),
  }
}

async function moneyNote(
  title: string,
  custom: Record<string, string | number>,
  roles: Record<string, "money" | "lifecycle" | "status">,
  extra: Partial<Parameters<typeof createMemo>[0]> = {},
) {
  const memo = await createMemo({
    content: `${title} ${RUN}`,
    visibility: "private",
    metadata: { custom, customRoles: roles, tags: ["subscription"] },
    ...extra,
  })
  memoIds.push(memo.id)
  return memo
}

beforeAll(async () => {
  conversationId = (await createConversation()).id
  conversationIds.push(conversationId)
  await createSpace(LOCKED_SPACE, true)

  const habitInput = {
    icon: "" as const,
    color: null,
    cadence: "daily" as const,
    weekdays: [],
    weeklyTarget: 3,
    goalId: null,
  }
  const run = await createHabit({ ...habitInput, name: `${RUN} run`, dailyTarget: 1 }, day(-5))
  const water = await createHabit({ ...habitInput, name: `${RUN} water`, dailyTarget: 3 }, day(-5))
  if (!run.ok || !water.ok) throw new Error("the test habits could not be created")
  runHabit = run.habit.id
  waterHabit = water.habit.id
  habitIds.push(runHabit, waterHabit)
  await setHabitCheckin(runHabit, day(-2), 1, TODAY)
  await setHabitCheckin(runHabit, day(-1), 1, TODAY)
  await setHabitCheckin(waterHabit, TODAY, 1, TODAY)
})

beforeEach(() => {
  habitsEnabled = true
  settingsSpy = spyOn(notesSettings, "getNotesSettingsOrDefaults").mockImplementation(async () =>
    applyNotesSettingsPatch(DEFAULT_NOTES_SETTINGS, {
      habits: { enabled: habitsEnabled },
      money: { defaultCurrency: "VND" },
    }),
  )
})

afterEach(() => {
  settingsSpy?.mockRestore()
  settingsSpy = null
})

afterAll(async () => {
  for (const id of habitIds) await deleteHabit(id)
  for (const id of memoIds) await deleteMemoWithOutcome(id, { permanent: true })
  for (const id of documentIds) await deleteVaultDocument(id)
  if (conversationIds.length > 0) {
    await db
      .delete(assistantActions)
      .where(inArray(assistantActions.conversationId, conversationIds))
    await db
      .delete(assistantConversations)
      .where(inArray(assistantConversations.id, conversationIds))
  }
  const spaces = await getRegisteredSpaces()
  await saveRegisteredSpaces(spaces.filter((space) => !space.name.startsWith(RUN)))
})

// ─── list_habits ─────────────────────────────────────────────────────────────

describe("list_habits (db, through the agent loop)", () => {
  test("today's state, the week and the streak of each habit", async () => {
    const result = await ask("list_habits")
    expect(result.offered).toEqual(
      expect.arrayContaining(["list_habits", "money_overview", "list_documents", "habit_checkin"]),
    )
    expect(result.meta.failed).toBeUndefined()
    expect(result.data.today).toBe(TODAY)
    const habits = result.data.habits as Array<Record<string, unknown>>
    const run = habits.find((habit) => habit.id === runHabit)
    expect(run).toMatchObject({
      name: `${RUN} run`,
      schedule: "every day",
      today: { done: false, count: 0, target: 1, asked_for_today: true },
      streak: { current: 2, best: 2, counted_in: "days" },
      recent_checkins: { [day(-2)]: 1, [day(-1)]: 1 },
    })
    const water = habits.find((habit) => habit.id === waterHabit)
    expect(water).toMatchObject({
      today: { done: false, count: 1, target: 3 },
      recent_checkins: { [TODAY]: 1 },
    })
  })

  test("an archived habit is listed only when asked for", async () => {
    const made = await createHabit(
      {
        name: `${RUN} archived`,
        icon: "",
        color: null,
        cadence: "weekly",
        weekdays: [],
        weeklyTarget: 2,
        dailyTarget: 1,
        goalId: null,
      },
      day(-3),
    )
    if (!made.ok) throw new Error("the test habit could not be created")
    habitIds.push(made.habit.id)
    await setHabitArchived(made.habit.id, true, TODAY)

    const plain = await ask("list_habits")
    expect(plain.content).not.toContain(`${RUN} archived`)
    const all = await ask("list_habits", { include_archived: true })
    const archived = (all.data.habits as Array<Record<string, unknown>>).find(
      (habit) => habit.id === made.habit.id,
    )
    expect(archived).toMatchObject({ archived: true, schedule: "2 days a week, any days" })
  })

  test("Habits switched off: the tool refuses and shows nothing", async () => {
    habitsEnabled = false
    const result = await ask("list_habits")
    expect(result.meta.failed).toBe(true)
    expect(result.data).toMatchObject({ ok: false })
    expect(String(result.data.error)).toContain("switched off")
    expect(result.content).not.toContain(RUN)
  })
})

// ─── money_overview ──────────────────────────────────────────────────────────

describe("money_overview (db, through the agent loop)", () => {
  test("totals per currency are never added together; locked Spaces do not count", async () => {
    const streaming = await moneyNote(
      "Streaming",
      { price: 260000, cycle: "monthly", renews: day(9) },
      { price: "money", renews: "lifecycle" },
    )
    await moneyNote(
      "Cloud drive",
      { price: 1200000, cycle: "yearly", renews: day(40) },
      { price: "money", renews: "lifecycle" },
    )
    await moneyNote(
      "Editor licence",
      { cost: 99.5, currency: "usd", cycle: "yearly", renews: day(3), autoRenew: "yes" },
      { cost: "money", renews: "lifecycle" },
    )
    await moneyNote(
      "Paused gym",
      { price: 500000, cycle: "monthly", status: "paused", renews: day(5) },
      { price: "money", renews: "lifecycle", status: "status" },
    )
    await moneyNote(
      `Hidden plan ${SECRET}`,
      { price: 9999999, cycle: "monthly", renews: day(2) },
      { price: "money", renews: "lifecycle" },
      { space: LOCKED_SPACE },
    )

    const result = await ask("money_overview", { within_days: 30, limit: 20 })
    expect(result.meta.failed).toBeUndefined()
    expect(result.content).not.toContain(SECRET)
    expect(result.content).not.toContain("9999999")

    // Other data in the shared database may add to a currency; this run's share is checked
    // through the renewals, and the shape of the totals through the currencies present.
    const totals = result.data.recurring_totals as Array<Record<string, unknown>>
    const currencies = totals.map((total) => total.currency)
    expect(currencies).toEqual(expect.arrayContaining(["USD", "VND"]))
    expect(new Set(currencies).size).toBe(currencies.length)
    expect(Object.keys(result.data)).not.toContain("total")
    expect(Object.keys(result.data)).not.toContain("grand_total")
    for (const total of totals) {
      expect(Object.keys(total).sort()).toEqual(["currency", "items", "per_month", "per_year"])
    }
    const usd = totals.find((total) => total.currency === "USD")
    expect(Number(usd?.per_year)).toBeGreaterThanOrEqual(99.5)
    expect(String(result.data.totals_rule)).toContain("never add")

    const renewals = (result.data.upcoming_renewals as Array<Record<string, unknown>>).filter(
      (row) => String(row.title).includes(RUN),
    )
    expect(renewals.map((row) => [String(row.title).replace(` ${RUN}`, ""), row.date])).toEqual([
      ["Editor licence", day(3)],
      ["Streaming", day(9)],
    ])
    expect(renewals[0]).toMatchObject({
      amount: 99.5,
      currency: "USD",
      billed: "yearly",
      days_from_today: 3,
      renews_by_itself: true,
    })
    expect(renewals[1]).toMatchObject({ id: streaming.id, amount: 260000, currency: "VND" })
    // The notes behind the renewals can be cited.
    expect(result.meta.sources).toEqual(
      expect.arrayContaining([expect.objectContaining({ type: "note", id: streaming.id })]),
    )
  })

  test("the helper behind the totals keeps each currency on its own line", () => {
    // The shared database may hold other costs, so the exact sums are checked here.
    const totals = totalsByCurrency(
      extractMoneyItems(
        [
          {
            id: "a",
            content: "A",
            metadata: {
              custom: { price: 260000, cycle: "monthly" },
              customRoles: { price: "money" },
            },
          },
          {
            id: "b",
            content: "B",
            metadata: {
              custom: { price: 99.5, currency: "USD", cycle: "yearly" },
              customRoles: { price: "money" },
            },
          },
        ],
        { defaultCurrency: "VND" },
      ),
    )
    expect(totals).toEqual([
      { currency: "USD", monthly: 99.5 / 12, yearly: 99.5, count: 1 },
      { currency: "VND", monthly: 260000, yearly: 3120000, count: 1 },
    ])
  })
})

// ─── list_documents ──────────────────────────────────────────────────────────

describe("list_documents (db, through the agent loop)", () => {
  test("metadata and expiry state only: never notes, file names or storage", async () => {
    const base = { personId: null, issueDateKey: null, reminderDays: [30, 7] }
    const passport = await createVaultDocument({
      ...base,
      title: `${RUN} Ho chieu`,
      docType: "passport",
      holderName: `Holder ${RUN}`,
      issueDateKey: day(-3000),
      expiryDateKey: day(20),
      notes: `number ${SECRET}`,
    })
    const warranty = await createVaultDocument({
      ...base,
      title: `${RUN} Bao hanh may giat`,
      docType: "warranty",
      holderName: "",
      expiryDateKey: day(-4),
      notes: "",
    })
    const contract = await createVaultDocument({
      ...base,
      title: `${RUN} Hop dong thue nha`,
      docType: "contract",
      holderName: "",
      expiryDateKey: day(400),
      notes: "",
    })
    if (!passport || !warranty || !contract) throw new Error("test documents were not created")
    documentIds.push(passport.id, warranty.id, contract.id)
    const file = await addVaultFile(passport.id, {
      bytes: Buffer.concat([Buffer.from(`%PDF-1.7\n${SECRET}\n`), randomBytes(512)]),
      name: `scan-${SECRET}.pdf`,
    })
    expect(file.ok).toBe(true)

    const result = await ask("list_documents", { query: RUN })
    expect(result.meta.failed).toBeUndefined()
    const documents = result.data.documents as Array<Record<string, unknown>>
    expect(documents.map((document) => [document.title, document.state])).toEqual([
      [`${RUN} Bao hanh may giat`, "expired"],
      [`${RUN} Ho chieu`, "expiring"],
      [`${RUN} Hop dong thue nha`, "valid"],
    ])
    expect(documents[1]).toEqual({
      title: `${RUN} Ho chieu`,
      type: "passport",
      holder: `Holder ${RUN}`,
      issued: day(-3000),
      expires: day(20),
      days_left: 20,
      state: "expiring",
      reminders_days_before: [30, 7],
      files_attached: 1,
    })
    expect(documents[0]).toMatchObject({ days_left: -4, files_attached: 0 })

    // Nothing from the notes, the file or where it is kept reaches the provider.
    expect(result.content).not.toContain(SECRET)
    expect(result.content).not.toContain(".pdf")
    expect(result.content).not.toContain(passport.id)
    for (const word of ["storage", "storageKey", "notes", "mime", "sizeBytes", "path"]) {
      expect(result.content).not.toContain(word)
    }

    const expiredOnly = await ask("list_documents", { query: RUN, state: "expired" })
    expect(
      (expiredOnly.data.documents as Array<Record<string, unknown>>).map((entry) => entry.type),
    ).toEqual(["warranty"])
    const byType = await ask("list_documents", { query: RUN, type: "contract" })
    expect(byType.data.matching).toBe(1)
  })
})

// ─── habit_checkin ───────────────────────────────────────────────────────────

describe("habit_checkin (db, through the agent loop)", () => {
  test("with confirmation on: proposed, nothing changes until confirmed; undo restores", async () => {
    const result = await ask("habit_checkin", { habit_id: runHabit, done: true })
    expect(result.data).toMatchObject({ status: "awaiting_confirmation" })
    expect(await getHabitCheckinCount(runHabit, TODAY)).toBe(0)

    const [proposal] = await listProposals(result.conversationId)
    expect(proposal).toMatchObject({
      tool: "habit_checkin",
      status: "pending",
      args: { habit_id: runHabit, date: TODAY, count: 1 },
    })
    expect(proposal.preview).toMatchObject({
      summary: `Checked in habit “${RUN} run” for ${TODAY}`,
      reason: "setting",
      fields: [
        { key: "habit", value: `${RUN} run` },
        { key: "date", value: TODAY },
        { key: "checkin", value: "done", from: "not done" },
      ],
    })

    const confirmed = await confirmProposal(proposal.id)
    expect(confirmed.ok).toBe(true)
    expect(await getHabitCheckinCount(runHabit, TODAY)).toBe(1)
    const actionId = confirmed.ok ? (confirmed.action?.id ?? "") : ""
    const action = await getAction(actionId)
    expect(action).toMatchObject({
      source: "assistant",
      tool: "habit_checkin",
      entityType: "habit",
      entityId: runHabit,
      before: { dateKey: TODAY, count: 0 },
      after: { dateKey: TODAY, count: 1 },
      undo: { op: HABIT_CHECKIN_UNDO_OP, habitId: runHabit, dateKey: TODAY, count: 0 },
    })
    // Confirming twice cannot check in twice.
    expect((await confirmProposal(proposal.id)).ok).toBe(false)
    expect(await getHabitCheckinCount(runHabit, TODAY)).toBe(1)

    expect(await undoAction(actionId)).toEqual({ ok: true })
    expect(await getHabitCheckinCount(runHabit, TODAY)).toBe(0)
    expect((await getAction(actionId))?.status).toBe("undone")
    // Undoing again changes nothing.
    expect(await undoAction(actionId)).toEqual({ ok: true })
    expect(await getHabitCheckinCount(runHabit, TODAY)).toBe(0)
  })

  test("with confirmation off: runs at once; undo puts the previous count back", async () => {
    // Water is at 1 of 3 today: a check-in adds one.
    const result = await ask(
      "habit_checkin",
      { habit_id: waterHabit, done: true },
      { confirmWrites: false },
    )
    expect(result.data).toMatchObject({
      ok: true,
      done: true,
      count: 2,
      target: 3,
      day_complete: false,
    })
    expect(await getHabitCheckinCount(waterHabit, TODAY)).toBe(2)
    const actionId = String(result.meta.actionId ?? "")
    expect((await getAction(actionId))?.summary).toBe(
      `Checked in habit “${RUN} water” for ${TODAY} (2 of 3)`,
    )

    // The day's total can be given, also for a past day.
    const past = await ask(
      "habit_checkin",
      { habit_id: waterHabit, done: true, date: day(-3), count: 3 },
      { confirmWrites: false },
    )
    expect(past.data).toMatchObject({ ok: true, count: 3, day_complete: true })
    expect(await getHabitCheckinCount(waterHabit, day(-3))).toBe(3)
    expect(await undoAction(String(past.meta.actionId))).toEqual({ ok: true })
    expect(await getHabitCheckinCount(waterHabit, day(-3))).toBe(0)

    // The previous count (1) comes back, not zero.
    expect(await undoAction(actionId)).toEqual({ ok: true })
    expect(await getHabitCheckinCount(waterHabit, TODAY)).toBe(1)
  })

  test("removing a check-in is undone by restoring its count", async () => {
    await setHabitCheckin(waterHabit, day(-1), 3, TODAY)
    const removed = await ask(
      "habit_checkin",
      { habit_id: waterHabit, done: false, date: day(-1) },
      { confirmWrites: false },
    )
    expect(removed.data).toMatchObject({ ok: true, count: 0, day_complete: false })
    expect(await getHabitCheckinCount(waterHabit, day(-1))).toBe(0)
    expect((await getAction(String(removed.meta.actionId)))?.summary).toBe(
      `Removed the check-in of habit “${RUN} water” on ${day(-1)}`,
    )
    expect(await undoAction(String(removed.meta.actionId))).toEqual({ ok: true })
    expect(await getHabitCheckinCount(waterHabit, day(-1))).toBe(3)
    await setHabitCheckin(waterHabit, day(-1), 0, TODAY)
  })

  test("undo refuses when the day was changed again, or the habit was archived", async () => {
    const ctx = { source: "assistant", conversationId, summary: "" }
    const first = await setHabitCheckinLogged(ctx, {
      habitId: waterHabit,
      dateKey: day(-2),
      count: 1,
    })
    if (!first.ok) throw new Error(first.error)
    expect(first.previousCount).toBe(0)
    // The owner taps twice more in the Habits view.
    await setHabitCheckin(waterHabit, day(-2), 3, TODAY)
    const refused = await undoAction(first.actionId)
    expect(refused.ok).toBe(false)
    expect(!refused.ok && refused.error).toContain("changed again")
    expect(await getHabitCheckinCount(waterHabit, day(-2))).toBe(3)
    expect((await getAction(first.actionId))?.status).toBe("undo_failed")

    // Back at the count the action set, the undo goes through.
    await setHabitCheckin(waterHabit, day(-2), 1, TODAY)
    expect(await undoAction(first.actionId)).toEqual({ ok: true })
    expect(await getHabitCheckinCount(waterHabit, day(-2))).toBe(0)

    const second = await setHabitCheckinLogged(ctx, {
      habitId: waterHabit,
      dateKey: day(-2),
      count: 2,
    })
    if (!second.ok) throw new Error(second.error)
    await setHabitArchived(waterHabit, true, TODAY)
    const frozen = await undoAction(second.actionId)
    expect(!frozen.ok && frozen.error).toContain("archived")
    expect(await getHabitCheckinCount(waterHabit, day(-2))).toBe(2)
    await setHabitArchived(waterHabit, false, TODAY)
    expect(await undoAction(second.actionId)).toEqual({ ok: true })
    expect(await getHabitCheckinCount(waterHabit, day(-2))).toBe(0)

    // A record without a usable earlier count is refused, not guessed.
    const handler = UNDO_HANDLERS[HABIT_CHECKIN_UNDO_OP]
    const action = await getAction(second.actionId)
    if (!action) throw new Error("the action is missing")
    expect(
      await handler({ op: HABIT_CHECKIN_UNDO_OP, habitId: waterHabit, dateKey: "nope" }, action),
    ).toMatchObject({ ok: false })
  })

  test("refuses what it should: dates, unknown or archived habits, no-ops, Habits off", async () => {
    const refuse = async (args: Record<string, unknown>) => {
      const result = await ask("habit_checkin", args, { confirmWrites: false })
      expect(result.meta.failed).toBe(true)
      expect(result.meta.actionId).toBeUndefined()
      return String(result.data.error)
    }
    expect(await refuse({ habit_id: runHabit, done: true, date: day(1) })).toContain("future")
    expect(await refuse({ habit_id: runHabit, done: true, date: day(-8) })).toContain("7 days")
    expect(await refuse({ habit_id: runHabit, done: true, date: "2026-02-30" })).toContain(
      "YYYY-MM-DD",
    )
    expect(await refuse({ habit_id: runHabit, done: true, date: day(-1) })).toContain(
      "already checked in",
    )
    expect(await refuse({ habit_id: runHabit, done: false })).toContain("no check-in")
    expect(await refuse({ habit_id: "not-an-id", done: true })).toContain("id of a habit")
    expect(
      await refuse({ habit_id: "00000000-0000-4000-8000-000000000000", done: true }),
    ).toContain("does not exist")
    expect(await refuse({ habit_id: runHabit })).toContain("true or false")
    expect(await getHabitCheckinCount(runHabit, day(1))).toBe(0)
    expect(await getHabitCheckinCount(runHabit, day(-8))).toBe(0)

    // The logged operation checks the window itself, whatever the caller did.
    const direct = await setHabitCheckinLogged(
      { source: "assistant", conversationId },
      { habitId: runHabit, dateKey: day(-8), count: 1 },
    )
    expect(direct).toMatchObject({ ok: false, code: "invalid" })

    // Switched off after a proposal was made: confirming it changes nothing.
    const pending = await ask("habit_checkin", { habit_id: runHabit, done: true })
    const [proposal] = await listProposals(pending.conversationId)
    habitsEnabled = false
    const confirmed = await confirmProposal(proposal.id)
    expect(confirmed).toMatchObject({ ok: false, code: "failed" })
    expect(await getHabitCheckinCount(runHabit, TODAY)).toBe(0)
    expect(await refuse({ habit_id: runHabit, done: true })).toContain("switched off")
  })
})
