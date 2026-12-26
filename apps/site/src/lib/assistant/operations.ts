/**
 * Logged write operations. Every automated writer (assistant tools, inbox
 * triage, automations, Telegram commands that act on existing data) changes
 * notes, tasks, schedule items, goals and people through these wrappers and
 * nothing else. Each one:
 *
 * 1. refuses to touch a note in a locked Space,
 * 2. performs the change with the same model function the UI uses,
 * 3. records it in the action log together with its inverse, and rolls the
 *    change back if it cannot be logged.
 *
 * The matching undo handlers are at the bottom (`coreUndoHandlers`). An undo
 * restores only the fields the action changed, and refuses when one of those
 * fields was changed again afterwards.
 */
import { db } from "@anh-pw/db"
import {
  goalCheckins,
  goals,
  memos,
  people,
  scheduleItemPeople,
  scheduleItems,
} from "@anh-pw/db/schema"
import { desc, eq, inArray } from "drizzle-orm"
import { type GoalStatus, type GoalSummaryDto, isGoalStatus } from "../goals/goalHelpers"
import { deriveMemoTitleAndDescription, extractPersonMentionIds } from "../knowledge/refs"
import { getGoalById, recordGoalCheckin } from "../models/goals"
import { indexMemoEmbeddings } from "../models/knowledgeEmbeddings"
import { syncIncomingTargetMetadata, syncOutgoingKnowledgeLinks } from "../models/knowledgeLinks"
import {
  createMemo,
  deleteMemoWithOutcome,
  ensureSpaceRegistered,
  getMemoById,
  type MemoItem,
  type MemoMetadata,
  restoreMemo,
  toggleMemoTask,
  updateMemo,
} from "../models/memos"
import {
  createScheduleItem,
  deleteScheduleItem,
  getPersonById,
  getScheduleItemById,
  syncMemoPersonLinks,
  touchPersonLastContacted,
  type UpsertScheduleItemInput,
  updateScheduleItem,
} from "../models/relationships"
import { isLockedSpace } from "../notes/privateScope"
import { extractMemoTasks } from "../notes/taskList"
import type { PersonSummaryDto, ScheduleItemDto } from "../relationships/peopleHelpers"
import {
  type AssistantActionUndo,
  PURGED_NOTE_OP,
  type RecordActionInput,
  recordAction,
  type UndoHandler,
  type UndoOutcome,
} from "./actionLog"

// ─── Shared types ────────────────────────────────────────────────────────────

export interface ActionContext {
  /** Who is writing: "assistant", "automation", "inbox", "telegram"… Stored with the action. */
  source: string
  conversationId?: string | null
  /** Overrides the generated one-line summary. */
  summary?: string
}

export type OperationFailureCode =
  | "not_found"
  | "locked_space"
  | "invalid"
  | "unchanged"
  | "log_failed"
  | "failed"

export type OperationResult<T> =
  | ({ ok: true; actionId: string } & T)
  | { ok: false; code: OperationFailureCode; error: string }

function fail(
  code: OperationFailureCode,
  error: string,
): { ok: false; code: OperationFailureCode; error: string } {
  return { ok: false, code, error }
}

const LOCKED_MESSAGE = "That note is in a locked Space, which automated features may not touch."

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/** Order-insensitive comparison of JSON-like values; `undefined` and a missing key are equal. */
export function jsonEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (a === undefined || b === undefined) return (a ?? null) === (b ?? null)
  if (a === null || b === null) return false
  if (typeof a !== "object" || typeof b !== "object") return false
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false
    return a.every((value, index) => jsonEqual(value, b[index]))
  }
  const left = a as Record<string, unknown>
  const right = b as Record<string, unknown>
  const keys = new Set([...Object.keys(left), ...Object.keys(right)])
  for (const key of keys) {
    if (!jsonEqual(left[key], right[key])) return false
  }
  return true
}

function clone<T>(value: T): T {
  return value === undefined ? value : (JSON.parse(JSON.stringify(value)) as T)
}

function quote(title: string): string {
  const clean = title.replace(/\s+/g, " ").trim()
  return clean ? `“${clean.length > 80 ? `${clean.slice(0, 79)}…` : clean}”` : "an untitled note"
}

function memoTitle(content: string): string {
  return quote(deriveMemoTitleAndDescription(content).title)
}

/**
 * Records the action. When that fails the change is rolled back, so nothing an
 * automated writer did can exist without a log entry.
 */
