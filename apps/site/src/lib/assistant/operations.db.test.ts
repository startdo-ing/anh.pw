import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import { db } from "@anh-pw/db"
import { assistantActions } from "@anh-pw/db/schema"
import { eq, like } from "drizzle-orm"
import { createGoal, deleteGoal, getGoalById, recordGoalCheckin } from "../models/goals"
import {
  createMemo,
  createSpace,
  deleteMemoWithOutcome,
  deleteSpace,
  getMemoById,
  MEMO_SPACES_SETTING_KEY,
  updateMemo,
} from "../models/memos"
import {
  createPerson,
  deletePerson,
  deleteScheduleItem,
  getPersonById,
  getScheduleItemById,
  touchPersonLastContacted,
  updateScheduleItem,
} from "../models/relationships"
import { getSetting, setSetting } from "../models/siteSettings"
import {
  filterUnlocked,
  getMemoForAutomation,
  isLockedSpace,
  LockedSpaceError,
  listMemosForAutomation,
} from "../notes/privateScope"
import {
  getAction,
  listActions,
  recordAction,
  redactOrphanedNoteActions,
  toActionSummary,
  undoAction,
} from "./actionLog"
import {
  type ActionContext,
  createNoteLogged,
  createScheduleItemLogged,
  deleteScheduleItemLogged,
  jsonEqual,
  markPersonContactedLogged,
  recordGoalCheckinLogged,
  toggleTaskLogged,
  trashNoteLogged,
  updateNoteLogged,
  updateScheduleItemLogged,
} from "./operations"

const RUN = `optest${Date.now()}`
const ctx: ActionContext = { source: RUN }
const OPEN_SPACE = `${RUN}-open`
const OTHER_SPACE = `${RUN}-other`
const LOCKED_SPACE = `${RUN}-locked`

const memoIds: string[] = []
const scheduleIds: string[] = []
const goalIds: string[] = []
const personIds: string[] = []
let storedSpaces = ""

async function note(content: string, extra: Parameters<typeof createMemo>[0] | object = {}) {
  const memo = await createMemo({ content: `${content} ${RUN}`, ...extra })
  memoIds.push(memo.id)
  return memo
}

function mustOk<T extends { ok: boolean }>(result: T): Extract<T, { ok: true }> {
  if (!result.ok) throw new Error(`expected ok, got ${JSON.stringify(result)}`)
  return result as Extract<T, { ok: true }>
}

function mustFail<T extends { ok: boolean }>(result: T): Extract<T, { ok: false }> {
  if (result.ok) throw new Error("expected a failure")
  return result as Extract<T, { ok: false }>
}

async function status(actionId: string) {
  return (await getAction(actionId))?.status
}

beforeAll(async () => {
  storedSpaces = await getSetting(MEMO_SPACES_SETTING_KEY)
  await createSpace(OPEN_SPACE)
  await createSpace(OTHER_SPACE)
  await createSpace(LOCKED_SPACE, true)
})

afterAll(async () => {
  for (const id of memoIds) await deleteMemoWithOutcome(id, { permanent: true })
  for (const id of scheduleIds) await deleteScheduleItem(id)
  for (const id of goalIds) await deleteGoal(id)
  for (const id of personIds) await deletePerson(id)
  await db.delete(assistantActions).where(like(assistantActions.source, `${RUN}%`))
  // Put the Space registry back exactly as it was.
  await setSetting(MEMO_SPACES_SETTING_KEY, storedSpaces)
})

