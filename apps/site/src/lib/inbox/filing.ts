/**
 * Filing an Inbox item: clear the Inbox flag and apply what the owner accepted
 * (Space, tags, due date, people, task, event). Every change goes through the
 * logged operations, so each filing shows in "Assistant activity" and can be
 * undone; undoing puts the item back in the Inbox exactly as it was.
 */
import { undoAction } from "../assistant/actionLog"
import {
  type ActionContext,
  createScheduleItemLogged,
  trashNoteLogged,
  updateNoteLogged,
} from "../assistant/operations"
import { emitNoteEvent } from "../automations/hook"
import { extractPersonMentionIds, formatPersonMentionToken } from "../knowledge/refs"
import type { MemoItem, MemoMetadata } from "../models/memos"
import { getPersonById } from "../models/relationships"
import { isReservedSpaceName } from "../notes/listing"
import { combineDateAndTimeInput, type MemoTaskMeta } from "../notes/metadata"
import { isLockedSpace } from "../notes/privateScope"
import { isClockTime, isDateKey } from "./dates"
import type { FilingDecision } from "./decision"
import { oneLine } from "./model"
import { describeInboxContent } from "./preview"
import { getInboxMemo, invalidateInboxCaches } from "./service"
import { MAX_EVENT_TITLE } from "./triage"

export type { FilingDecision }

export const FILING_MAX_TAGS = 12
export const FILING_MAX_PEOPLE = 12
export const FILING_MAX_SPACE = 60
const TAG_RE = /^[\p{L}\p{N}_-]{1,40}$/u
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const NOTES_UTC_OFFSET = "+07:00"