async function logOrRollback<T extends object>(
  ctx: ActionContext,
  entry: Omit<RecordActionInput, "source" | "conversationId">,
  payload: T,
  rollback: () => Promise<unknown>,
): Promise<OperationResult<T>> {
  try {
    const action = await recordAction({
      ...entry,
      summary: ctx.summary?.trim() || entry.summary,
      source: ctx.source,
      conversationId: ctx.conversationId ?? null,
    })
    return { ok: true, actionId: action.id, ...payload }
  } catch (error) {
    console.error(`[Operations] could not log ${entry.tool}; rolling back:`, error)
    await rollback().catch((rollbackError) => {
      console.error(`[Operations] rollback of ${entry.tool} failed:`, rollbackError)
    })
    return fail("log_failed", "The change could not be recorded, so it was not kept.")
  }
}

// ─── Notes ───────────────────────────────────────────────────────────────────

const MEMO_FIELDS = ["content", "space", "metadata", "isPinned", "isArchived"] as const
type MemoField = (typeof MEMO_FIELDS)[number]

const MEMO_FIELD_LABELS: Record<MemoField, string> = {
  content: "text",
  space: "Space",
  metadata: "properties",
  isPinned: "pin",
  isArchived: "archive state",
}

interface MemoSnapshot {
  content: string
  space: string | null
  metadata: Record<string, unknown> | null
  isPinned: boolean
  isArchived: boolean
}

function snapshotMemo(memo: MemoItem): MemoSnapshot {
  return {
    content: memo.content,
    space: memo.space ?? null,
    metadata: clone((memo.metadata ?? null) as Record<string, unknown> | null),
    isPinned: memo.isPinned,
    isArchived: memo.isArchived,
  }
}

/** Links, mentions and embeddings derived from a note's text, as `updateMemo` keeps them. */
async function resyncMemoDerivedData(memo: MemoItem): Promise<void> {
  const derived = deriveMemoTitleAndDescription(memo.content)
  await Promise.all([
    syncOutgoingKnowledgeLinks("memo", memo.id, [memo.content]),
    syncMemoPersonLinks(memo.id, extractPersonMentionIds(memo.content)),
    syncIncomingTargetMetadata("memo", memo.id, {
      title: derived.title,
      description: derived.description,
      isRemoved: Boolean(memo.deletedAt),
    }),
  ]).catch((error) => {
    console.error("[Operations] could not re-sync note links after a restore:", error)
  })
  void indexMemoEmbeddings(memo.id).catch(() => {})
}

/** Writes exact earlier values back, bypassing the merge rules of `updateMemo`. */
async function restoreMemoFields(
  memoId: string,
  snapshot: Partial<MemoSnapshot>,
  fields: readonly MemoField[],
): Promise<MemoItem | null> {
  const patch: Partial<typeof memos.$inferInsert> = { updatedAt: new Date() }
  for (const field of fields) {
    if (field === "content") patch.content = snapshot.content ?? ""
    else if (field === "space") patch.space = await ensureSpaceRegistered(snapshot.space ?? null)
    else if (field === "metadata")
      patch.metadata = (snapshot.metadata ?? null) as MemoMetadata | null
    else if (field === "isPinned") patch.isPinned = Boolean(snapshot.isPinned)
    else if (field === "isArchived") patch.isArchived = Boolean(snapshot.isArchived)
  }
  const [row] = await db.update(memos).set(patch).where(eq(memos.id, memoId)).returning()
  if (row && fields.includes("content")) await resyncMemoDerivedData(row)
  return row ?? null
}

type MemoGate =
  | { ok: true; memo: MemoItem }
  | { ok: false; code: OperationFailureCode; error: string }

/** Loads a note an automated writer may change: it exists, is not in the trash, is not locked. */
async function loadWritableMemo(memoId: string): Promise<MemoGate> {
  const memo = await getMemoById(memoId)
  if (!memo) return fail("not_found", "That note does not exist.")
  if (await isLockedSpace(memo.space)) return fail("locked_space", LOCKED_MESSAGE)
  if (memo.deletedAt) return fail("invalid", "That note is in the trash.")
  return { ok: true, memo }
}

export interface CreateNoteInput {
  /** See `createMemo`: set for notes written offline. */
  id?: string
  createdAt?: Date
  content: string
  space?: string | null
  metadata?: MemoMetadata
  isPinned?: boolean
  /** People to link the note to. */
  personIds?: string[]
}