describe("private scope helpers (db)", () => {
  test("locked Spaces are recognised regardless of case or padding", async () => {
    expect(await isLockedSpace(LOCKED_SPACE)).toBe(true)
    expect(await isLockedSpace(` ${LOCKED_SPACE.toUpperCase()} `)).toBe(true)
    expect(await isLockedSpace(OPEN_SPACE)).toBe(false)
    expect(await isLockedSpace(null)).toBe(false)
    expect(await isLockedSpace("")).toBe(false)
  })

  test("automated listings never contain locked or trashed notes", async () => {
    const open = await note("scope open", { space: OPEN_SPACE })
    const unspaced = await note("scope unspaced")
    const locked = await note("scope locked", { space: LOCKED_SPACE })
    const trashed = await note("scope trashed", { space: OPEN_SPACE })
    await deleteMemoWithOutcome(trashed.id)

    const all = await listMemosForAutomation({ search: RUN, limit: 200 })
    const ids = all.map((memo) => memo.id)
    expect(ids).toContain(open.id)
    expect(ids).toContain(unspaced.id)
    expect(ids).not.toContain(locked.id)
    expect(ids).not.toContain(trashed.id)

    const scoped = await listMemosForAutomation({ space: OPEN_SPACE, limit: 200 })
    expect(scoped.map((memo) => memo.id)).toEqual([open.id])

    // The plain model would return the locked notes for an explicit space; this one refuses.
    await expect(listMemosForAutomation({ space: LOCKED_SPACE })).rejects.toBeInstanceOf(
      LockedSpaceError,
    )
    await expect(
      listMemosForAutomation({ space: LOCKED_SPACE.toUpperCase() }),
    ).rejects.toBeInstanceOf(LockedSpaceError)
    // Options that could widen the scope are ignored even when forced in.
    const forced = await listMemosForAutomation({
      search: RUN,
      limit: 200,
      ...({ lockedSpaces: [], onlyDeleted: true } as object),
    })
    expect(forced.some((memo) => memo.id === locked.id || memo.id === trashed.id)).toBe(false)

    expect(await getMemoForAutomation(open.id)).not.toBeNull()
    expect(await getMemoForAutomation(locked.id)).toBeNull()
    expect(await getMemoForAutomation(trashed.id)).toBeNull()
    expect(await getMemoForAutomation("not-a-uuid")).toBeNull()

    const filtered = await filterUnlocked([
      open,
      locked,
      unspaced,
      { space: LOCKED_SPACE.toUpperCase() },
    ])
    expect(filtered).toEqual([open, unspaced])
  })
})

