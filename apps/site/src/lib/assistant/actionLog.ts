/**
 * The action log: everything an automated writer changed, with what is needed
 * to undo it. Writers do not call `recordAction` directly for the built-in
 * entities; they use the logged wrappers in `./operations.ts`.
 */
import { db } from "@anh-pw/db"
import {
  type AssistantActionStatus,
  type AssistantActionUndo,
  assistantActions,
  memos,
} from "@anh-pw/db/schema"
import { and, count, desc, eq, inArray, ne, or, sql } from "drizzle-orm"

export type { AssistantActionStatus, AssistantActionUndo }

export interface RecordActionInput {
  /** Who made the change: "assistant", "automation", "inbox", "telegram"… */
  source: string
  conversationId?: string | null
  /** The tool or rule that ran, e.g. "create_note". */
  tool: string
  /** One line for the activity list. No private content beyond a title. */
  summary: string
  /** "memo" | "schedule_item" | "goal" | "person" | a feature's own type. */
  entityType: string
  entityId?: string | null
  before?: Record<string, unknown> | null
  after?: Record<string, unknown> | null
  /** The inverse. `op` selects the handler in `./undoRegistry.ts`. */
  undo: AssistantActionUndo
}

export interface ActionRecord {
  id: string
  source: string
  conversationId: string | null
  tool: string
  summary: string
  entityType: string
  entityId: string | null
  before: Record<string, unknown> | null
  after: Record<string, unknown> | null
  undo: AssistantActionUndo
  status: AssistantActionStatus
  undoError: string | null
  createdAt: string
  undoneAt: string | null
}

/** What the activity list shows: no snapshots, no inverse. */
export type ActionSummary = Omit<ActionRecord, "before" | "after" | "undo">

export type UndoOutcome = { ok: true } | { ok: false; error: string }

/** Performs the inverse of one action. Returns `{ ok: false, error }` to refuse. */
export type UndoHandler = (undo: AssistantActionUndo, action: ActionRecord) => Promise<UndoOutcome>

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function serialize(row: typeof assistantActions.$inferSelect): ActionRecord {
  return {
    id: row.id,
    source: row.source,
    conversationId: row.conversationId ?? null,
    tool: row.tool,
    summary: row.summary,
    entityType: row.entityType,
    entityId: row.entityId ?? null,
    before: row.before ?? null,
    after: row.after ?? null,
    undo: row.undo,
    status: row.status,
    undoError: row.undoError ?? null,
    createdAt: row.createdAt.toISOString(),
    undoneAt: row.undoneAt ? row.undoneAt.toISOString() : null,
  }
}

export function toActionSummary(action: ActionRecord): ActionSummary {
  const { before: _before, after: _after, undo: _undo, ...summary } = action
  return summary
}

export async function recordAction(input: RecordActionInput): Promise<ActionRecord> {
  if (!input.undo || typeof input.undo.op !== "string" || !input.undo.op) {
    throw new Error("recordAction needs an undo descriptor with an op.")
  }
  const conversationId =
    input.conversationId && UUID_RE.test(input.conversationId) ? input.conversationId : null
  const [row] = await db
    .insert(assistantActions)
    .values({
      source: input.source.trim().slice(0, 60) || "unknown",
      conversationId,
      tool: input.tool.trim().slice(0, 80) || "unknown",
      summary: input.summary.trim().slice(0, 300),
      entityType: input.entityType.trim().slice(0, 60),
      entityId: input.entityId ?? null,
      before: input.before ?? null,
      after: input.after ?? null,
      undo: input.undo,
    })
    .returning()
  return serialize(row)
}

/** `undo.op` of an action whose note is gone for good. Its handler only explains why. */
export const PURGED_NOTE_OP = "memo.purged"

/** Why such an action cannot be undone. Holds nothing of the note, so it may stay in the log. */
export const PURGED_NOTE_REFUSAL =
  "The note was deleted permanently. What it said was removed from this log too, so the change cannot be undone."

const PURGED_NOTE_VALUES = {
  summary: "Changed a note that was later deleted permanently",
  before: null,
  after: null,
  undo: { op: PURGED_NOTE_OP },
  // The reason an earlier undo failed can quote the note.
  undoError: null,
}

/** The same for entries whose note went before the log was cleaned with it. Daily housekeeping. */
export async function redactOrphanedNoteActions(): Promise<number> {
  const rows = await db
    .update(assistantActions)
    .set(PURGED_NOTE_VALUES)
    .where(
      and(
        eq(assistantActions.entityType, "memo"),
        or(
          sql`${assistantActions.undo}->>'op' <> ${PURGED_NOTE_OP}`,
          ne(assistantActions.undoError, PURGED_NOTE_REFUSAL),
        ),
        sql`not exists (select 1 from ${memos} where ${memos.id}::text = ${assistantActions.entityId})`,
      ),
    )
    .returning({ id: assistantActions.id })
  return rows.length
}

