import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test"
import { db } from "@anh-pw/db"
import {
  assistantActions,
  automationRules,
  automationRuns,
  memos,
  notifications,
  scheduleItems,
} from "@anh-pw/db/schema"
import { and, eq, inArray, like } from "drizzle-orm"
import { undoAction } from "../assistant/actionLog"
import {
  createMemo,
  createSpace,
  deleteMemoWithOutcome,
  deleteSpace,
  getMemoById,
  updateMemo,
} from "../models/memos"
import { getScheduleItemById } from "../models/relationships"
import {
  getNotesSettings,
  invalidateNotesSettingsCache,
  updateNotesSettings,
} from "../notes/settings"
import { DEFAULT_NOTES_SETTINGS, type NotesSettings } from "../notes/settings/schema"
import { dryRunRule } from "./dryRun"
import { AUTOMATION_SOURCE, handleNoteEvent, runDailyRules, runRuleOnNote } from "./engine"
import { createRunCaps, RULE_FAILURE_LIMIT } from "./guards"
import { emitNoteEvent, whenAutomationsIdle } from "./hook"
import type {
  AutomationAction,
  AutomationCondition,
  AutomationRuleDto,
  AutomationTrigger,
} from "./model"
import {
  createRule,
  deleteRule,
  getRule,
  invalidateRuleCache,
  listRuns,
  setRuleEnabled,
} from "./rules"

const RUN = `e2eauto${Date.now()}`
const TAG = RUN.toLowerCase()
const ON: NotesSettings = { ...DEFAULT_NOTES_SETTINGS, automations: { enabled: true } }
const NOW = new Date("2026-12-25T03:00:00Z")

const memoIds: string[] = []
const ruleIds: string[] = []
const spaces: string[] = []
let savedAutomationsEnabled = false

async function note(content: string, extra: Parameters<typeof createMemo>[0] | object = {}) {
  const memo = await createMemo({ content: `${content} #${TAG}`, ...(extra as object) })
  memoIds.push(memo.id)
  await whenAutomationsIdle()
  return memo
}

async function rule(
  name: string,
  trigger: AutomationTrigger,
  conditions: AutomationCondition[],
  actions: AutomationAction[],
): Promise<AutomationRuleDto> {
  const created = await createRule({
    name: `${RUN} ${name}`,
    enabled: true,
    trigger,
    conditions: [{ type: "has_tag", tag: TAG }, ...conditions],
    actions,
  })
  ruleIds.push(created.id)
  return created
}

const engine = () => ({ now: NOW, settings: ON, caps: createRunCaps() })

async function fresh(id: string) {
  const memo = await getMemoById(id)
  if (!memo) throw new Error("note is gone")
  return memo
}

async function actionsFor(entityId: string) {
  return db
    .select()
    .from(assistantActions)
    .where(
      and(eq(assistantActions.entityId, entityId), eq(assistantActions.source, AUTOMATION_SOURCE)),
    )
}

/** Events whose title starts with `title` (the rest follows the note's own title). */
async function eventsTitled(title: string) {
  return db
    .select()
    .from(scheduleItems)
    .where(like(scheduleItems.title, `${title}%`))
}