describe("logged note operations (db)", () => {
  test("create note: private, logged, and undo moves it to the trash", async () => {
    const created = mustOk(
      await createNoteLogged(ctx, {
        content: `Buy rice #errand ${RUN}`,
        space: OPEN_SPACE,
        metadata: { custom: { Cost: 120 } },
      }),
    )
    memoIds.push(created.memo.id)
    expect(created.memo.visibility).toBe("private")
    expect(created.memo.space).toBe(OPEN_SPACE)
    expect(created.memo.metadata?.tags).toContain("errand")

    const action = await getAction(created.actionId)
    expect(action).toMatchObject({
      source: RUN,
      tool: "create_note",
      entityType: "memo",
      entityId: created.memo.id,
      status: "applied",
    })
    expect(action?.summary).toContain("Buy rice")

    expect(await undoAction(created.actionId)).toEqual({ ok: true })
    expect((await getMemoById(created.memo.id))?.deletedAt).toBeInstanceOf(Date)
    expect(await status(created.actionId)).toBe("undone")
    // Idempotent.
    expect(await undoAction(created.actionId)).toEqual({ ok: true })
  })

  test("create note: undo refuses once the owner has edited it", async () => {
    const created = mustOk(await createNoteLogged(ctx, { content: `Draft idea ${RUN}` }))
    memoIds.push(created.memo.id)
    await updateMemo(created.memo.id, { content: `Draft idea, improved by me ${RUN}` })

    const outcome = await undoAction(created.actionId)
    expect(outcome.ok).toBe(false)
    expect(!outcome.ok && outcome.error).toContain("edited after it was created")
    expect((await getMemoById(created.memo.id))?.deletedAt).toBeNull()
    const action = await getAction(created.actionId)
    expect(action?.status).toBe("undo_failed")
    expect(action?.undoError).toContain("edited")
  })

  test("update note: undo restores text, Space, properties, pin and archive exactly", async () => {
    const original = await note("Original text #alpha", {
      space: OPEN_SPACE,
      metadata: { custom: { Cost: 10, Vendor: "A" }, task: { enabled: true, status: "todo" } },
    })
    const before = await getMemoById(original.id)

    const updated = mustOk(
      await updateNoteLogged(ctx, original.id, {
        content: `Rewritten text #beta ${RUN}`,
        space: OTHER_SPACE,
        metadata: { custom: { Cost: 99 } },
        tags: ["gamma"],
        isPinned: true,
        isArchived: true,
      }),
    )
    expect([...updated.changed].sort()).toEqual([
      "content",
      "isArchived",
      "isPinned",
      "metadata",
      "space",
    ])
    expect(updated.memo.space).toBe(OTHER_SPACE)
    expect(updated.memo.metadata?.custom).toEqual({ Cost: 99 })
    expect(updated.memo.metadata?.tags).toEqual(expect.arrayContaining(["gamma", "beta"]))

    expect(await undoAction(updated.actionId)).toEqual({ ok: true })
    const restored = await getMemoById(original.id)
    expect(restored?.content).toBe(before?.content)
    expect(restored?.space).toBe(OPEN_SPACE)
    expect(restored?.isPinned).toBe(false)
    expect(restored?.isArchived).toBe(false)
    expect(jsonEqual(restored?.metadata, before?.metadata)).toBe(true)
    expect(restored?.metadata?.tags).toEqual(before?.metadata?.tags)
  })

  test("update note: undo touches only the fields the action changed", async () => {
    const memo = await note("Pin me")
    const pinned = mustOk(await updateNoteLogged(ctx, memo.id, { isPinned: true }))
    expect(pinned.changed).toEqual(["isPinned"])
    // The owner edits the text afterwards: undoing the pin is still safe.
    await updateMemo(memo.id, { content: `Pin me, with more detail ${RUN}` })
    expect(await undoAction(pinned.actionId)).toEqual({ ok: true })
    const after = await getMemoById(memo.id)
    expect(after?.isPinned).toBe(false)
    expect(after?.content).toBe(`Pin me, with more detail ${RUN}`)
  })

  test("update note: undo refuses when the same field was changed again", async () => {
    const memo = await note("First version")
    const updated = mustOk(
      await updateNoteLogged(ctx, memo.id, { content: `Second version ${RUN}` }),
    )
    await updateMemo(memo.id, { content: `Third version, by the owner ${RUN}` })

    const outcome = await undoAction(updated.actionId)
    expect(outcome.ok).toBe(false)
    expect(!outcome.ok && outcome.error).toContain("text changed after this action")
    expect((await getMemoById(memo.id))?.content).toBe(`Third version, by the owner ${RUN}`)
    expect(await status(updated.actionId)).toBe("undo_failed")

    // Once the conflict is gone, the same undo can be tried again and succeeds.
    await updateMemo(memo.id, { content: `Second version ${RUN}` })
    expect(await undoAction(updated.actionId)).toEqual({ ok: true })
    expect((await getMemoById(memo.id))?.content).toBe(`First version ${RUN}`)
    expect(await status(updated.actionId)).toBe("undone")
  })

  test("update note: a no-op is reported and not logged", async () => {
    const memo = await note("Nothing to do")
    const result = mustFail(await updateNoteLogged(ctx, memo.id, { isPinned: false }))
    expect(result.code).toBe("unchanged")
    const { items } = await listActions({ limit: 100, offset: 0, source: RUN })
    expect(items.some((action) => action.entityId === memo.id)).toBe(false)
  })

  test("trash note: undo takes it out of the trash; a purged note cannot come back", async () => {
    const memo = await note("Throw away")
    const trashed = mustOk(await trashNoteLogged(ctx, memo.id))
    expect((await getMemoById(memo.id))?.deletedAt).toBeInstanceOf(Date)
    expect(await undoAction(trashed.actionId)).toEqual({ ok: true })
    expect((await getMemoById(memo.id))?.deletedAt).toBeNull()

    const again = mustOk(await trashNoteLogged(ctx, memo.id))
    await deleteMemoWithOutcome(memo.id, { permanent: true })
    const outcome = await undoAction(again.actionId)
    expect(outcome.ok).toBe(false)
    expect(!outcome.ok && outcome.error).toContain("permanently")
    // A note already in the trash is not a valid target.
    const other = await note("Already gone")
    await deleteMemoWithOutcome(other.id)
    expect(mustFail(await trashNoteLogged(ctx, other.id)).code).toBe("invalid")
  })

  test("deleting a note permanently removes its text from the log; undo says why it cannot", async () => {
    const doomed = `${RUN}-doomed`
    await createSpace(doomed)
    const erase = [
      (id: string) => deleteMemoWithOutcome(id, { permanent: true }),
      // With its Space: the bulk path, as when the trash is emptied.
      async (id: string) => {
        await updateMemo(id, { space: doomed })
        await deleteSpace(doomed, true)
      },
    ]
    for (const run of erase) {
      const secret = `Diagnosis ${RUN}`
      const created = mustOk(
        await createNoteLogged(ctx, { content: `${secret}\n\n- [ ] ${secret}` }),
      )
      const id = created.memo.id
      const ticked = mustOk(
        await toggleTaskLogged(ctx, { memoId: id, taskIndex: 0, completed: true }),
      )
      const edited = mustOk(await updateNoteLogged(ctx, id, { content: `${secret} changed` }))
      const kept = mustOk(await createNoteLogged(ctx, { content: `Kept ${RUN}` }))
      memoIds.push(kept.memo.id)

      await run(id)
      expect(await getMemoById(id)).toBeNull()
      for (const actionId of [created.actionId, ticked.actionId, edited.actionId]) {
        const action = await getAction(actionId)
        expect(action).toMatchObject({ before: null, after: null, entityId: id })
        expect(JSON.stringify(action)).not.toContain("Diagnosis")
        const outcome = await undoAction(actionId)
        expect(outcome.ok).toBe(false)
        expect(!outcome.ok && outcome.error).toContain("deleted permanently")
      }
      expect((await getAction(kept.actionId))?.after).toMatchObject({ content: `Kept ${RUN}` })
    }
  })

  test("entries of notes deleted before the log was cleaned are redacted by the daily job", async () => {
    const orphan = await recordAction({
      source: RUN,
      tool: "create_note",
      summary: "Created note “Old secret”",
      entityType: "memo",
      entityId: crypto.randomUUID(),
      after: { content: "Old secret" },
      undo: { op: "memo.trash", memoId: "x", expectContent: "Old secret" },
    })
    const alive = mustOk(await createNoteLogged(ctx, { content: `Alive ${RUN}` }))
    memoIds.push(alive.memo.id)
    expect(await redactOrphanedNoteActions()).toBeGreaterThanOrEqual(1)
    expect(JSON.stringify(await getAction(orphan.id))).not.toContain("Old secret")
    expect((await getAction(alive.actionId))?.after).toMatchObject({ content: `Alive ${RUN}` })
  })

  test("toggle a checklist item: undo finds the same line even after the list moved", async () => {
    const memo = await note("Shopping\n- [ ] milk\n- [ ] eggs\n- [x] bread")
    const ticked = mustOk(
      await toggleTaskLogged(ctx, { memoId: memo.id, taskIndex: 1, completed: true }),
    )
    expect(ticked.memo.content).toContain("- [x] eggs")
    expect(
      mustFail(await toggleTaskLogged(ctx, { memoId: memo.id, taskIndex: 1, completed: true }))
        .code,
    ).toBe("unchanged")
    expect(
      mustFail(await toggleTaskLogged(ctx, { memoId: memo.id, taskIndex: 9, completed: true }))
        .code,
    ).toBe("not_found")

    // The owner adds a line on top: "eggs" is now item 2.
    const current = await getMemoById(memo.id)
    await updateMemo(memo.id, {
      content: (current?.content ?? "").replace("- [ ] milk", "- [ ] tea\n- [ ] milk"),
    })
    expect(await undoAction(ticked.actionId)).toEqual({ ok: true })
    const after = await getMemoById(memo.id)
    expect(after?.content).toContain("- [ ] eggs")
    expect(after?.content).toContain("- [ ] tea")
    expect(after?.content).toContain("- [x] bread")
  })

  test("toggle a checklist item: undo refuses when the line is gone", async () => {
    const memo = await note("List\n- [ ] one\n- [ ] two")
    const ticked = mustOk(
      await toggleTaskLogged(ctx, { memoId: memo.id, taskIndex: 0, completed: true }),
    )
    await updateMemo(memo.id, { content: `List\n- [ ] two ${RUN}` })
    const outcome = await undoAction(ticked.actionId)
    expect(outcome.ok).toBe(false)
    expect(!outcome.ok && outcome.error).toContain("checklist changed")
  })

  test("complete a task note: undo restores the earlier task state", async () => {
    const memo = await note("File taxes", {
      metadata: { task: { enabled: true, status: "todo", priority: "high", dueAt: "2031-03-31" } },
    })
    const beforeTask = (await getMemoById(memo.id))?.metadata?.task
    const done = mustOk(await toggleTaskLogged(ctx, { memoId: memo.id, completed: true }))
    expect(done.memo.metadata?.task?.status).toBe("done")
    expect(done.memo.metadata?.task?.completedAt).toBeTruthy()
    expect(done.memo.metadata?.task?.priority).toBe("high")

    // An unrelated property change does not block the undo.
    await updateMemo(memo.id, { metadata: { custom: { Note: "paid" } } })
    expect(await undoAction(done.actionId)).toEqual({ ok: true })
    const after = await getMemoById(memo.id)
    expect(jsonEqual(after?.metadata?.task, beforeTask)).toBe(true)
    expect(after?.metadata?.custom).toEqual({ Note: "paid" })

    // If the owner changes the task again, a second action's undo refuses.
    const again = mustOk(await toggleTaskLogged(ctx, { memoId: memo.id, completed: true }))
    await updateMemo(memo.id, { metadata: { task: { enabled: true, status: "cancelled" } } })
    const outcome = await undoAction(again.actionId)
    expect(outcome.ok).toBe(false)
    expect((await getMemoById(memo.id))?.metadata?.task?.status).toBe("cancelled")
  })

  test("every note operation refuses a locked Space, and undo does too", async () => {
    const locked = await note("Secret\n- [ ] hidden task", { space: LOCKED_SPACE })

    expect(
      mustFail(await createNoteLogged(ctx, { content: `x ${RUN}`, space: LOCKED_SPACE })).code,
    ).toBe("locked_space")
    expect(mustFail(await updateNoteLogged(ctx, locked.id, { content: "leak" })).code).toBe(
      "locked_space",
    )
    expect(mustFail(await trashNoteLogged(ctx, locked.id)).code).toBe("locked_space")
    expect(
      mustFail(await toggleTaskLogged(ctx, { memoId: locked.id, taskIndex: 0, completed: true }))
        .code,
    ).toBe("locked_space")
    expect(mustFail(await toggleTaskLogged(ctx, { memoId: locked.id, completed: true })).code).toBe(
      "locked_space",
    )
    const unchanged = await getMemoById(locked.id)
    expect(unchanged?.content).toBe(locked.content)
    expect(unchanged?.deletedAt).toBeNull()

    // Moving a note into a locked Space is refused as well.
    const open = await note("Movable", { space: OPEN_SPACE })
    expect(mustFail(await updateNoteLogged(ctx, open.id, { space: LOCKED_SPACE })).code).toBe(
      "locked_space",
    )
    expect((await getMemoById(open.id))?.space).toBe(OPEN_SPACE)

    // A note that was changed and then moved into a locked Space by the owner is left alone by undo.
    const pinned = mustOk(await updateNoteLogged(ctx, open.id, { isPinned: true }))
    await updateMemo(open.id, { space: LOCKED_SPACE })
    const outcome = await undoAction(pinned.actionId)
    expect(outcome.ok).toBe(false)
    expect(!outcome.ok && outcome.error).toContain("locked Space")
    expect((await getMemoById(open.id))?.isPinned).toBe(true)

    // Nothing was logged against the locked note.
    const { items } = await listActions({ limit: 100, offset: 0, source: RUN })
    expect(items.some((action) => action.entityId === locked.id)).toBe(false)
  })

  test("missing notes and empty input are reported, not thrown", async () => {
    const missing = "00000000-0000-4000-8000-000000000000"
    expect(mustFail(await updateNoteLogged(ctx, missing, { isPinned: true })).code).toBe(
      "not_found",
    )
    expect(mustFail(await trashNoteLogged(ctx, missing)).code).toBe("not_found")
    expect(mustFail(await createNoteLogged(ctx, { content: "   " })).code).toBe("invalid")
  })
})