/** Creates a private note. Automated writers can never create a public one. */
export async function createNoteLogged(
  ctx: ActionContext,
  input: CreateNoteInput,
): Promise<OperationResult<{ memo: MemoItem }>> {
  try {
    if (!input.content?.trim()) return fail("invalid", "A note needs some text.")
    if (input.space && (await isLockedSpace(input.space))) {
      return fail("locked_space", "Automated features may not add notes to a locked Space.")
    }
    const memo = await createMemo({
      id: input.id,
      createdAt: input.createdAt,
      content: input.content,
      visibility: "private",
      space: input.space ?? null,
      isPinned: input.isPinned ?? false,
      metadata: input.metadata,
      personIds: input.personIds,
    })
    return await logOrRollback(
      ctx,
      {
        tool: "create_note",
        summary: `Created note ${memoTitle(memo.content)}${memo.space ? ` in ${memo.space}` : ""}`,
        entityType: "memo",
        entityId: memo.id,
        before: null,
        after: { ...snapshotMemo(memo) },
        undo: { op: "memo.trash", memoId: memo.id, expectContent: memo.content },
      },
      { memo },
      () => deleteMemoWithOutcome(memo.id, { permanent: true }),
    )
  } catch (error) {
    return fail("failed", errorMessage(error))
  }
}

export interface UpdateNoteInput {
  content?: string
  /** `null` removes the note from its Space. */
  space?: string | null
  /** Merged into the existing metadata the way the editor does it. */
  metadata?: MemoMetadata
  /** Shorthand for `metadata.tags`. Hashtags in the text are always kept. */
  tags?: string[]
  isPinned?: boolean
  isArchived?: boolean
}

/** Changes a note's text, Space, tags/metadata, pin or archive state. */
export async function updateNoteLogged(
  ctx: ActionContext,
  memoId: string,
  patch: UpdateNoteInput,
): Promise<OperationResult<{ memo: MemoItem; changed: MemoField[] }>> {
  try {
    const gate = await loadWritableMemo(memoId)
    if (!gate.ok) return gate
    if (patch.space && (await isLockedSpace(patch.space))) {
      return fail("locked_space", "Automated features may not move notes into a locked Space.")
    }

    const before = snapshotMemo(gate.memo)
    const metadata: MemoMetadata | undefined =
      patch.tags !== undefined ? { ...(patch.metadata ?? {}), tags: patch.tags } : patch.metadata
    const updated = await updateMemo(memoId, {
      content: patch.content,
      space: patch.space,
      metadata,
      isPinned: patch.isPinned,
      isArchived: patch.isArchived,
    })
    if (!updated) return fail("not_found", "That note does not exist.")

    const after = snapshotMemo(updated)
    const changed = MEMO_FIELDS.filter((field) => !jsonEqual(before[field], after[field]))
    if (changed.length === 0) return fail("unchanged", "The note already looks like that.")

    const pick = (snapshot: MemoSnapshot) =>
      Object.fromEntries(changed.map((field) => [field, snapshot[field]]))
    return await logOrRollback(
      ctx,
      {
        tool: "update_note",
        summary: `Updated ${memoTitle(updated.content)}: ${changed.map((f) => MEMO_FIELD_LABELS[f]).join(", ")}`,
        entityType: "memo",
        entityId: memoId,
        before: pick(before),
        after: pick(after),
        undo: { op: "memo.restore", memoId, fields: changed },
      },
      { memo: updated, changed },
      () => restoreMemoFields(memoId, before, changed),
    )
  } catch (error) {
    return fail("failed", errorMessage(error))
  }
}

/** Moves a note to the trash (never deletes it permanently). */
export async function trashNoteLogged(
  ctx: ActionContext,
  memoId: string,
): Promise<OperationResult<{ memo: MemoItem }>> {
  try {
    const gate = await loadWritableMemo(memoId)
    if (!gate.ok) return gate
    const outcome = await deleteMemoWithOutcome(memoId)
    if (!outcome.deleted || !outcome.softDeleted || !outcome.memo) {
      return fail("failed", "The note could not be moved to the trash.")
    }
    return await logOrRollback(
      ctx,
      {
        tool: "trash_note",
        summary: `Moved ${memoTitle(gate.memo.content)} to the trash`,
        entityType: "memo",
        entityId: memoId,
        before: { deleted: false },
        after: { deleted: true },
        undo: { op: "memo.untrash", memoId },
      },
      { memo: outcome.memo },
      () => restoreMemo(memoId),
    )
  } catch (error) {
    return fail("failed", errorMessage(error))
  }
}

export interface ToggleTaskInput {
  memoId: string
  /** Position of a checklist line (`- [ ]`) in the note. Omit to set the note's own task status. */
  taskIndex?: number
  completed: boolean
}

