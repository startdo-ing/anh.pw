/**
 * Assistant memory: facts and preferences the owner approved. They are put in
 * the assistant's context when `settings.ai.memoryEnabled` is on.
 *
 * Two kinds of writers:
 * - the owner, in settings (`createMemory`, `updateMemory`, `deleteMemory`),
 * - the assistant's `remember` / `forget` tools (`rememberLogged`,
 *   `forgetLogged`), which go through the action log and can be undone.
 */
import { db } from "@anh-pw/db"
import { assistantMemories } from "@anh-pw/db/schema"
import { asc, count, eq } from "drizzle-orm"
import { recordAction, type UndoHandler } from "./actionLog"
import type { ActionContext, OperationResult } from "./operations"
import { isUuid } from "./store"
import { singleLine } from "./text"
import { ASSISTANT_LIMITS, type MemoryDto } from "./types"

function serialize(row: typeof assistantMemories.$inferSelect): MemoryDto {
  return {
    id: row.id,
    text: row.text,
    enabled: row.enabled,
    sourceConversationId: row.sourceConversationId ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

/** One paragraph, no control characters, capped. Empty when nothing usable is left. */
export function cleanMemoryText(raw: unknown): string {
  return typeof raw === "string" ? singleLine(raw, ASSISTANT_LIMITS.maxMemoryChars) : ""
}

/** Oldest first, so the order in the prompt and in settings is stable. */
export async function listMemories(options: { enabledOnly?: boolean } = {}): Promise<MemoryDto[]> {
  const rows = await db
    .select()
    .from(assistantMemories)
    .where(options.enabledOnly ? eq(assistantMemories.enabled, true) : undefined)
    .orderBy(asc(assistantMemories.createdAt), asc(assistantMemories.id))
    .limit(ASSISTANT_LIMITS.maxMemories * 2)
  return rows.map(serialize)
}

export async function countMemories(): Promise<number> {
  const rows = await db.select({ value: count() }).from(assistantMemories)
  return Number(rows[0]?.value ?? 0)
}

export async function getMemory(id: string): Promise<MemoryDto | null> {
  if (!isUuid(id)) return null
  const rows = await db
    .select()
    .from(assistantMemories)
    .where(eq(assistantMemories.id, id))
    .limit(1)
  return rows[0] ? serialize(rows[0]) : null
}

export type MemoryWriteResult =
  | { ok: true; memory: MemoryDto }
  | { ok: false; code: "invalid" | "full" | "duplicate" | "not_found"; error: string }

async function checkNewText(
  text: string,
  ignoreId?: string,
): Promise<{ ok: true } | Extract<MemoryWriteResult, { ok: false }>> {
  if (!text) return { ok: false, code: "invalid", error: "A memory needs some text." }
  const existing = await listMemories()
  const others = existing.filter((memory) => memory.id !== ignoreId)
  if (others.some((memory) => memory.text.toLowerCase() === text.toLowerCase())) {
    return { ok: false, code: "duplicate", error: "That is already remembered." }
  }
  if (!ignoreId && others.length >= ASSISTANT_LIMITS.maxMemories) {
    return {
      ok: false,
      code: "full",
      error: `Memory holds at most ${ASSISTANT_LIMITS.maxMemories} items. Remove one first.`,
    }
  }
  return { ok: true }
}

export async function createMemory(input: {
  text: string
  sourceConversationId?: string | null
}): Promise<MemoryWriteResult> {
  const text = cleanMemoryText(input.text)
  const check = await checkNewText(text)
  if (!check.ok) return check
  const [row] = await db
    .insert(assistantMemories)
    .values({
      text,
      sourceConversationId: isUuid(input.sourceConversationId) ? input.sourceConversationId : null,
    })
    .returning()
  return { ok: true, memory: serialize(row) }
}

export async function updateMemory(
  id: string,
  patch: { text?: string; enabled?: boolean },
): Promise<MemoryWriteResult> {
  const existing = await getMemory(id)
  if (!existing) return { ok: false, code: "not_found", error: "That memory does not exist." }
  const next: Partial<typeof assistantMemories.$inferInsert> = { updatedAt: new Date() }
  if (patch.text !== undefined) {
    const text = cleanMemoryText(patch.text)
    const check = await checkNewText(text, id)
    if (!check.ok) return check
    next.text = text
  }
  if (patch.enabled !== undefined) next.enabled = Boolean(patch.enabled)
  const [row] = await db
    .update(assistantMemories)
    .set(next)
    .where(eq(assistantMemories.id, id))
    .returning()
  return row
    ? { ok: true, memory: serialize(row) }
    : { ok: false, code: "not_found", error: "That memory does not exist." }
}

export async function deleteMemory(id: string): Promise<boolean> {
  if (!isUuid(id)) return false
  const rows = await db
    .delete(assistantMemories)
    .where(eq(assistantMemories.id, id))
    .returning({ id: assistantMemories.id })
  return rows.length > 0
}

/** Finds a memory by its id or by the short id the assistant sees in its prompt. */
export async function findMemoryByRef(ref: string): Promise<MemoryDto | null> {
  const clean = ref.trim().toLowerCase().replace(/^m:/, "")
  if (!/^[0-9a-f-]{6,36}$/.test(clean)) return null
  if (isUuid(clean)) return getMemory(clean)
  const matches = (await listMemories()).filter((memory) => memory.id.startsWith(clean))
  return matches.length === 1 ? matches[0] : null
}

// ─── Logged writes (the assistant's tools) ───────────────────────────────────

function quote(text: string): string {
  return `“${text.length > 80 ? `${text.slice(0, 79)}…` : text}”`
}

function failure(
  code: "not_found" | "invalid" | "unchanged" | "log_failed" | "failed",
  error: string,
) {
  return { ok: false as const, code, error }
}

/** Stores a memory and logs it. A memory that cannot be logged is not kept. */
export async function rememberLogged(
  ctx: ActionContext,
  input: { text: string },
): Promise<OperationResult<{ memory: MemoryDto }>> {
  try {
    const created = await createMemory({
      text: input.text,
      sourceConversationId: ctx.conversationId ?? null,
    })
    if (!created.ok) {
      return failure(created.code === "duplicate" ? "unchanged" : "invalid", created.error)
    }
    const memory = created.memory
    try {
      const action = await recordAction({
        source: ctx.source,
        conversationId: ctx.conversationId ?? null,
        tool: "remember",
        summary: ctx.summary?.trim() || `Remembered ${quote(memory.text)}`,
        entityType: "assistant_memory",
        entityId: memory.id,
        before: null,
        after: { text: memory.text },
        undo: { op: "assistantMemory.delete", memoryId: memory.id, expectText: memory.text },
      })
      return { ok: true, actionId: action.id, memory }
    } catch (error) {
      console.error("[Assistant] could not log remember; rolling back:", error)
      await deleteMemory(memory.id).catch(() => {})
      return failure("log_failed", "The change could not be recorded, so it was not kept.")
    }
  } catch (error) {
    return failure("failed", error instanceof Error ? error.message : String(error))
  }
}

async function recreateMemory(row: Record<string, unknown>): Promise<void> {
  await db
    .insert(assistantMemories)
    .values({
      id: String(row.id),
      text: cleanMemoryText(row.text),
      enabled: row.enabled !== false,
      // The conversation may be gone; the link is not worth failing a restore for.
      sourceConversationId: null,
      createdAt: new Date(String(row.createdAt)),
      updatedAt: new Date(),
    })
    .onConflictDoNothing()
}

/** Removes a memory and logs it with what is needed to put it back. */
export async function forgetLogged(
  ctx: ActionContext,
  input: { memoryId: string },
): Promise<OperationResult<{ memory: MemoryDto }>> {
  try {
    const memory = await getMemory(input.memoryId)
    if (!memory) return failure("not_found", "That memory does not exist.")
    if (!(await deleteMemory(memory.id))) {
      return failure("not_found", "That memory does not exist.")
    }
    const row = {
      id: memory.id,
      text: memory.text,
      enabled: memory.enabled,
      createdAt: memory.createdAt,
    }
    try {
      const action = await recordAction({
        source: ctx.source,
        conversationId: ctx.conversationId ?? null,
        tool: "forget",
        summary: ctx.summary?.trim() || `Forgot ${quote(memory.text)}`,
        entityType: "assistant_memory",
        entityId: memory.id,
        before: { text: memory.text },
        after: null,
        undo: { op: "assistantMemory.recreate", row },
      })
      return { ok: true, actionId: action.id, memory }
    } catch (error) {
      console.error("[Assistant] could not log forget; rolling back:", error)
      await recreateMemory(row).catch(() => {})
      return failure("log_failed", "The change could not be recorded, so it was not kept.")
    }
  } catch (error) {
    return failure("failed", error instanceof Error ? error.message : String(error))
  }
}

export const assistantUndoHandlers: Record<string, UndoHandler> = {
  /** Undo "remember": remove the memory, unless the owner reworded it since. */
  async "assistantMemory.delete"(undo) {
    const memory = await getMemory(String(undo.memoryId ?? ""))
    if (!memory) return { ok: true }
    if (memory.text !== undo.expectText) {
      return {
        ok: false,
        error:
          "The memory was edited after it was saved, so it was left alone. Remove it in settings if you no longer want it.",
      }
    }
    await deleteMemory(memory.id)
    return { ok: true }
  },

  /** Undo "forget": put the memory back. */
  async "assistantMemory.recreate"(undo) {
    const row = (undo.row ?? null) as Record<string, unknown> | null
    if (!row || !isUuid(row.id) || !cleanMemoryText(row.text)) {
      return { ok: false, error: "The removed memory was not recorded." }
    }
    if (await getMemory(row.id)) return { ok: true }
    await recreateMemory(row)
    return { ok: true }
  },
}