describe("logged schedule operations (db)", () => {
  test("create event: undo deletes it, but not after the owner edited it", async () => {
    const created = mustOk(
      await createScheduleItemLogged(ctx, {
        kind: "event",
        title: `Dentist ${RUN}`,
        dateStr: "2043-05-02",
      }),
    )
    scheduleIds.push(created.item.id)
    expect(await undoAction(created.actionId)).toEqual({ ok: true })
    expect(await getScheduleItemById(created.item.id)).toBeNull()
    expect(await undoAction(created.actionId)).toEqual({ ok: true })

    const second = mustOk(
      await createScheduleItemLogged(ctx, {
        kind: "event",
        title: `Flight ${RUN}`,
        dateStr: "2043-05-03",
      }),
    )
    scheduleIds.push(second.item.id)
    await new Promise((resolve) => setTimeout(resolve, 5))
    await updateScheduleItem(second.item.id, { location: "SGN T2" })
    const outcome = await undoAction(second.actionId)
    expect(outcome.ok).toBe(false)
    expect(!outcome.ok && outcome.error).toContain("edited after it was created")
    expect(await getScheduleItemById(second.item.id)).not.toBeNull()

    expect(
      mustFail(
        await createScheduleItemLogged(ctx, { kind: "event", title: " ", dateStr: "2043-05-03" }),
      ).code,
    ).toBe("invalid")
  })

  test("update event: undo restores the changed fields and attendees", async () => {
    const person = await createPerson({ name: `Attendee ${RUN}` })
    personIds.push(person.id)
    const created = mustOk(
      await createScheduleItemLogged(ctx, {
        kind: "event",
        title: `Review ${RUN}`,
        dateStr: "2043-06-10",
        startTime: "09:00",
        location: "Room A",
        color: 2,
      }),
    )
    scheduleIds.push(created.item.id)

    const updated = mustOk(
      await updateScheduleItemLogged(ctx, created.item.id, {
        dateStr: "2043-06-12",
        startTime: "14:30",
        personIds: [person.id],
      }),
    )
    expect([...updated.changed].sort()).toEqual(["dateStr", "personIds", "startTime"])
    expect(updated.item.attendees.map((a) => a.id)).toEqual([person.id])

    // The owner changes a different field: the undo still applies.
    await updateScheduleItem(created.item.id, { location: "Room B" })
    expect(await undoAction(updated.actionId)).toEqual({ ok: true })
    const restored = await getScheduleItemById(created.item.id)
    expect(restored).toMatchObject({
      dateStr: "2043-06-10",
      startTime: "09:00",
      location: "Room B",
      color: 2,
      attendees: [],
    })

    // The owner changes the same field: the undo refuses.
    const moved = mustOk(
      await updateScheduleItemLogged(ctx, created.item.id, { dateStr: "2043-06-20" }),
    )
    await updateScheduleItem(created.item.id, { dateStr: "2043-06-25" })
    const outcome = await undoAction(moved.actionId)
    expect(outcome.ok).toBe(false)
    expect(!outcome.ok && outcome.error).toContain("dateStr changed after this action")
    expect((await getScheduleItemById(created.item.id))?.dateStr).toBe("2043-06-25")

    expect(
      mustFail(await updateScheduleItemLogged(ctx, created.item.id, { dateStr: "2043-06-25" }))
        .code,
    ).toBe("unchanged")
  })

  test("delete event: undo recreates the full row with the same id and attendees", async () => {
    const person = await createPerson({ name: `Guest ${RUN}` })
    personIds.push(person.id)
    const created = mustOk(
      await createScheduleItemLogged(ctx, {
        kind: "event",
        title: `Anniversary ${RUN}`,
        dateStr: "2043-08-15",
        endDateStr: "2043-08-16",
        recurrence: "yearly_lunar",
        originYear: 2019,
        location: "Home",
        agenda: "Dinner",
        reminderDays: [14, 3],
        color: 5,
        personIds: [person.id],
      }),
    )
    scheduleIds.push(created.item.id)
    const before = await getScheduleItemById(created.item.id)
    expect(before?.lunarMonth).not.toBeNull()

    const deleted = mustOk(await deleteScheduleItemLogged(ctx, created.item.id))
    expect(await getScheduleItemById(created.item.id)).toBeNull()

    expect(await undoAction(deleted.actionId)).toEqual({ ok: true })
    const restored = await getScheduleItemById(created.item.id)
    expect(restored).toEqual(before)
    expect(await undoAction(deleted.actionId)).toEqual({ ok: true })

    expect(
      mustFail(await deleteScheduleItemLogged(ctx, "00000000-0000-4000-8000-000000000000")).code,
    ).toBe("not_found")
  })
})