/** Ticks or unticks a checklist line, or marks a task note done / to do. */
export async function toggleTaskLogged(
  ctx: ActionContext,
  input: ToggleTaskInput,
): Promise<OperationResult<{ memo: MemoItem }>> {
  try {
    const gate = await loadWritableMemo(input.memoId)
    if (!gate.ok) return gate
    const memo = gate.memo
    const verb = input.completed ? "Completed" : "Reopened"

    if (typeof input.taskIndex === "number") {
      const task = extractMemoTasks(memo.content).find((item) => item.index === input.taskIndex)
      if (!task) return fail("not_found", "That checklist item does not exist.")
      if (task.completed === input.completed) {
        return fail("unchanged", "That checklist item is already in that state.")
      }
      const updated = await toggleMemoTask(memo.id, task.index, input.completed)
      if (!updated) return fail("not_found", "That note does not exist.")
      return await logOrRollback(
        ctx,
        {
          tool: "toggle_task",
          summary: `${verb} ${quote(task.text)} in ${memoTitle(memo.content)}`,
          entityType: "memo",
          entityId: memo.id,
          before: { taskIndex: task.index, text: task.text, completed: task.completed },
          after: { taskIndex: task.index, text: task.text, completed: input.completed },
          undo: {
            op: "memo.checklist",
            memoId: memo.id,
            taskIndex: task.index,
            text: task.text,
            completed: task.completed,
          },
        },
        { memo: updated },
        () => toggleMemoTask(memo.id, task.index, task.completed),
      )
    }

    const beforeTask = clone((memo.metadata?.task ?? null) as Record<string, unknown> | null)
    const wasDone = beforeTask?.status === "done"
    if (wasDone === input.completed && beforeTask?.status) {
      return fail("unchanged", "That task is already in that state.")
    }
    const updated = await updateMemo(memo.id, {
      metadata: {
        task: {
          ...(memo.metadata?.task ?? {}),
          enabled: true,
          status: input.completed ? "done" : "todo",
          completedAt: input.completed ? new Date().toISOString() : null,
        },
      },
    })
    if (!updated) return fail("not_found", "That note does not exist.")
    const afterTask = clone((updated.metadata?.task ?? null) as Record<string, unknown> | null)
    return await logOrRollback(
      ctx,
      {
        tool: "toggle_task",
        summary: `${verb} task ${memoTitle(memo.content)}`,
        entityType: "memo",
        entityId: memo.id,
        before: { task: beforeTask },
        after: { task: afterTask },
        undo: { op: "memo.taskStatus", memoId: memo.id, restore: beforeTask, expect: afterTask },
      },
      { memo: updated },
      () => writeMemoTaskMeta(memo.id, beforeTask),
    )
  } catch (error) {
    return fail("failed", errorMessage(error))
  }
}

async function writeMemoTaskMeta(
  memoId: string,
  task: Record<string, unknown> | null,
): Promise<MemoItem | null> {
  const memo = await getMemoById(memoId)
  if (!memo) return null
  const metadata: Record<string, unknown> = { ...(memo.metadata ?? {}) }
  if (task) metadata.task = task
  else delete metadata.task
  const [row] = await db
    .update(memos)
    .set({ metadata: metadata as MemoMetadata, updatedAt: new Date() })
    .where(eq(memos.id, memoId))
    .returning()
  return row ?? null
}

// ─── Schedule items ──────────────────────────────────────────────────────────

/** What an automated writer may set. Follow-up notes and attendee side effects are left out on purpose. */
export type ScheduleItemWriteInput = Omit<
  UpsertScheduleItemInput,
  "followUpTaskMarkdown" | "followUpDueDate" | "touchAttendees"
>

const SCHEDULE_FIELDS = [
  "kind",
  "title",
  "mrStatus",
  "dateStr",
  "endDateStr",
  "startTime",
  "endTime",
  "recurrence",
  "lunarMonth",
  "lunarDay",
  "originYear",
  "location",
  "agenda",
  "outcome",
  "outcomeMemoId",
  "reminderDays",
  "color",
] as const
type ScheduleField = (typeof SCHEDULE_FIELDS)[number]
type ScheduleSnapshot = Pick<ScheduleItemDto, ScheduleField> & { personIds: string[] }

function snapshotScheduleItem(item: ScheduleItemDto): ScheduleSnapshot {
  const snapshot = { personIds: item.attendees.map((a) => a.id).sort() } as ScheduleSnapshot
  for (const field of SCHEDULE_FIELDS) {
    ;(snapshot as Record<string, unknown>)[field] = clone(item[field])
  }
  return snapshot
}

function scheduleLabel(item: { kind: string; title: string; dateStr: string }): string {
  return `${item.kind === "mr" ? "meeting" : "event"} ${quote(item.title)} on ${item.dateStr}`
}