/**
 * Waits for undos of these notes' actions that are running and keeps new ones out
 * until the transaction ends. Take this before any lock on the notes themselves: an
 * undo holds its log row while it writes the note on another connection, a wait
 * Postgres cannot see, so the opposite order would hang both for good.
 */
export async function lockActionsOfNotes(
  memoIds: readonly string[],
  tx: Pick<typeof db, "select">,
): Promise<void> {
  if (memoIds.length === 0) return
  await tx
    .select({ id: assistantActions.id })
    .from(assistantActions)
    .where(
      and(
        eq(assistantActions.entityType, "memo"),
        inArray(assistantActions.entityId, [...memoIds]),
      ),
    )
    .orderBy(assistantActions.id)
    .for("update")
}

/**
 * A note was deleted permanently: its text must not live on in the log. The
 * entries stay (something did happen), without snapshots, title or inverse.
 * Pass the transaction that deletes the notes, so neither happens alone.
 */
export async function redactActionsOfDeletedNotes(
  memoIds: readonly string[],
  executor: Pick<typeof db, "update"> = db,
): Promise<void> {
  if (memoIds.length === 0) return
  await executor
    .update(assistantActions)
    .set(PURGED_NOTE_VALUES)
    .where(
      and(
        eq(assistantActions.entityType, "memo"),
        inArray(assistantActions.entityId, [...memoIds]),
      ),
    )
}

export async function getAction(id: string): Promise<ActionRecord | null> {
  if (!UUID_RE.test(id)) return null
  const rows = await db.select().from(assistantActions).where(eq(assistantActions.id, id)).limit(1)
  return rows[0] ? serialize(rows[0]) : null
}

/** Newest first. `total` counts every action that matches the filter. */
export async function listActions(options: {
  limit: number
  offset: number
  source?: string
}): Promise<{ items: ActionRecord[]; total: number }> {
  const limit = Math.min(100, Math.max(1, Math.round(options.limit)))
  const offset = Math.max(0, Math.round(options.offset))
  const where = options.source ? eq(assistantActions.source, options.source) : undefined
  const [rows, totals] = await Promise.all([
    db
      .select()
      .from(assistantActions)
      .where(where)
      .orderBy(desc(assistantActions.createdAt), desc(assistantActions.id))
      .limit(limit)
      .offset(offset),
    db.select({ value: count() }).from(assistantActions).where(where),
  ])
  return { items: rows.map(serialize), total: Number(totals[0]?.value ?? 0) }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/**
 * Undoes one logged action.
 *
 * - Idempotent: undoing an action that is already undone answers `{ ok: true }`.
 * - Refuses, with the reason, when the entity changed since the action in a way
 *   that would make the inverse overwrite newer work. The action is then marked
 *   `undo_failed` (it can be tried again later).
 * - Two concurrent calls cannot both run the inverse: the row is locked for the duration.
 */
export async function undoAction(id: string): Promise<UndoOutcome> {
  if (!UUID_RE.test(id)) return { ok: false, error: "That action does not exist." }
  // Imported lazily: the registry imports the operations, which import this file.
  const { UNDO_HANDLERS } = await import("./undoRegistry")

  try {
    return await db.transaction(async (tx) => {
      const [row] = await tx
        .select()
        .from(assistantActions)
        .where(eq(assistantActions.id, id))
        .for("update")
      if (!row) return { ok: false, error: "That action does not exist." } as UndoOutcome
      if (row.status === "undone") return { ok: true } as UndoOutcome

      const action = serialize(row)
      const handler = UNDO_HANDLERS[action.undo?.op ?? ""]
      let outcome: UndoOutcome
      if (!handler) {
        outcome = { ok: false, error: "This kind of change cannot be undone automatically." }
      } else {
        try {
          outcome = await handler(action.undo, action)
        } catch (error) {
          console.error(`[ActionLog] undo of ${id} (${action.undo.op}) threw:`, error)
          outcome = { ok: false, error: `Undo failed: ${errorMessage(error)}` }
        }
      }

      await tx
        .update(assistantActions)
        .set(
          outcome.ok
            ? { status: "undone", undoneAt: new Date(), undoError: null }
            : { status: "undo_failed", undoError: outcome.error.slice(0, 500) },
        )
        .where(and(eq(assistantActions.id, id)))
      if (outcome.ok && action.source === "automation") {
        // The rule must not make the same change again on the restored note.
        const { settleUndoneRun } = await import("../automations/undo")
        await settleUndoneRun(id).catch((error) => {
          console.error(`[ActionLog] could not settle the undone rule run of ${id}:`, error)
        })
      }
      return outcome
    })
  } catch (error) {
    console.error(`[ActionLog] undo of ${id} failed:`, error)
    return { ok: false, error: "Undo failed. Nothing was changed." }
  }
}