describe("logged goal and people operations (db)", () => {
  test("goal check-in: undo removes it and restores progress, unless a later one exists", async () => {
    const goal = await createGoal({
      title: `Read 12 books ${RUN}`,
      horizon: "year",
      periodKey: "2043",
      currentValue: 3,
      targetValue: 12,
      unit: " books",
    })
    goalIds.push(goal.id)

    const checkin = mustOk(
      await recordGoalCheckinLogged(ctx, {
        goalId: goal.id,
        currentValue: 5,
        status: "at_risk",
        note: "slow month",
      }),
    )
    expect(checkin.goal).toMatchObject({ currentValue: 5, status: "at_risk" })
    expect(await undoAction(checkin.actionId)).toEqual({ ok: true })
    const restored = await getGoalById(goal.id)
    expect(restored).toMatchObject({ currentValue: 3, status: "on_track" })
    expect(restored?.recentCheckins.some((c) => c.id === checkin.checkinId)).toBe(false)
    expect(await undoAction(checkin.actionId)).toEqual({ ok: true })

    const second = mustOk(await recordGoalCheckinLogged(ctx, { goalId: goal.id, currentValue: 6 }))
    await new Promise((resolve) => setTimeout(resolve, 5))
    await recordGoalCheckin({ goalId: goal.id, periodKey: "2043", currentValue: 8 })
    const outcome = await undoAction(second.actionId)
    expect(outcome.ok).toBe(false)
    expect(!outcome.ok && outcome.error).toContain("later check-in")
    expect((await getGoalById(goal.id))?.currentValue).toBe(8)

    expect(
      mustFail(
        await recordGoalCheckinLogged(ctx, { goalId: "00000000-0000-4000-8000-000000000000" }),
      ).code,
    ).toBe("not_found")
  })

  test("mark contacted: undo restores the earlier date, unless contact was logged again", async () => {
    const earlier = new Date("2040-01-05T03:00:00Z")
    const person = await createPerson({ name: `Friend ${RUN}`, lastContactedAt: earlier })
    personIds.push(person.id)

    const marked = mustOk(
      await markPersonContactedLogged(ctx, {
        personId: person.id,
        at: new Date("2043-02-01T10:00:00Z"),
      }),
    )
    expect(new Date(marked.person.lastContactedAt ?? 0).toISOString()).toBe(
      "2043-02-01T10:00:00.000Z",
    )
    expect(await undoAction(marked.actionId)).toEqual({ ok: true })
    expect(new Date((await getPersonById(person.id))?.lastContactedAt ?? 0).getTime()).toBe(
      earlier.getTime(),
    )

    const again = mustOk(await markPersonContactedLogged(ctx, { personId: person.id }))
    await touchPersonLastContacted(person.id, new Date("2044-01-01T00:00:00Z"))
    const outcome = await undoAction(again.actionId)
    expect(outcome.ok).toBe(false)
    expect(!outcome.ok && outcome.error).toContain("logged again later")

    // Someone never contacted before goes back to "never".
    const stranger = await createPerson({ name: `Stranger ${RUN}` })
    personIds.push(stranger.id)
    const first = mustOk(await markPersonContactedLogged(ctx, { personId: stranger.id }))
    expect(await undoAction(first.actionId)).toEqual({ ok: true })
    expect((await getPersonById(stranger.id))?.lastContactedAt).toBeNull()
  })
})