export async function createScheduleItemLogged(
  ctx: ActionContext,
  input: ScheduleItemWriteInput,
): Promise<OperationResult<{ item: ScheduleItemDto }>> {
  try {
    const item = await createScheduleItem({ ...input, touchAttendees: false })
    return await logOrRollback(
      ctx,
      {
        tool: "create_schedule_item",
        summary: `Created ${scheduleLabel(item)}`,
        entityType: "schedule_item",
        entityId: item.id,
        before: null,
        after: { ...snapshotScheduleItem(item) },
        undo: { op: "schedule.delete", id: item.id, expectUpdatedAt: item.updatedAt },
      },
      { item },
      () => deleteScheduleItem(item.id),
    )
  } catch (error) {
    return fail("invalid", errorMessage(error))
  }
}

async function writeScheduleSnapshot(
  id: string,
  snapshot: Partial<ScheduleSnapshot>,
  fields: readonly (ScheduleField | "personIds")[],
): Promise<void> {
  const patch: Record<string, unknown> = { updatedAt: new Date() }
  for (const field of fields) {
    if (field !== "personIds") patch[field] = snapshot[field] ?? null
  }
  await db.transaction(async (tx) => {
    await tx
      .update(scheduleItems)
      .set(patch as Partial<typeof scheduleItems.$inferInsert>)
      .where(eq(scheduleItems.id, id))
    if (fields.includes("personIds")) {
      const wanted = snapshot.personIds ?? []
      const existing =
        wanted.length > 0
          ? await tx.select({ id: people.id }).from(people).where(inArray(people.id, wanted))
          : []
      await tx.delete(scheduleItemPeople).where(eq(scheduleItemPeople.scheduleItemId, id))
      if (existing.length > 0) {
        await tx
          .insert(scheduleItemPeople)
          .values(existing.map((person) => ({ scheduleItemId: id, personId: person.id })))
          .onConflictDoNothing()
      }
    }
  })
}

export async function updateScheduleItemLogged(
  ctx: ActionContext,
  id: string,
  patch: Partial<ScheduleItemWriteInput>,
): Promise<OperationResult<{ item: ScheduleItemDto; changed: string[] }>> {
  try {
    const existing = await getScheduleItemById(id)
    if (!existing) return fail("not_found", "That event does not exist.")
    const before = snapshotScheduleItem(existing)
    const item = await updateScheduleItem(id, { ...patch, touchAttendees: false })
    if (!item) return fail("not_found", "That event does not exist.")
    const after = snapshotScheduleItem(item)
    const changed = ([...SCHEDULE_FIELDS, "personIds"] as const).filter(
      (field) => !jsonEqual(before[field], after[field]),
    )
    if (changed.length === 0) return fail("unchanged", "The event already looks like that.")

    const pick = (snapshot: ScheduleSnapshot) =>
      Object.fromEntries(changed.map((field) => [field, snapshot[field]]))
    return await logOrRollback(
      ctx,
      {
        tool: "update_schedule_item",
        summary: `Updated ${scheduleLabel(item)}: ${changed.join(", ")}`,
        entityType: "schedule_item",
        entityId: id,
        before: pick(before),
        after: pick(after),
        undo: { op: "schedule.restore", id, fields: changed },
      },
      { item, changed: [...changed] },
      () => writeScheduleSnapshot(id, before, changed),
    )
  } catch (error) {
    return fail("invalid", errorMessage(error))
  }
}

/** The stored row with dates as text, so undo can put back exactly what was there. */
async function readScheduleRow(id: string) {
  const [row] = await db.select().from(scheduleItems).where(eq(scheduleItems.id, id)).limit(1)
  if (!row) return null
  const links = await db
    .select({ personId: scheduleItemPeople.personId })
    .from(scheduleItemPeople)
    .where(eq(scheduleItemPeople.scheduleItemId, id))
  return {
    row: { ...row, createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString() },
    personIds: links.map((link) => link.personId).sort(),
  }
}

async function recreateScheduleRow(
  row: Record<string, unknown>,
  personIds: readonly string[],
): Promise<void> {
  const outcomeMemoId = typeof row.outcomeMemoId === "string" ? row.outcomeMemoId : null
  const memoStillExists = outcomeMemoId ? Boolean(await getMemoById(outcomeMemoId)) : false
  await db.transaction(async (tx) => {
    await tx
      .insert(scheduleItems)
      .values({
        ...(row as typeof scheduleItems.$inferInsert),
        outcomeMemoId: memoStillExists ? outcomeMemoId : null,
        createdAt: new Date(String(row.createdAt)),
        updatedAt: new Date(String(row.updatedAt)),
      })
      .onConflictDoNothing()
    if (personIds.length > 0) {
      const existing = await tx
        .select({ id: people.id })
        .from(people)
        .where(inArray(people.id, [...personIds]))
      if (existing.length > 0) {
        await tx
          .insert(scheduleItemPeople)
          .values(
            existing.map((person) => ({ scheduleItemId: String(row.id), personId: person.id })),
          )
          .onConflictDoNothing()
      }
    }
  })
}