/** Validates and caps a decision from the client. Unknown keys are dropped. Never throws. */
export function sanitizeFilingDecision(raw: unknown): FilingDecision {
  const data =
    raw !== null && typeof raw === "object" && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {}
  const out: FilingDecision = {}

  if (typeof data.space === "string") {
    const space = oneLine(data.space, FILING_MAX_SPACE)
    if (space && !isReservedSpaceName(space)) out.space = space
  }

  if (Array.isArray(data.tags)) {
    const tags: string[] = []
    for (const entry of data.tags) {
      if (typeof entry !== "string") continue
      const tag = entry.trim().replace(/^#+/, "")
      if (!TAG_RE.test(tag) || tags.some((t) => t.toLowerCase() === tag.toLowerCase())) continue
      tags.push(tag)
      if (tags.length >= FILING_MAX_TAGS) break
    }
    if (tags.length > 0) out.tags = tags
  }

  const readDated = (value: unknown): { date: string; time?: string } | null => {
    if (value === null || typeof value !== "object" || Array.isArray(value)) return null
    const record = value as Record<string, unknown>
    if (!isDateKey(record.date)) return null
    return { date: record.date, ...(isClockTime(record.time) ? { time: record.time } : {}) }
  }

  const due = readDated(data.due)
  if (due) out.due = due

  if (Array.isArray(data.personIds)) {
    const ids: string[] = []
    for (const entry of data.personIds) {
      if (typeof entry !== "string" || !UUID_RE.test(entry)) continue
      const id = entry.toLowerCase()
      if (!ids.includes(id)) ids.push(id)
      if (ids.length >= FILING_MAX_PEOPLE) break
    }
    if (ids.length > 0) out.personIds = ids
  }

  if (data.task === true) out.task = true

  const event = readDated(data.event)
  if (event) {
    const title = oneLine((data.event as Record<string, unknown>).title, MAX_EVENT_TITLE)
    if (title) out.event = { title, ...event }
  }

  return out
}

export type FilingResult =
  | {
      ok: true
      id: string
      /** Actions to undo, newest last. */
      actionIds: string[]
      space: string | null
      /** Set when the note was filed but the event could not be created. */
      warning?: string
    }
  | { ok: false; id: string; code: string; error: string }

const CTX: ActionContext = { source: "inbox" }

function titleOf(memo: MemoItem): string {
  const title = describeInboxContent(memo.content, memo.metadata).title.replace(/\s+/g, " ").trim()
  return title.length > 70 ? `${title.slice(0, 69)}…` : title
}

/** Files one Inbox item. Never throws. */
export async function fileInboxItem(id: string, decisionRaw: unknown): Promise<FilingResult> {
  try {
    const memo = await getInboxMemo(id)
    if (!memo) {
      return { ok: false, id, code: "not_found", error: "That item is no longer in the Inbox." }
    }
    const decision = sanitizeFilingDecision(decisionRaw)
    if (decision.space && (await isLockedSpace(decision.space))) {
      return {
        ok: false,
        id,
        code: "locked_space",
        error: "That Space is locked. Unlock it or pick another one.",
      }
    }

    const metadata: MemoMetadata = { inbox: false }
    if (decision.task || decision.due) {
      const existing = (memo.metadata?.task ?? {}) as MemoTaskMeta
      const task: MemoTaskMeta = { ...existing, enabled: true, status: existing.status ?? "todo" }
      if (decision.due) {
        const combined = combineDateAndTimeInput(
          decision.due.date,
          decision.due.time ?? "",
          NOTES_UTC_OFFSET,
        )
        if (combined) {
          task.dueAt = combined.isoOrDate
          task.dueHasTime = combined.hasTime
        }
      }
      metadata.task = task
    }

    // People are linked the way the editor does it: a mention token in the text.
    let content: string | undefined
    const people: { id: string; name: string }[] = []
    if (decision.personIds?.length) {
      const already = new Set(extractPersonMentionIds(memo.content))
      for (const personId of decision.personIds) {
        const person = await getPersonById(personId)
        if (person && !person.isArchived) people.push({ id: person.id, name: person.name })
      }
      const tokens = people
        .filter((person) => !already.has(person.id.toLowerCase()))
        .map((person) => formatPersonMentionToken(person.id, person.name))
      if (tokens.length > 0) content = `${memo.content.trimEnd()}\n\n${tokens.join(" ")}`
    }

    const title = titleOf(memo)
    const updated = await updateNoteLogged(
      {
        ...CTX,
        summary: `Filed “${title}”${decision.space ? ` in ${decision.space}` : ""}`,
      },
      memo.id,
      {
        ...(content !== undefined ? { content } : {}),
        ...(decision.space ? { space: decision.space } : {}),
        ...(decision.tags ? { tags: [...(memo.metadata?.tags ?? []), ...decision.tags] } : {}),
        metadata,
      },
    )
    if (!updated.ok) return { ok: false, id, code: updated.code, error: updated.error }
    invalidateInboxCaches()
    // Automations with the "filed from the Inbox" trigger; queued, never blocks or fails filing.
    emitNoteEvent("note.filed", updated.memo)

    const actionIds = [updated.actionId]
    let warning: string | undefined
    if (decision.event) {
      const event = await createScheduleItemLogged(CTX, {
        kind: "event",
        title: decision.event.title,
        dateStr: decision.event.date,
        startTime: decision.event.time ?? null,
        personIds: people.map((person) => person.id),
      })
      if (event.ok) actionIds.push(event.actionId)
      else warning = `The note was filed, but the event was not created: ${event.error}`
    }

    return {
      ok: true,
      id,
      actionIds,
      space: updated.memo.space ?? null,
      ...(warning ? { warning } : {}),
    }
  } catch (error) {
    return {
      ok: false,
      id,
      code: "failed",
      error: error instanceof Error ? error.message : "Filing failed.",
    }
  }
}

/** Moves one Inbox item to the trash (it can be restored from there, or with undo). */
export async function trashInboxItem(id: string): Promise<FilingResult> {
  const memo = await getInboxMemo(id)
  if (!memo) {
    return { ok: false, id, code: "not_found", error: "That item is no longer in the Inbox." }
  }
  const result = await trashNoteLogged(
    { ...CTX, summary: `Deleted “${titleOf(memo)}” from the Inbox` },
    id,
  )
  if (!result.ok) return { ok: false, id, code: result.code, error: result.error }
  invalidateInboxCaches()
  return { ok: true, id, actionIds: [result.actionId], space: null }
}

/**
 * Undoes the actions of one filing or delete, newest first. Stops at the first
 * refusal and reports its reason.
 */
export async function undoInboxActions(
  actionIds: readonly string[],
): Promise<{ ok: true } | { ok: false; error: string }> {
  for (const actionId of [...actionIds].reverse()) {
    const outcome = await undoAction(actionId)
    if (!outcome.ok) return outcome
  }
  invalidateInboxCaches()
  return { ok: true }
}