describe("action log (db)", () => {
  test("lists newest first with a total, filters by source, and hides snapshots in summaries", async () => {
    const source = `${RUN}-list`
    for (const n of [1, 2, 3]) {
      await recordAction({
        source,
        tool: "noop",
        summary: `Action ${n}`,
        entityType: "test",
        entityId: String(n),
        before: { n },
        undo: { op: "test.noop" },
      })
      await new Promise((resolve) => setTimeout(resolve, 3))
    }
    const page = await listActions({ limit: 2, offset: 0, source })
    expect(page.total).toBe(3)
    expect(page.items.map((a) => a.summary)).toEqual(["Action 3", "Action 2"])
    const rest = await listActions({ limit: 2, offset: 2, source })
    expect(rest.items.map((a) => a.summary)).toEqual(["Action 1"])

    const summary = toActionSummary(page.items[0]) as Record<string, unknown>
    expect("before" in summary || "after" in summary || "undo" in summary).toBe(false)
    expect(summary.summary).toBe("Action 3")
  })

  test("an unknown undo op, a bad id and a missing action are refused cleanly", async () => {
    const action = await recordAction({
      source: `${RUN}-list`,
      tool: "noop",
      summary: "No handler",
      entityType: "test",
      undo: { op: "test.unknown-op" },
    })
    const outcome = await undoAction(action.id)
    expect(outcome.ok).toBe(false)
    expect(await status(action.id)).toBe("undo_failed")
    expect((await undoAction("nope")).ok).toBe(false)
    expect((await undoAction("00000000-0000-4000-8000-000000000000")).ok).toBe(false)
    await expect(
      recordAction({ source: RUN, tool: "x", summary: "x", entityType: "x", undo: {} as never }),
    ).rejects.toThrow()
  })

  test("concurrent undo calls run the inverse once", async () => {
    const memo = await note("Concurrent")
    const pinned = mustOk(await updateNoteLogged(ctx, memo.id, { isPinned: true }))
    const outcomes = await Promise.all([1, 2, 3, 4].map(() => undoAction(pinned.actionId)))
    expect(outcomes.every((outcome) => outcome.ok)).toBe(true)
    expect((await getMemoById(memo.id))?.isPinned).toBe(false)
    const [row] = await db
      .select()
      .from(assistantActions)
      .where(eq(assistantActions.id, pinned.actionId))
    expect(row.status).toBe("undone")
  })
})