/** Deletes an event or meeting. The whole row is kept in the log so undo can recreate it. */
export async function deleteScheduleItemLogged(
  ctx: ActionContext,
  id: string,
): Promise<OperationResult<{ id: string }>> {
  try {
    const stored = await readScheduleRow(id)
    if (!stored) return fail("not_found", "That event does not exist.")
    if (!(await deleteScheduleItem(id))) return fail("not_found", "That event does not exist.")
    return await logOrRollback(
      ctx,
      {
        tool: "delete_schedule_item",
        summary: `Deleted ${scheduleLabel(stored.row)}`,
        entityType: "schedule_item",
        entityId: id,
        before: { ...stored.row, personIds: stored.personIds },
        after: null,
        undo: { op: "schedule.recreate", row: stored.row, personIds: stored.personIds },
      },
      { id },
      () => recreateScheduleRow(stored.row, stored.personIds),
    )
  } catch (error) {
    return fail("failed", errorMessage(error))
  }
}

// ─── Goals ───────────────────────────────────────────────────────────────────

export interface GoalCheckinInput {
  goalId: string
  status?: GoalStatus
  currentValue?: number
  note?: string
  /** Defaults to the goal's own period. */
  periodKey?: string
}

async function revertGoalCheckin(
  goalId: string,
  checkinId: string,
  restore: { status: GoalStatus; currentValue: number },
): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.delete(goalCheckins).where(eq(goalCheckins.id, checkinId))
    await tx
      .update(goals)
      .set({ status: restore.status, currentValue: restore.currentValue, updatedAt: new Date() })
      .where(eq(goals.id, goalId))
  })
}

export async function recordGoalCheckinLogged(
  ctx: ActionContext,
  input: GoalCheckinInput,
): Promise<OperationResult<{ goal: GoalSummaryDto; checkinId: string }>> {
  try {
    const existing = await getGoalById(input.goalId)
    if (!existing) return fail("not_found", "That goal does not exist.")
    if (input.status !== undefined && !isGoalStatus(input.status)) {
      return fail("invalid", "That is not a goal status.")
    }
    const before = { status: existing.status, currentValue: existing.currentValue }
    const result = await recordGoalCheckin({
      goalId: input.goalId,
      periodKey: input.periodKey ?? "",
      status: input.status,
      currentValue: input.currentValue,
      note: input.note,
    })
    if (!result) return fail("not_found", "That goal does not exist.")
    const after = { status: result.goal.status, currentValue: result.goal.currentValue }
    return await logOrRollback(
      ctx,
      {
        tool: "goal_checkin",
        summary: `Checked in on goal ${quote(existing.title)}: ${after.currentValue}${existing.unit} · ${after.status.replace("_", " ")}`,
        entityType: "goal",
        entityId: existing.id,
        before,
        after: { ...after, checkinId: result.checkin.id },
        undo: {
          op: "goal.checkin",
          goalId: existing.id,
          checkinId: result.checkin.id,
          restore: before,
          expect: after,
        },
      },
      { goal: result.goal, checkinId: result.checkin.id },
      () => revertGoalCheckin(existing.id, result.checkin.id, before),
    )
  } catch (error) {
    return fail("failed", errorMessage(error))
  }
}

// ─── People ──────────────────────────────────────────────────────────────────

async function writePersonLastContacted(personId: string, value: string | null): Promise<void> {
  await db
    .update(people)
    .set({ lastContactedAt: value ? new Date(value) : null, updatedAt: new Date() })
    .where(eq(people.id, personId))
}

/** Records that the owner was in touch with someone (now, or at `at`). */
export async function markPersonContactedLogged(
  ctx: ActionContext,
  input: { personId: string; at?: Date },
): Promise<OperationResult<{ person: PersonSummaryDto }>> {
  try {
    const existing = await getPersonById(input.personId)
    if (!existing) return fail("not_found", "That person does not exist.")
    const at = input.at ?? new Date()
    if (Number.isNaN(at.getTime())) return fail("invalid", "That is not a valid date.")
    const person = await touchPersonLastContacted(existing.id, at)
    if (!person) return fail("not_found", "That person does not exist.")
    const before = existing.lastContactedAt ?? null
    const after = person.lastContactedAt ?? null
    return await logOrRollback(
      ctx,
      {
        tool: "mark_person_contacted",
        summary: `Marked ${quote(existing.name)} as contacted`,
        entityType: "person",
        entityId: existing.id,
        before: { lastContactedAt: before },
        after: { lastContactedAt: after },
        undo: { op: "person.lastContacted", personId: existing.id, restore: before, expect: after },
      },
      { person },
      () => writePersonLastContacted(existing.id, before),
    )
  } catch (error) {
    return fail("failed", errorMessage(error))
  }
}