describe("automation engine (db)", () => {
  beforeAll(async () => {
    savedAutomationsEnabled = (await getNotesSettings()).automations.enabled
  })

  // Every test starts with no other rule switched on, so `handleNoteEvent` runs only its own.
  afterEach(async () => {
    await whenAutomationsIdle()
    if (ruleIds.length > 0) {
      await db
        .update(automationRules)
        .set({ enabled: false })
        .where(inArray(automationRules.id, ruleIds))
      invalidateRuleCache()
    }
  })

  afterAll(async () => {
    await whenAutomationsIdle()
    await updateNotesSettings({ automations: { enabled: savedAutomationsEnabled } })
    invalidateNotesSettingsCache()
    for (const id of ruleIds) await deleteRule(id)
    const events = await db
      .select({ id: scheduleItems.id })
      .from(scheduleItems)
      .where(like(scheduleItems.title, `%${RUN}%`))
    const entityIds = [...memoIds, ...events.map((event) => event.id)]
    if (entityIds.length > 0) {
      await db.delete(assistantActions).where(inArray(assistantActions.entityId, entityIds))
    }
    if (events.length > 0) {
      await db.delete(scheduleItems).where(
        inArray(
          scheduleItems.id,
          events.map((event) => event.id),
        ),
      )
    }
    // Actions for events that an undo already removed are found by the rule's name.
    await db.delete(assistantActions).where(like(assistantActions.summary, `%${RUN}%`))
    for (const id of memoIds) await deleteMemoWithOutcome(id, { permanent: true }).catch(() => {})
    for (const space of spaces) await deleteSpace(space, true).catch(() => {})
    await db.delete(notifications).where(like(notifications.title, `%${RUN}%`))
    await db.delete(notifications).where(like(notifications.body, `%${RUN}%`))
  })

  test("nothing runs while automations are switched off", async () => {
    const memo = await note("Off")
    const r = await rule("off", "note.updated", [], [{ type: "add_tags", tags: ["x"] }])
    const off = { ...engine(), settings: DEFAULT_NOTES_SETTINGS }
    expect(await runRuleOnNote(r, memo, "note.updated", off)).toEqual({
      status: "skipped",
      reason: "off",
    })
    expect(await handleNoteEvent("note.updated", memo.id, off)).toEqual([])
    expect(await runRuleOnNote({ ...r, enabled: false }, memo, "note.updated", engine())).toEqual({
      status: "skipped",
      reason: "rule_off",
    })
  })

  test("property, tags and Space change in one logged action, and Undo puts the note back", async () => {
    const space = `${RUN} Reading`
    spaces.push(space)
    const memo = await note("Bài đọc https://example.com/a")
    const r = await rule(
      "file",
      "note.updated",
      [{ type: "has_link" }],
      [
        { type: "set_property", key: "status", value: "to read" },
        { type: "add_tags", tags: [`${TAG}read`] },
        { type: "move_to_space", space },
      ],
    )
    const outcome = await runRuleOnNote(r, memo, "note.updated", engine())
    expect(outcome.status).toBe("applied")
    if (outcome.status !== "applied") return

    const after = await fresh(memo.id)
    expect(after.space).toBe(space)
    expect(after.metadata?.tags).toContain(`${TAG}read`)
    expect(after.metadata?.custom).toMatchObject({ status: "to read" })

    const logged = await actionsFor(memo.id)
    expect(logged).toHaveLength(1)
    expect(outcome.actionIds).toEqual([logged[0]?.id as string])
    expect(logged[0]).toMatchObject({
      source: "automation",
      tool: "update_note",
      status: "applied",
    })
    expect(logged[0]?.summary).toContain(`${RUN} file`)
    // The log line names the rule and what it did, not the note's text.
    expect(logged[0]?.summary).not.toContain("example.com")

    const runs = await listRuns({ ruleId: r.id, limit: 10 })
    expect(runs.items).toHaveLength(1)
    expect(runs.items[0]).toMatchObject({
      status: "applied",
      memoId: memo.id,
      actionIds: outcome.actionIds,
      trigger: "note.updated",
    })
    expect(runs.items[0]?.noteTitle).toContain("Bài đọc")

    expect(await undoAction(outcome.actionIds[0] as string)).toEqual({ ok: true })
    const undone = await fresh(memo.id)
    expect(undone.space).toBeNull()
    expect(undone.metadata?.tags ?? []).not.toContain(`${TAG}read`)
    expect((undone.metadata?.custom ?? {}) as Record<string, unknown>).not.toHaveProperty("status")
  })

  test("a rule handles one version of a note once", async () => {
    const memo = await note("Ledger")
    const r = await rule(
      "ledger",
      "note.updated",
      [],
      [{ type: "notify", message: `${RUN} ping {title}` }],
    )
    const first = await runRuleOnNote(r, memo, "note.updated", engine())
    expect(first.status).toBe("applied")
    expect(await runRuleOnNote(r, memo, "note.updated", engine())).toEqual({
      status: "skipped",
      reason: "already_handled",
    })
    // Many events at once for the same version: still one run.
    const burst = await Promise.all(
      Array.from({ length: 6 }, () => runRuleOnNote(r, memo, "note.updated", engine())),
    )
    expect(burst.every((outcome) => outcome.status === "skipped")).toBe(true)
    expect((await listRuns({ ruleId: r.id, limit: 10 })).total).toBe(1)

    const sent = await db
      .select()
      .from(notifications)
      .where(like(notifications.title, `${RUN} ping%`))
    expect(sent).toHaveLength(1)
    expect(sent[0]).toMatchObject({ kind: "automation" })
    expect(sent[0]?.title).toContain("Ledger")
  })

  test("its own change is not a new version: the same rule does not run on it again", async () => {
    const memo = await note("Own write")
    const r = await rule(
      "own",
      "note.updated",
      [],
      [
        { type: "add_tags", tags: [`${TAG}own`] },
        { type: "notify", message: `${RUN} own {title}` },
      ],
    )
    expect((await runRuleOnNote(r, memo, "note.updated", engine())).status).toBe("applied")
    const changed = await fresh(memo.id)
    expect(changed.updatedAt.getTime()).not.toBe(memo.updatedAt.getTime())
    expect(await runRuleOnNote(r, changed, "note.updated", engine())).toEqual({
      status: "skipped",
      reason: "already_handled",
    })
  })

  test("make a task with a relative due date, and undo it", async () => {
    const memo = await note("Gia hạn tên miền")
    const r = await rule(
      "task",
      "note.updated",
      [{ type: "task_no_due" }],
      [{ type: "make_task", due: { mode: "relative", days: 7 } }],
    )
    // Not a task yet: the condition does not hold.
    expect(await runRuleOnNote(r, memo, "note.updated", engine())).toEqual({
      status: "skipped",
      reason: "no_match",
    })
    const asTask = await updateMemo(memo.id, { content: `- [ ] Gia hạn tên miền #${TAG}` })
    await whenAutomationsIdle()
    if (!asTask) throw new Error("update failed")
    const outcome = await runRuleOnNote(r, asTask, "note.updated", engine())
    expect(outcome.status).toBe("applied")
    const task = (await fresh(memo.id)).metadata?.task
    expect(task).toMatchObject({ enabled: true, status: "todo", dueAt: "2027-01-01" })

    // It has a due date now, so the rule has nothing left to do.
    expect(await runRuleOnNote(r, await fresh(memo.id), "note.updated", engine())).toMatchObject({
      status: "skipped",
    })
    if (outcome.status !== "applied") return
    expect(await undoAction(outcome.actionIds[0] as string)).toEqual({ ok: true })
    expect((await fresh(memo.id)).metadata?.task).toBeUndefined()
  })

  test("an event from a date property is made once, follows the date, and stays undone", async () => {
    const title = `${RUN} Gia hạn: Netflix`
    const memo = await note("Netflix", {
      metadata: { custom: { renewsOn: "2027-01-03" }, customTypes: { renewsOn: "date" } },
    })
    const r = await rule(
      "renewal",
      "note.updated",
      [{ type: "has_property", key: "renewsOn" }],
      [{ type: "create_event", key: "renewsOn", title: `${RUN} Gia hạn: {title}`, yearly: false }],
    )
    const created = await runRuleOnNote(r, memo, "note.updated", engine())
    expect(created.status).toBe("applied")
    let events = await eventsTitled(title)
    expect(events).toHaveLength(1)
    expect(events[0]).toMatchObject({ kind: "event", dateStr: "2027-01-03", recurrence: "none" })
    // The note itself did not change.
    expect((await fresh(memo.id)).updatedAt.getTime()).toBe(memo.updatedAt.getTime())

    // The owner edits the note: no second event.
    const edited = await updateMemo(memo.id, { content: `Netflix (gói gia đình) #${TAG}` })
    await whenAutomationsIdle()
    if (!edited) throw new Error("update failed")
    expect(await runRuleOnNote(r, edited, "note.updated", engine())).toEqual({
      status: "skipped",
      reason: "no_change",
    })
    expect(await eventsTitled(title)).toHaveLength(1)

    // Undo right away: the event is gone…
    if (created.status !== "applied") return
    expect(await undoAction(created.actionIds[0] as string)).toEqual({ ok: true })
    expect(await eventsTitled(title)).toHaveLength(0)

    // …and another edit with the same date does not bring it back.
    const again = await updateMemo(memo.id, { content: `Netflix (đã xem lại) #${TAG}` })
    await whenAutomationsIdle()
    if (!again) throw new Error("update failed")
    expect(await runRuleOnNote(r, again, "note.updated", engine())).toEqual({
      status: "skipped",
      reason: "no_change",
    })
    expect(await eventsTitled(title)).toHaveLength(0)

    // A new date does: the old event no longer exists, so a new one is made.
    const renewed = await updateMemo(memo.id, {
      metadata: { custom: { renewsOn: "2028-01-03" }, customTypes: { renewsOn: "date" } },
    })
    await whenAutomationsIdle()
    if (!renewed) throw new Error("update failed")
    const recreated = await runRuleOnNote(r, renewed, "note.updated", engine())
    expect(recreated.status).toBe("applied")
    events = await eventsTitled(title)
    expect(events).toHaveLength(1)
    expect(events[0]?.dateStr).toBe("2028-01-03")
    const eventId = events[0]?.id as string

    // The date changes again: the same event moves, and that move can be undone.
    const redated = await updateMemo(memo.id, {
      metadata: { custom: { renewsOn: "2028-02-03" }, customTypes: { renewsOn: "date" } },
    })
    await whenAutomationsIdle()
    if (!redated) throw new Error("update failed")
    const moved = await runRuleOnNote(r, redated, "note.updated", engine())
    expect(moved.status).toBe("applied")
    events = await eventsTitled(title)
    expect(events.map((event) => [event.id, event.dateStr])).toEqual([[eventId, "2028-02-03"]])
    if (moved.status !== "applied") return
    expect(await undoAction(moved.actionIds[0] as string)).toEqual({ ok: true })
    expect((await getScheduleItemById(eventId))?.dateStr).toBe("2028-01-03")
  })

  test("notes in a locked Space, in the trash or in the Inbox are never matched", async () => {
    const locked = `${RUN} Vault`
    spaces.push(locked)
    await createSpace(locked, true)
    const r = await rule(
      "guard",
      "note.updated",
      [],
      [{ type: "add_tags", tags: [`${TAG}touched`] }],
    )

    const secret = await note("Bí mật", { space: locked })
    expect(await handleNoteEvent("note.updated", secret.id, engine())).toEqual([
      { status: "skipped", reason: "not_available" },
    ])

    const trashed = await note("Thùng rác")
    await deleteMemoWithOutcome(trashed.id)
    expect(await handleNoteEvent("note.updated", trashed.id, engine())).toEqual([
      { status: "skipped", reason: "not_available" },
    ])

    const waiting = await note("Đang chờ", { metadata: { inbox: true } })
    expect(await handleNoteEvent("note.updated", waiting.id, engine())).toEqual([
      { status: "skipped", reason: "no_match" },
    ])

    for (const memo of [secret, trashed, waiting]) {
      expect((await fresh(memo.id)).metadata?.tags ?? []).not.toContain(`${TAG}touched`)
    }
    expect((await listRuns({ ruleId: r.id, limit: 10 })).total).toBe(0)

    // A daily run does not see them either.
    const daily = await rule(
      "guard daily",
      "schedule.daily",
      [],
      [{ type: "add_tags", tags: [`${TAG}daily`] }],
    )
    await runDailyRules(engine())
    for (const memo of [secret, trashed, waiting]) {
      expect((await fresh(memo.id)).metadata?.tags ?? []).not.toContain(`${TAG}daily`)
    }
    await setRuleEnabled(daily.id, false)
    await setRuleEnabled(r.id, false)
  })

  test("a rule that keeps failing is switched off, with a notification that says why", async () => {
    const locked = `${RUN} Locked target`
    spaces.push(locked)
    await createSpace(locked, true)
    const r = await rule(
      "failing",
      "note.updated",
      [{ type: "content_contains", text: "failcase" }],
      [{ type: "move_to_space", space: locked }],
    )
    const notes = [await note("failcase 1"), await note("failcase 2"), await note("failcase 3")]
    const options = engine()
    for (const [index, memo] of notes.entries()) {
      const outcome = await runRuleOnNote(r, memo, "note.updated", options)
      expect(outcome.status).toBe("failed")
      const stored = await getRule(r.id)
      expect(stored?.failureCount).toBe(index + 1)
      expect(stored?.enabled).toBe(index + 1 < RULE_FAILURE_LIMIT)
    }
    const stored = await getRule(r.id)
    expect(stored?.disabledReason).toContain("locked")
    for (const memo of notes) expect((await fresh(memo.id)).space).toBeNull()

    const runs = await listRuns({ ruleId: r.id, limit: 10 })
    expect(runs.items.map((run) => run.status)).toEqual(["failed", "failed", "failed"])
    expect(runs.items[0]?.error).toContain("locked")

    const told = await db
      .select()
      .from(notifications)
      .where(like(notifications.title, `%${RUN} failing%`))
    expect(told).toHaveLength(1)
    expect(told[0]?.kind).toBe("automation")
    expect(told[0]?.body).toContain("Không gian đã khoá")

    // Switching it on again clears the failure state.
    const reenabled = await setRuleEnabled(r.id, true)
    expect(reenabled).toMatchObject({ enabled: true, failureCount: 0, disabledReason: null })
    await setRuleEnabled(r.id, false)
  })

  test("rate caps stop a rule for the rest of the window and tell the owner once", async () => {
    const r = await rule(
      "capped",
      "note.updated",
      [{ type: "content_contains", text: "capcase" }],
      [{ type: "add_tags", tags: [`${TAG}cap`] }],
    )
    const notes = [
      await note("capcase 1"),
      await note("capcase 2"),
      await note("capcase 3"),
      await note("capcase 4"),
    ]
    const options = { ...engine(), caps: createRunCaps({ perRule: 2, global: 100 }) }
    const outcomes = []
    for (const memo of notes) outcomes.push(await runRuleOnNote(r, memo, "note.updated", options))
    expect(outcomes.map((outcome) => outcome.status)).toEqual([
      "applied",
      "applied",
      "skipped",
      "skipped",
    ])
    expect(outcomes[2]).toEqual({ status: "skipped", reason: "rate_cap" })
    expect((await fresh(notes[2]?.id as string)).metadata?.tags ?? []).not.toContain(`${TAG}cap`)
    // A capped note is not marked as handled: it is picked up after the window.
    expect((await listRuns({ ruleId: r.id, limit: 10 })).total).toBe(2)
    const told = await db
      .select()
      .from(notifications)
      .where(like(notifications.title, `%${RUN} capped%`))
    expect(told).toHaveLength(1)

    const globalCap = { ...engine(), caps: createRunCaps({ perRule: 100, global: 1 }) }
    globalCap.caps.count("another rule", NOW.getTime())
    expect(
      await runRuleOnNote(r, notes[3] as (typeof notes)[0], "note.updated", globalCap),
    ).toEqual({
      status: "skipped",
      reason: "rate_cap",
    })
    await setRuleEnabled(r.id, false)
  })

  test("rules run in order, each on the note as the one before left it", async () => {
    const first = await rule(
      "order a",
      "note.created",
      [{ type: "content_contains", text: "ordercase" }],
      [{ type: "add_tags", tags: [`${TAG}a`] }],
    )
    const second = await rule(
      "order b",
      "note.created",
      [
        { type: "content_contains", text: "ordercase" },
        { type: "has_tag", tag: `${TAG}a` },
      ],
      [{ type: "set_property", key: "seen", value: "yes" }],
    )
    const memo = await note("ordercase")
    const outcomes = await handleNoteEvent("note.created", memo.id, engine())
    expect(outcomes.filter((outcome) => outcome.status === "applied")).toHaveLength(2)
    const after = await fresh(memo.id)
    expect(after.metadata?.tags).toContain(`${TAG}a`)
    expect(after.metadata?.custom).toMatchObject({ seen: "yes" })
    await setRuleEnabled(first.id, false)
    await setRuleEnabled(second.id, false)
  })

  test("a daily rule acts once when its date comes close, not every day", async () => {
    const memo = await note("Bảo hiểm xe", {
      metadata: { custom: { expiresOn: "2026-12-30" }, customTypes: { expiresOn: "date" } },
    })
    const far = await note("Hộ chiếu", {
      metadata: { custom: { expiresOn: "2030-05-01" }, customTypes: { expiresOn: "date" } },
    })
    const r = await rule(
      "daily",
      "schedule.daily",
      [{ type: "date_within", key: "expiresOn", days: 7 }],
      [
        { type: "notify", message: `${RUN} sắp hết hạn: {title}` },
        { type: "add_tags", tags: [`${TAG}soon`] },
      ],
    )
    const today = await runDailyRules(engine())
    expect(today).toMatchObject({ rules: 1, applied: 1, failed: 0 })
    expect((await fresh(memo.id)).metadata?.tags).toContain(`${TAG}soon`)
    expect((await fresh(far.id)).metadata?.tags ?? []).not.toContain(`${TAG}soon`)

    const tomorrow = await runDailyRules({ ...engine(), now: new Date(NOW.getTime() + 86_400_000) })
    expect(tomorrow.applied).toBe(0)
    const sent = await db
      .select()
      .from(notifications)
      .where(like(notifications.title, `${RUN} sắp hết hạn%`))
    expect(sent).toHaveLength(1)
    expect((await listRuns({ ruleId: r.id, limit: 10 })).total).toBe(1)
    await setRuleEnabled(r.id, false)
  })

  test("a dry run lists what would change and changes nothing", async () => {
    const memo = await note("drycase Spotify", {
      metadata: { custom: { renewsOn: "2027-03-01" }, customTypes: { renewsOn: "date" } },
    })
    const other = await note("drycase không có ngày")
    const before = await fresh(memo.id)
    const result = await dryRunRule(
      {
        name: "dry",
        enabled: false,
        trigger: "note.updated",
        conditions: [
          { type: "has_tag", tag: TAG },
          { type: "content_contains", text: "drycase" },
        ],
        actions: [
          { type: "create_event", key: "renewsOn", title: `${RUN} dry {title}`, yearly: false },
          { type: "add_tags", tags: [`${TAG}dry`] },
        ],
      },
      { now: NOW },
    )
    expect(result.matched).toBe(2)
    expect(result.wouldChange).toBe(2)
    const mine = result.matches.find((match) => match.memoId === memo.id)
    expect(mine?.title).toContain("drycase Spotify")
    expect(mine?.steps.map((step) => [step.type, step.noop])).toEqual([
      ["create_event", false],
      ["add_tags", false],
    ])
    const plain = result.matches.find((match) => match.memoId === other.id)
    expect(plain?.steps[0]).toMatchObject({ type: "create_event", mode: "skip", noop: true })

    // Nothing was written: no event, no tag, no log entry, no run.
    expect(await eventsTitled(`${RUN} dry drycase Spotify`)).toHaveLength(0)
    const after = await fresh(memo.id)
    expect(after.updatedAt.getTime()).toBe(before.updatedAt.getTime())
    expect(after.metadata?.tags ?? []).not.toContain(`${TAG}dry`)
    expect(await actionsFor(memo.id)).toHaveLength(0)
  })

  test("through the real hook: a new note runs its rules once, and the rule's own write starts nothing", async () => {
    await updateNotesSettings({ automations: { enabled: true } })
    const r = await rule(
      "hook",
      "note.updated",
      [{ type: "content_contains", text: "hookcase" }],
      [
        { type: "add_tags", tags: [`${TAG}hooked`] },
        { type: "notify", message: `${RUN} hooked {title}` },
      ],
    )
    try {
      const created = await createMemo({ content: `hookcase mới #${TAG}` })
      memoIds.push(created.id)
      // The write returned before the rule ran.
      expect(created.metadata?.tags ?? []).not.toContain(`${TAG}hooked`)
      await whenAutomationsIdle()

      const after = await fresh(created.id)
      expect(after.metadata?.tags).toContain(`${TAG}hooked`)
      // One run: the rule's own update did not come back as an event.
      const runs = await listRuns({ ruleId: r.id, limit: 10 })
      expect(runs.total).toBe(1)
      expect(runs.items[0]).toMatchObject({ status: "applied", trigger: "note.created" })
      const logged = await actionsFor(created.id)
      expect(logged).toHaveLength(1)

      // The owner edits it: the rule looks again, and only the notification is new work.
      await updateMemo(created.id, { content: `hookcase sửa #${TAG}` })
      await whenAutomationsIdle()
      expect((await listRuns({ ruleId: r.id, limit: 10 })).total).toBe(2)
      expect(await actionsFor(created.id)).toHaveLength(1)
    } finally {
      await setRuleEnabled(r.id, false)
      await updateNotesSettings({ automations: { enabled: savedAutomationsEnabled } })
    }
  })

  test("a note write never fails or waits because of an automation", async () => {
    await updateNotesSettings({ automations: { enabled: true } })
    // A rule whose stored definition is damaged, and one that always fails.
    const [broken] = await db
      .insert(automationRules)
      .values({
        name: `${RUN} broken`,
        enabled: true,
        trigger: "note.updated",
        conditions: "not a list" as never,
        actions: [{ type: "explode" }] as never,
      })
      .returning()
    if (broken) ruleIds.push(broken.id)
    try {
      const started = performance.now()
      const created = await createMemo({ content: `safecase #${TAG}` })
      memoIds.push(created.id)
      const updated = await updateMemo(created.id, { content: `safecase 2 #${TAG}` })
      expect(performance.now() - started).toBeLessThan(2_000)
      expect(updated?.content).toContain("safecase 2")
      await whenAutomationsIdle()
      expect((await fresh(created.id)).content).toContain("safecase 2")

      // An event for something that is not a note is swallowed.
      emitNoteEvent("note.updated", { id: "not-a-uuid" })
      emitNoteEvent("note.filed", { id: "00000000-0000-4000-8000-00000000dead" })
      await whenAutomationsIdle()
    } finally {
      if (broken) await db.delete(automationRuns).where(eq(automationRuns.ruleId, broken.id))
      await updateNotesSettings({ automations: { enabled: savedAutomationsEnabled } })
    }
    // The table the tests use is still there and the note is intact.
    expect(
      await db
        .select({ id: memos.id })
        .from(memos)
        .where(inArray(memos.id, memoIds.slice(-1))),
    ).toHaveLength(1)
  })

  test("undoing a rule's change is final: neither the hook nor the daily job does it again", async () => {
    await updateNotesSettings({ automations: { enabled: true } })
    invalidateNotesSettingsCache()
    try {
      const r = await rule(
        "undo stays",
        "note.updated",
        [],
        [{ type: "set_property", key: "status", value: "seen" }],
      )
      const memo = await note("Undo me")
      const { items } = await listRuns({ ruleId: r.id, limit: 10 })
      expect(items).toHaveLength(1)
      expect((await fresh(memo.id)).metadata?.custom).toMatchObject({ status: "seen" })

      expect(await undoAction(items[0]?.actionIds[0] as string)).toEqual({ ok: true })
      await whenAutomationsIdle()
      const undone = await fresh(memo.id)
      expect(undone.metadata?.custom ?? {}).not.toHaveProperty("status")

      // The same version again, the way the daily job would look at it.
      expect(await runRuleOnNote(r, undone, "schedule.daily", engine())).toEqual({
        status: "skipped",
        reason: "already_handled",
      })

      // A real edit afterwards is a new version: the rule applies again.
      await updateMemo(memo.id, { content: `Undo me, edited #${TAG}` })
      await whenAutomationsIdle()
      expect((await fresh(memo.id)).metadata?.custom).toMatchObject({ status: "seen" })
    } finally {
      await updateNotesSettings({ automations: { enabled: savedAutomationsEnabled } })
      invalidateNotesSettingsCache()
    }
  })
})