// ─── Undo handlers ───────────────────────────────────────────────────────────

const DONE: UndoOutcome = { ok: true }

function refuse(error: string): UndoOutcome {
  return { ok: false, error }
}

function text(undo: AssistantActionUndo, key: string): string {
  const value = undo[key]
  return typeof value === "string" ? value : ""
}

function sameInstant(a: unknown, b: unknown): boolean {
  if (!a || !b) return (a ?? null) === (b ?? null)
  return new Date(String(a)).getTime() === new Date(String(b)).getTime()
}

export const coreUndoHandlers: Record<string, UndoHandler> = {
  async [PURGED_NOTE_OP]() {
    return refuse(
      "The note was deleted permanently. What it said was removed from this log too, so the change cannot be undone.",
    )
  },

  /** Undo "create note": move it to the trash, unless it was edited since. */
  async "memo.trash"(undo) {
    const memo = await getMemoById(text(undo, "memoId"))
    if (!memo || memo.deletedAt) return DONE
    if (await isLockedSpace(memo.space)) return refuse(LOCKED_MESSAGE)
    if (memo.content !== undo.expectContent) {
      return refuse(
        "The note was edited after it was created, so it was left alone. Delete it yourself if you no longer want it.",
      )
    }
    const outcome = await deleteMemoWithOutcome(memo.id)
    return outcome.deleted ? DONE : refuse("The note could not be moved to the trash.")
  },

  /** Undo "trash note": take it out of the trash. */
  async "memo.untrash"(undo) {
    const memo = await getMemoById(text(undo, "memoId"))
    if (!memo) return refuse("The note was deleted permanently and cannot be restored.")
    if (!memo.deletedAt) return DONE
    if (await isLockedSpace(memo.space)) return refuse(LOCKED_MESSAGE)
    return (await restoreMemo(memo.id)) ? DONE : refuse("The note could not be restored.")
  },

  /** Undo "update note": put back the changed fields, unless one was changed again. */
  async "memo.restore"(undo, action) {
    const memo = await getMemoById(text(undo, "memoId"))
    if (!memo) return refuse("The note no longer exists.")
    if (memo.deletedAt) return refuse("The note is in the trash. Restore it first, then undo.")
    if (await isLockedSpace(memo.space)) return refuse(LOCKED_MESSAGE)

    const fields = (Array.isArray(undo.fields) ? undo.fields : []).filter(
      (field): field is MemoField => (MEMO_FIELDS as readonly string[]).includes(String(field)),
    )
    const before = (action.before ?? {}) as Partial<MemoSnapshot>
    const after = (action.after ?? {}) as Partial<MemoSnapshot>
    const current = snapshotMemo(memo)
    for (const field of fields) {
      if (!jsonEqual(current[field], after[field])) {
        return refuse(
          `The note's ${MEMO_FIELD_LABELS[field]} changed after this action, so undoing it would overwrite the newer version.`,
        )
      }
    }
    if (fields.includes("space") && before.space && (await isLockedSpace(before.space))) {
      return refuse("The note's earlier Space is now locked.")
    }
    return (await restoreMemoFields(memo.id, before, fields))
      ? DONE
      : refuse("The note could not be restored.")
  },

  /** Undo a checklist tick: set the same line back, wherever it moved to. */
  async "memo.checklist"(undo) {
    const memo = await getMemoById(text(undo, "memoId"))
    if (!memo) return refuse("The note no longer exists.")
    if (memo.deletedAt) return refuse("The note is in the trash. Restore it first, then undo.")
    if (await isLockedSpace(memo.space)) return refuse(LOCKED_MESSAGE)

    const wanted = text(undo, "text")
    const previous = Boolean(undo.completed)
    const tasks = extractMemoTasks(memo.content)
    let task = tasks.find((item) => item.index === undo.taskIndex && item.text === wanted)
    if (!task) {
      const matches = tasks.filter((item) => item.text === wanted)
      if (matches.length === 1) task = matches[0]
    }
    if (!task) {
      return refuse(
        "The checklist changed after this action, so the item could not be found again.",
      )
    }
    if (task.completed === previous) return DONE
    return (await toggleMemoTask(memo.id, task.index, previous))
      ? DONE
      : refuse("The item could not be changed.")
  },

  /** Undo a task-status change on a task note. */
  async "memo.taskStatus"(undo) {
    const memo = await getMemoById(text(undo, "memoId"))
    if (!memo) return refuse("The note no longer exists.")
    if (memo.deletedAt) return refuse("The note is in the trash. Restore it first, then undo.")
    if (await isLockedSpace(memo.space)) return refuse(LOCKED_MESSAGE)
    const restore = (undo.restore ?? null) as Record<string, unknown> | null
    const current = memo.metadata?.task ?? null
    if (jsonEqual(current, restore)) return DONE
    if (!jsonEqual(current, undo.expect ?? null)) {
      return refuse("The task was changed again after this action, so it was left as it is.")
    }
    return (await writeMemoTaskMeta(memo.id, restore))
      ? DONE
      : refuse("The task could not be changed.")
  },

  /** Undo "create event": delete it, unless it was edited since (events have no trash). */
  async "schedule.delete"(undo) {
    const item = await getScheduleItemById(text(undo, "id"))
    if (!item) return DONE
    if (!sameInstant(item.updatedAt, undo.expectUpdatedAt)) {
      return refuse(
        "The event was edited after it was created, so it was left alone. Delete it yourself if you no longer want it.",
      )
    }
    return (await deleteScheduleItem(item.id)) ? DONE : refuse("The event could not be deleted.")
  },

  /** Undo "update event": put back the changed fields, unless one was changed again. */
  async "schedule.restore"(undo, action) {
    const item = await getScheduleItemById(text(undo, "id"))
    if (!item) return refuse("The event no longer exists.")
    const allowed = new Set<string>([...SCHEDULE_FIELDS, "personIds"])
    const fields = (Array.isArray(undo.fields) ? undo.fields : []).filter(
      (field): field is ScheduleField | "personIds" => allowed.has(String(field)),
    )
    const before = (action.before ?? {}) as Partial<ScheduleSnapshot>
    const after = (action.after ?? {}) as Partial<ScheduleSnapshot>
    const current = snapshotScheduleItem(item)
    for (const field of fields) {
      if (!jsonEqual(current[field], after[field])) {
        return refuse(
          `The event's ${field === "personIds" ? "attendees" : field} changed after this action, so undoing it would overwrite the newer version.`,
        )
      }
    }
    await writeScheduleSnapshot(item.id, before, fields)
    return DONE
  },

  /** Undo "delete event": recreate the row that was removed. */
  async "schedule.recreate"(undo) {
    const row = (undo.row ?? null) as Record<string, unknown> | null
    if (!row || typeof row.id !== "string") return refuse("The deleted event was not recorded.")
    if (await getScheduleItemById(row.id)) return DONE
    const personIds = Array.isArray(undo.personIds)
      ? undo.personIds.filter((id): id is string => typeof id === "string")
      : []
    await recreateScheduleRow(row, personIds)
    return DONE
  },

  /** Undo a goal check-in: remove it and put the goal back, unless a later check-in exists. */
  async "goal.checkin"(undo) {
    const goalId = text(undo, "goalId")
    const checkinId = text(undo, "checkinId")
    const goal = await getGoalById(goalId)
    if (!goal) return refuse("The goal no longer exists.")
    const restore = undo.restore as { status: GoalStatus; currentValue: number }
    const expect = undo.expect as { status: GoalStatus; currentValue: number }

    const [latest] = await db
      .select({ id: goalCheckins.id })
      .from(goalCheckins)
      .where(eq(goalCheckins.goalId, goalId))
      .orderBy(desc(goalCheckins.createdAt), desc(goalCheckins.id))
      .limit(1)
    const [ours] = await db
      .select({ id: goalCheckins.id })
      .from(goalCheckins)
      .where(eq(goalCheckins.id, checkinId))
      .limit(1)
    if (!ours) {
      return goal.status === restore.status && goal.currentValue === restore.currentValue
        ? DONE
        : refuse("That check-in was already removed.")
    }
    if (latest && latest.id !== checkinId) {
      return refuse("A later check-in exists for this goal, so this one was left in place.")
    }
    if (goal.status !== expect.status || goal.currentValue !== expect.currentValue) {
      return refuse("The goal's progress changed after this check-in, so it was left as it is.")
    }
    await revertGoalCheckin(goalId, checkinId, restore)
    return DONE
  },

  /** Undo "mark contacted": put the earlier date back, unless contact was logged again. */
  async "person.lastContacted"(undo) {
    const person = await getPersonById(text(undo, "personId"))
    if (!person) return refuse("That person no longer exists.")
    const restore = typeof undo.restore === "string" ? undo.restore : null
    if (sameInstant(person.lastContactedAt, restore)) return DONE
    if (!sameInstant(person.lastContactedAt, undo.expect)) {
      return refuse(
        "Contact with this person was logged again later, so the date was left as it is.",
      )
    }
    await writePersonLastContacted(person.id, restore)
    return DONE
  },
}
