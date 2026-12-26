/**
 * The assistant's write tools. Each one changes data only through a logged
 * operation (`../operations.ts`, `../memory.ts`), so every change is in the
 * action log with an inverse.
 *
 * `prepare` never writes: it checks the arguments against the current data and
 * describes the change. `execute` is called by the agent directly (when the
 * owner turned "ask before changing" off) or later by the confirm endpoint.
 */
import type { AssistantProposalField } from "@anh-pw/db/schema"
import { GOAL_STATUSES, type GoalStatus } from "../../goals/goalHelpers"
import { deriveMemoTitleAndDescription } from "../../knowledge/refs"
import { getGoalById } from "../../models/goals"
import { getRegisteredSpaces, type MemoItem } from "../../models/memos"
import { getPersonById, getScheduleItemById } from "../../models/relationships"
import { combineDateAndTimeInput, type TaskPriority } from "../../notes/metadata"
import { getMemoForAutomation, isLockedSpace } from "../../notes/privateScope"
import { extractMemoTasks } from "../../notes/taskList"
import { toSaigonDateKey } from "../../relationships/peopleHelpers"
import {
  cleanMemoryText,
  findMemoryByRef,
  forgetLogged,
  listMemories,
  rememberLogged,
} from "../memory"
import {
  createNoteLogged,
  createScheduleItemLogged,
  deleteScheduleItemLogged,
  markPersonContactedLogged,
  recordGoalCheckinLogged,
  toggleTaskLogged,
  updateNoteLogged,
  updateScheduleItemLogged,
} from "../operations"
import type { SourceRef } from "../types"
import { LIFE_WRITE_TOOLS } from "./life"
import {
  boolArg,
  clip,
  dateArg,
  NOTES_UTC_OFFSET,
  objectSchema,
  quote,
  strArg,
  ToolInputError,
  timeArg,
  uuidArg,
  type WriteExecuteContext,
  type WriteExecuteResult,
  type WriteTool,
} from "./shared"

const SOURCE = "assistant"
const NOTE_UNAVAILABLE = "That note does not exist, is in the trash, or is in a locked Space."
const PRIORITIES = ["low", "medium", "high", "urgent"] as const

function actionContext(ctx: WriteExecuteContext) {
  return { source: SOURCE, conversationId: ctx.conversationId, summary: ctx.summary }
}

/**
 * Marks a note written after this conversation read text from outside: part of that
 * text may be in it, so `isCapturedMemo` keeps treating the note as untrusted.
 */
function originStamp(ctx: WriteExecuteContext): Record<string, unknown> {
  return ctx.untrusted ? { source: { kind: "assistant", at: new Date().toISOString() } } : {}
}

function memoTitle(memo: Pick<MemoItem, "content">): string {
  return clip(deriveMemoTitleAndDescription(memo.content).title, 100)
}

function noteSource(memo: MemoItem): SourceRef {
  return { type: "note", id: memo.id, title: memoTitle(memo) }
}

function field(key: string, value: string, from?: string): AssistantProposalField {
  return from === undefined ? { key, value } : { key, value, from }
}

/** Turns a failed logged operation into the tool's failure. */
function failed(result: { error: string }): WriteExecuteResult {
  return { ok: false, error: result.error }
}

async function loadNote(id: string): Promise<MemoItem> {
  const memo = await getMemoForAutomation(id)
  if (!memo) throw new ToolInputError(NOTE_UNAVAILABLE)
  return memo
}

/**
 * The Space to file into: the registered spelling when one matches without
 * regard to case, otherwise the name as given (a new Space). Never a locked one.
 */
async function resolveSpace(raw: string): Promise<string> {
  const wanted = raw.trim()
  if (!wanted) return ""
  const registered = await getRegisteredSpaces()
  const match = registered.find((space) => space.name.toLowerCase() === wanted.toLowerCase())
  const name = match?.name ?? wanted
  if (await isLockedSpace(name)) {
    throw new ToolInputError(
      "That Space is locked. Locked Spaces are never available to the assistant.",
    )
  }
  return name
}

function cleanTags(raw: unknown): string[] {
  const list = Array.isArray(raw) ? raw : typeof raw === "string" ? raw.split(/[,\s]+/) : []
  const out: string[] = []
  for (const entry of list) {
    if (typeof entry !== "string") continue
    const tag = entry
      .trim()
      .replace(/^#+/, "")
      .replace(/\s+/g, "-")
      .replace(/[^\p{L}\p{N}_-]/gu, "")
      .slice(0, 40)
    if (tag && !out.some((existing) => existing.toLowerCase() === tag.toLowerCase())) out.push(tag)
    if (out.length >= 8) break
  }
  return out
}

function dueLabel(date: string | null, time: string | null): string {
  if (!date) return ""
  return time ? `${date} ${time}` : date
}

function whenLabel(item: {
  dateStr: string
  startTime: string | null
  endTime: string | null
  endDateStr?: string | null
}): string {
  let label = item.dateStr
  if (item.endDateStr && item.endDateStr > item.dateStr) label += ` to ${item.endDateStr}`
  if (item.startTime) label += ` ${item.startTime}${item.endTime ? `–${item.endTime}` : ""}`
  return label
}

// ─── create_note ─────────────────────────────────────────────────────────────

const createNote: WriteTool = {
  kind: "write",
  name: "create_note",
  description:
    "Save a new private note. Use create_task instead for something to do, and create_event for something on the calendar.",
  parameters: objectSchema(
    {
      text: { type: "string", description: "The note in Markdown. The first line is its title." },
      space: { type: "string", description: "Space to file it under (optional)." },
      tags: { type: "array", items: { type: "string" }, maxItems: 8 },
    },
    ["text"],
  ),
  async prepare(args) {
    const text = typeof args.text === "string" ? args.text.trim().slice(0, 8000) : ""
    if (!text) return { ok: false, error: "A note needs some text." }
    const space = await resolveSpace(strArg(args, "space", 80))
    const tags = cleanTags(args.tags)
    const title = clip(deriveMemoTitleAndDescription(text).title, 100)
    return {
      ok: true,
      plan: {
        args: { text, space, tags },
        preview: {
          summary: `Created note ${quote(title)}${space ? ` in ${space}` : ""}`,
          fields: [
            // In full: the owner confirms what is written, not an excerpt of it.
            field("text", text),
            ...(space ? [field("space", space)] : []),
            ...(tags.length > 0 ? [field("tags", tags.map((tag) => `#${tag}`).join(" "))] : []),
          ],
        },
      },
    }
  },
  async execute(args, ctx) {
    const tags = cleanTags(args.tags)
    const result = await createNoteLogged(actionContext(ctx), {
      content: String(args.text ?? ""),
      space: String(args.space ?? "") || null,
      metadata: { ...(tags.length > 0 ? { tags } : {}), ...originStamp(ctx) },
    })
    if (!result.ok) return failed(result)
    return {
      ok: true,
      actionId: result.actionId,
      data: { note_id: result.memo.id, title: memoTitle(result.memo) },
      source: noteSource(result.memo),
    }
  },
}

// ─── create_task ─────────────────────────────────────────────────────────────

const createTask: WriteTool = {
  kind: "write",
  name: "create_task",
  description:
    "Add a task (a private task note), optionally with a due date and time, a priority and a Space.",
  parameters: objectSchema(
    {
      title: { type: "string", description: "What to do, as a short line." },
      due_date: { type: "string", description: "YYYY-MM-DD." },
      due_time: { type: "string", description: "HH:mm (24 hours). Needs due_date." },
      priority: { type: "string", enum: [...PRIORITIES] },
      details: { type: "string", description: "Extra text under the title (optional)." },
      space: { type: "string" },
    },
    ["title"],
  ),
  async prepare(args) {
    const title = clip(strArg(args, "title", 300), 200)
    if (!title) return { ok: false, error: "A task needs a title." }
    const dueDate = dateArg(args, "due_date")
    const dueTime = timeArg(args, "due_time")
    if (dueTime && !dueDate) return { ok: false, error: "A due time needs a due date." }
    const rawPriority = strArg(args, "priority", 12)
    const priority = (PRIORITIES as readonly string[]).includes(rawPriority) ? rawPriority : ""
    const details = typeof args.details === "string" ? args.details.trim().slice(0, 4000) : ""
    const space = await resolveSpace(strArg(args, "space", 80))
    const due = dueLabel(dueDate, dueTime)
    return {
      ok: true,
      plan: {
        args: { title, due_date: dueDate ?? "", due_time: dueTime ?? "", priority, details, space },
        preview: {
          summary: `Added task ${quote(title)}${due ? `, due ${due}` : ""}`,
          fields: [
            field("title", title),
            ...(due ? [field("due", due)] : []),
            ...(priority ? [field("priority", priority)] : []),
            ...(space ? [field("space", space)] : []),
            ...(details ? [field("details", details)] : []),
          ],
        },
      },
    }
  },
  async execute(args, ctx) {
    const title = String(args.title ?? "")
    const details = String(args.details ?? "")
    const dueDate = String(args.due_date ?? "")
    const due = dueDate
      ? combineDateAndTimeInput(dueDate, String(args.due_time ?? ""), NOTES_UTC_OFFSET)
      : null
    const priority = String(args.priority ?? "")
    const result = await createNoteLogged(actionContext(ctx), {
      content: details ? `${title}\n\n${details}` : title,
      space: String(args.space ?? "") || null,
      metadata: {
        ...originStamp(ctx),
        task: {
          enabled: true,
          status: "todo",
          ...(due ? { dueAt: due.isoOrDate, dueHasTime: due.hasTime } : {}),
          ...(priority ? { priority: priority as TaskPriority } : {}),
        },
      },
    })
    if (!result.ok) return failed(result)
    return {
      ok: true,
      actionId: result.actionId,
      data: { note_id: result.memo.id, title: memoTitle(result.memo) },
      source: noteSource(result.memo),
    }
  },
}

// ─── create_event ────────────────────────────────────────────────────────────

async function resolvePeople(raw: unknown): Promise<Array<{ id: string; name: string }>> {
  const ids = Array.isArray(raw) ? raw.filter((id): id is string => typeof id === "string") : []
  const out: Array<{ id: string; name: string }> = []
  for (const id of [...new Set(ids)].slice(0, 10)) {
    const person = await getPersonById(id)
    if (!person) {
      throw new ToolInputError(
        `No person has the id "${clip(id, 40)}". Use find_people to get the right id.`,
      )
    }
    out.push({ id: person.id, name: person.name })
  }
  return out
}

const createEvent: WriteTool = {
  kind: "write",
  name: "create_event",
  description:
    "Put something on the calendar: an event, or a meeting with people. Times are in the owner's timezone.",
  parameters: objectSchema(
    {
      title: { type: "string" },
      date: { type: "string", description: "YYYY-MM-DD." },
      start_time: { type: "string", description: "HH:mm (24 hours). Omit for an all-day entry." },
      end_time: { type: "string", description: "HH:mm (24 hours)." },
      end_date: { type: "string", description: "YYYY-MM-DD, for something that spans days." },
      place: { type: "string" },
      kind: { type: "string", enum: ["event", "meeting"], description: "Default: event." },
      person_ids: { type: "array", items: { type: "string" }, maxItems: 10 },
      notes: { type: "string", description: "Agenda or notes (optional)." },
      repeats_yearly: { type: "boolean", description: "Events only." },
    },
    ["title", "date"],
  ),
  async prepare(args) {
    const title = clip(strArg(args, "title", 300), 180)
    if (!title) return { ok: false, error: "An event needs a title." }
    const date = dateArg(args, "date")
    if (!date) return { ok: false, error: "An event needs a date as YYYY-MM-DD." }
    const startTime = timeArg(args, "start_time")
    const endTime = timeArg(args, "end_time")
    if (endTime && !startTime) return { ok: false, error: "An end time needs a start time." }
    const endDate = dateArg(args, "end_date")
    if (endDate && endDate < date) return { ok: false, error: "The end date is before the date." }
    const kind = strArg(args, "kind", 12) === "meeting" ? "meeting" : "event"
    const place = clip(strArg(args, "place", 300), 240)
    const notes = typeof args.notes === "string" ? args.notes.trim().slice(0, 4000) : ""
    const people = await resolvePeople(args.person_ids)
    const repeatsYearly = kind === "event" && boolArg(args, "repeats_yearly", false)
    const when = whenLabel({ dateStr: date, startTime, endTime, endDateStr: endDate })
    return {
      ok: true,
      plan: {
        args: {
          title,
          date,
          start_time: startTime ?? "",
          end_time: endTime ?? "",
          end_date: endDate ?? "",
          kind,
          place,
          notes,
          person_ids: people.map((person) => person.id),
          repeats_yearly: repeatsYearly,
        },
        preview: {
          summary: `Added ${kind} ${quote(title)} on ${when}`,
          fields: [
            field("title", title),
            field("when", when),
            ...(place ? [field("place", place)] : []),
            ...(people.length > 0
              ? [field("people", people.map((person) => person.name).join(", "))]
              : []),
            ...(repeatsYearly ? [field("repeats", "yearly")] : []),
            ...(notes ? [field("details", notes)] : []),
          ],
        },
      },
    }
  },
  async execute(args, ctx) {
    const result = await createScheduleItemLogged(actionContext(ctx), {
      kind: args.kind === "meeting" ? "mr" : "event",
      title: String(args.title ?? ""),
      dateStr: String(args.date ?? ""),
      endDateStr: String(args.end_date ?? "") || null,
      startTime: String(args.start_time ?? "") || null,
      endTime: String(args.end_time ?? "") || null,
      location: String(args.place ?? "") || null,
      agenda: String(args.notes ?? ""),
      personIds: Array.isArray(args.person_ids) ? (args.person_ids as string[]) : [],
      recurrence: args.repeats_yearly === true ? "yearly_solar" : "none",
    })
    if (!result.ok) return failed(result)
    return {
      ok: true,
      actionId: result.actionId,
      data: { event_id: result.item.id, title: result.item.title, date: result.item.dateStr },
      source: {
        type: "event",
        id: result.item.id,
        title: clip(result.item.title, 100),
        date: result.item.dateStr,
      },
    }
  },
}

// ─── update_event ────────────────────────────────────────────────────────────

const updateEvent: WriteTool = {
  kind: "write",
  name: "update_event",
  description:
    "Change an existing calendar entry: move it to another date or time, rename it or change its place. Pass only what changes. Get the event_id from list_schedule first.",
  parameters: objectSchema(
    {
      event_id: { type: "string" },
      date: { type: "string", description: "New date, YYYY-MM-DD." },
      start_time: {
        type: "string",
        description: "New start, HH:mm. Empty string removes the time.",
      },
      end_time: { type: "string", description: "New end, HH:mm. Empty string removes it." },
      title: { type: "string" },
      place: { type: "string" },
    },
    ["event_id"],
  ),
  async prepare(args) {
    const id = uuidArg(args, "event_id", "a calendar entry")
    const item = await getScheduleItemById(id)
    if (!item) return { ok: false, error: "That calendar entry does not exist." }

    const patch: Record<string, string | null> = {}
    const fields: AssistantProposalField[] = []
    const date = dateArg(args, "date")
    const startGiven = typeof args.start_time === "string"
    const endGiven = typeof args.end_time === "string"
    const startTime = startGiven ? timeArg(args, "start_time") : item.startTime
    let endTime = endGiven ? timeArg(args, "end_time") : item.endTime
    // Moving the start without saying when it ends keeps the length of the entry.
    if (startGiven && !endGiven && startTime && item.startTime && item.endTime) {
      const minutes = (value: string) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3, 5))
      const length = minutes(item.endTime) - minutes(item.startTime)
      const end = minutes(startTime) + length
      endTime =
        length > 0 && end < 24 * 60
          ? `${String(Math.floor(end / 60)).padStart(2, "0")}:${String(end % 60).padStart(2, "0")}`
          : null
    }
    if (!startTime) endTime = null

    const nextDate = date ?? item.dateStr
    if (nextDate !== item.dateStr || startTime !== item.startTime || endTime !== item.endTime) {
      if (nextDate !== item.dateStr) patch.date = nextDate
      if (startTime !== item.startTime) patch.start_time = startTime
      if (endTime !== item.endTime) patch.end_time = endTime
      // A span of days moves with its first day.
      let endDate = item.endDateStr
      if (endDate && nextDate !== item.dateStr) {
        const shift = Math.round(
          (Date.parse(`${nextDate}T00:00:00Z`) - Date.parse(`${item.dateStr}T00:00:00Z`)) /
            86_400_000,
        )
        endDate = new Date(Date.parse(`${endDate}T00:00:00Z`) + shift * 86_400_000)
          .toISOString()
          .slice(0, 10)
        patch.end_date = endDate
      }
      fields.push(
        field(
          "when",
          whenLabel({ dateStr: nextDate, startTime, endTime, endDateStr: endDate }),
          whenLabel(item),
        ),
      )
    }
    const title = clip(strArg(args, "title", 300), 180)
    if (title && title !== item.title) {
      patch.title = title
      fields.push(field("title", title, item.title))
    }
    if (typeof args.place === "string") {
      const place = clip(strArg(args, "place", 300), 240)
      if (place !== (item.location ?? "")) {
        patch.place = place || null
        fields.push(field("place", place || "—", item.location ?? "—"))
      }
    }
    if (fields.length === 0)
      return { ok: false, error: "The calendar entry already looks like that." }

    const moved = fields.find((entry) => entry.key === "when")
    return {
      ok: true,
      plan: {
        args: { event_id: id, patch },
        preview: {
          summary: moved
            ? `Moved ${quote(item.title)} from ${moved.from} to ${moved.value}`
            : `Updated ${quote(item.title)}`,
          target: { type: "event", id: item.id, title: clip(item.title, 100), date: item.dateStr },
          fields,
        },
      },
    }
  },
  async execute(args, ctx) {
    const patch = (args.patch ?? {}) as Record<string, string | null>
    const result = await updateScheduleItemLogged(actionContext(ctx), String(args.event_id ?? ""), {
      ...("date" in patch ? { dateStr: patch.date ?? undefined } : {}),
      ...("end_date" in patch ? { endDateStr: patch.end_date } : {}),
      ...("start_time" in patch ? { startTime: patch.start_time } : {}),
      ...("end_time" in patch ? { endTime: patch.end_time } : {}),
      ...("title" in patch && patch.title ? { title: patch.title } : {}),
      ...("place" in patch ? { location: patch.place } : {}),
    })
    if (!result.ok) return failed(result)
    return {
      ok: true,
      actionId: result.actionId,
      data: {
        event_id: result.item.id,
        title: result.item.title,
        date: result.item.dateStr,
        start: result.item.startTime,
      },
      source: {
        type: "event",
        id: result.item.id,
        title: clip(result.item.title, 100),
        date: result.item.dateStr,
      },
    }
  },
}

// ─── cancel_event ────────────────────────────────────────────────────────────

const cancelEvent: WriteTool = {
  kind: "write",
  name: "cancel_event",
  description:
    "Cancel a calendar entry. An event is removed from the calendar; a meeting is kept and marked cancelled. Get the event_id from list_schedule first.",
  parameters: objectSchema({ event_id: { type: "string" } }, ["event_id"]),
  async prepare(args) {
    const id = uuidArg(args, "event_id", "a calendar entry")
    const item = await getScheduleItemById(id)
    if (!item) return { ok: false, error: "That calendar entry does not exist." }
    const isMeeting = item.kind === "mr"
    if (isMeeting && item.mrStatus === "cancelled") {
      return { ok: false, error: "That meeting is already cancelled." }
    }
    return {
      ok: true,
      plan: {
        args: { event_id: id, mode: isMeeting ? "mark_cancelled" : "delete" },
        preview: {
          summary: isMeeting
            ? `Cancelled meeting ${quote(item.title)} on ${item.dateStr}`
            : `Removed event ${quote(item.title)} on ${item.dateStr} from the calendar`,
          target: { type: "event", id: item.id, title: clip(item.title, 100), date: item.dateStr },
          fields: [
            field("title", item.title),
            field("when", whenLabel(item)),
            ...(item.recurrence !== "none" ? [field("repeats", "every occurrence")] : []),
          ],
        },
      },
    }
  },
  async execute(args, ctx) {
    const id = String(args.event_id ?? "")
    if (args.mode === "mark_cancelled") {
      const result = await updateScheduleItemLogged(actionContext(ctx), id, {
        mrStatus: "cancelled",
      })
      if (!result.ok) return failed(result)
      return { ok: true, actionId: result.actionId, data: { event_id: id, cancelled: true } }
    }
    const result = await deleteScheduleItemLogged(actionContext(ctx), id)
    if (!result.ok) return failed(result)
    return { ok: true, actionId: result.actionId, data: { event_id: id, removed: true } }
  },
}

// ─── set_task_done ───────────────────────────────────────────────────────────

const setTaskDone: WriteTool = {
  kind: "write",
  name: "set_task_done",
  description:
    "Mark a task done, or reopen it. For one line of a checklist pass item_index (from get_note or list_tasks); without it the whole task note changes.",
  parameters: objectSchema(
    {
      note_id: { type: "string" },
      done: { type: "boolean" },
      item_index: { type: "integer", minimum: 0 },
    },
    ["note_id", "done"],
  ),
  async prepare(args) {
    const memo = await loadNote(uuidArg(args, "note_id", "a note"))
    if (typeof args.done !== "boolean") {
      return { ok: false, error: '"done" must be true or false.' }
    }
    const done = args.done
    const title = memoTitle(memo)
    const target = noteSource(memo)
    const state = (value: boolean) => (value ? "done" : "to do")

    if (args.item_index !== undefined && args.item_index !== null) {
      const index = Number(args.item_index)
      const item = extractMemoTasks(memo.content).find((entry) => entry.index === index)
      if (!item) return { ok: false, error: "That checklist item does not exist in the note." }
      if (item.completed === done) {
        return { ok: false, error: `That checklist item is already ${state(done)}.` }
      }
      return {
        ok: true,
        plan: {
          args: { note_id: memo.id, done, item_index: index },
          preview: {
            summary: `${done ? "Completed" : "Reopened"} ${quote(item.text)} in ${quote(title)}`,
            target,
            fields: [
              field("item", clip(item.text, 200)),
              field("state", state(done), state(!done)),
            ],
          },
        },
      }
    }

    // Mirrors `toggleTaskLogged`: a note without a stored state can go either way.
    const stored = (memo.metadata as { task?: { status?: string } } | null)?.task?.status
    if (stored && (stored === "done") === done) {
      return { ok: false, error: `That task is already ${state(done)}.` }
    }
    return {
      ok: true,
      plan: {
        args: { note_id: memo.id, done },
        preview: {
          summary: `${done ? "Completed" : "Reopened"} task ${quote(title)}`,
          target,
          fields: [field("task", title), field("state", state(done), state(!done))],
        },
      },
    }
  },
  async execute(args, ctx) {
    const result = await toggleTaskLogged(actionContext(ctx), {
      memoId: String(args.note_id ?? ""),
      completed: args.done === true,
      ...(typeof args.item_index === "number" ? { taskIndex: args.item_index } : {}),
    })
    if (!result.ok) return failed(result)
    return {
      ok: true,
      actionId: result.actionId,
      data: { note_id: result.memo.id, done: args.done === true },
      source: noteSource(result.memo),
    }
  },
}

// ─── move_note ───────────────────────────────────────────────────────────────

const moveNote: WriteTool = {
  kind: "write",
  name: "move_note",
  description:
    "File a note under a Space, or take it out of its Space with an empty space value. Locked Spaces are not available.",
  parameters: objectSchema(
    {
      note_id: { type: "string" },
      space: { type: "string", description: "Space name. Empty string: no Space." },
    },
    ["note_id", "space"],
  ),
  async prepare(args) {
    const memo = await loadNote(uuidArg(args, "note_id", "a note"))
    if (typeof args.space !== "string") return { ok: false, error: '"space" must be a Space name.' }
    const space = await resolveSpace(strArg(args, "space", 80))
    const current = memo.space ?? ""
    if (space === current) {
      return {
        ok: false,
        error: space ? `The note is already in ${space}.` : "The note has no Space.",
      }
    }
    const title = memoTitle(memo)
    return {
      ok: true,
      plan: {
        args: { note_id: memo.id, space },
        preview: {
          summary: space
            ? `Moved note ${quote(title)} to ${space}`
            : `Took note ${quote(title)} out of ${current}`,
          target: noteSource(memo),
          fields: [field("note", title), field("space", space || "—", current || "—")],
        },
      },
    }
  },
  async execute(args, ctx) {
    const result = await updateNoteLogged(actionContext(ctx), String(args.note_id ?? ""), {
      space: String(args.space ?? "") || null,
    })
    if (!result.ok) return failed(result)
    return {
      ok: true,
      actionId: result.actionId,
      data: { note_id: result.memo.id, space: result.memo.space ?? null },
      source: noteSource(result.memo),
    }
  },
}

// ─── add_tags ────────────────────────────────────────────────────────────────

const addTags: WriteTool = {
  kind: "write",
  name: "add_tags",
  description: "Add tags to a note. Existing tags are kept.",
  parameters: objectSchema(
    {
      note_id: { type: "string" },
      tags: { type: "array", items: { type: "string" }, minItems: 1, maxItems: 8 },
    },
    ["note_id", "tags"],
  ),
  async prepare(args) {
    const memo = await loadNote(uuidArg(args, "note_id", "a note"))
    const existing = ((memo.metadata as { tags?: unknown } | null)?.tags ?? []) as unknown[]
    const have = new Set(
      existing
        .filter((tag): tag is string => typeof tag === "string")
        .map((tag) => tag.toLowerCase()),
    )
    const added = cleanTags(args.tags).filter((tag) => !have.has(tag.toLowerCase()))
    if (added.length === 0) return { ok: false, error: "The note already has those tags." }
    const title = memoTitle(memo)
    const label = added.map((tag) => `#${tag}`).join(" ")
    return {
      ok: true,
      plan: {
        args: { note_id: memo.id, tags: added },
        preview: {
          summary: `Tagged note ${quote(title)} with ${label}`,
          target: noteSource(memo),
          fields: [field("note", title), field("tags", label)],
        },
      },
    }
  },
  async execute(args, ctx) {
    const id = String(args.note_id ?? "")
    const memo = await getMemoForAutomation(id)
    if (!memo) return { ok: false, error: NOTE_UNAVAILABLE }
    const existing = (
      ((memo.metadata as { tags?: unknown } | null)?.tags ?? []) as unknown[]
    ).filter((tag): tag is string => typeof tag === "string")
    const result = await updateNoteLogged(actionContext(ctx), id, {
      tags: [...existing, ...cleanTags(args.tags)],
    })
    if (!result.ok) return failed(result)
    return {
      ok: true,
      actionId: result.actionId,
      data: { note_id: result.memo.id },
      source: noteSource(result.memo),
    }
  },
}

// ─── goal_checkin ────────────────────────────────────────────────────────────

const goalCheckin: WriteTool = {
  kind: "write",
  name: "goal_checkin",
  description:
    "Record a check-in on a goal: a new current value, a new state, a short note, or any mix. Get the goal_id from list_goals first.",
  parameters: objectSchema(
    {
      goal_id: { type: "string" },
      value: { type: "number", description: "The goal's new current value (not an increment)." },
      state: { type: "string", enum: [...GOAL_STATUSES] },
      note: { type: "string" },
    },
    ["goal_id"],
  ),
  async prepare(args) {
    const goal = await getGoalById(uuidArg(args, "goal_id", "a goal"))
    if (!goal) return { ok: false, error: "That goal does not exist." }
    const hasValue = typeof args.value === "number" && Number.isFinite(args.value)
    const value = hasValue ? Math.round(args.value as number) : null
    const rawState = strArg(args, "state", 20)
    const state = (GOAL_STATUSES as readonly string[]).includes(rawState)
      ? (rawState as GoalStatus)
      : null
    const note = clip(strArg(args, "note", 1200), 1000)
    if (value === null && !state && !note) {
      return { ok: false, error: "A check-in needs a value, a state or a note." }
    }
    if (value !== null && (value < 0 || value > 1_000_000_000)) {
      return { ok: false, error: "That value is out of range." }
    }
    const unit = goal.unit ? ` ${goal.unit}` : ""
    const fields: AssistantProposalField[] = [field("goal", goal.title)]
    if (value !== null) {
      fields.push(field("value", `${value}${unit}`, `${goal.currentValue}${unit}`))
    }
    if (state && state !== goal.status) {
      fields.push(field("state", state.replace("_", " "), goal.status.replace("_", " ")))
    }
    if (note) fields.push(field("details", note))
    return {
      ok: true,
      plan: {
        args: { goal_id: goal.id, value, state, note },
        preview: {
          summary: `Checked in on goal ${quote(goal.title)}${value !== null ? `: ${value}${unit}` : ""}`,
          target: { type: "goal", id: goal.id, title: clip(goal.title, 100) },
          fields,
        },
      },
    }
  },
  async execute(args, ctx) {
    const result = await recordGoalCheckinLogged(actionContext(ctx), {
      goalId: String(args.goal_id ?? ""),
      ...(typeof args.value === "number" ? { currentValue: args.value } : {}),
      ...(typeof args.state === "string" && args.state ? { status: args.state as GoalStatus } : {}),
      ...(typeof args.note === "string" && args.note ? { note: args.note } : {}),
    })
    if (!result.ok) return failed(result)
    return {
      ok: true,
      actionId: result.actionId,
      data: {
        goal_id: result.goal.id,
        current: result.goal.currentValue,
        state: result.goal.status,
      },
      source: { type: "goal", id: result.goal.id, title: clip(result.goal.title, 100) },
    }
  },
}

// ─── mark_contacted ──────────────────────────────────────────────────────────

const markContacted: WriteTool = {
  kind: "write",
  name: "mark_contacted",
  description:
    "Record that the owner was in touch with a person, today or on a past date. Get the person_id from find_people first.",
  parameters: objectSchema(
    {
      person_id: { type: "string" },
      date: { type: "string", description: "YYYY-MM-DD, today or earlier. Default: now." },
    },
    ["person_id"],
  ),
  async prepare(args, ctx) {
    const person = await getPersonById(uuidArg(args, "person_id", "a person"))
    if (!person) return { ok: false, error: "That person does not exist." }
    const date = dateArg(args, "date")
    if (date && date > ctx.todayKey) {
      return { ok: false, error: "Contact cannot be recorded for a date in the future." }
    }
    const before = toSaigonDateKey(person.lastContactedAt)
    const day = date ?? ctx.todayKey
    return {
      ok: true,
      plan: {
        args: { person_id: person.id, date: date ?? "" },
        preview: {
          summary: `Marked ${quote(person.name)} as contacted on ${day}`,
          target: { type: "person", id: person.id, title: clip(person.name, 100) },
          fields: [field("person", person.name), field("lastContact", day, before ?? "—")],
        },
      },
    }
  },
  async execute(args, ctx) {
    const date = String(args.date ?? "")
    const result = await markPersonContactedLogged(actionContext(ctx), {
      personId: String(args.person_id ?? ""),
      ...(date ? { at: new Date(`${date}T12:00:00${NOTES_UTC_OFFSET}`) } : {}),
    })
    if (!result.ok) return failed(result)
    return {
      ok: true,
      actionId: result.actionId,
      data: {
        person_id: result.person.id,
        last_contact: toSaigonDateKey(result.person.lastContactedAt),
      },
      source: { type: "person", id: result.person.id, title: clip(result.person.name, 100) },
    }
  },
}

// ─── remember / forget ───────────────────────────────────────────────────────

/** Words by which the owner asks for something to be remembered (en, vi, zh). */
const REMEMBER_REQUEST_RE =
  /\bremember\b|\bkeep in mind\b|ghi nhớ|nhớ (rằng|là|giúp|giùm|cho)|hãy nhớ|记住|記住|记得|記得/i

const remember: WriteTool = {
  kind: "write",
  name: "remember",
  description:
    "Save a lasting fact or preference about the owner for future conversations. Only when the owner asks you to remember something, or to suggest one worth keeping; the owner is always shown it first.",
  parameters: objectSchema(
    { text: { type: "string", description: "One short sentence, written about the owner." } },
    ["text"],
  ),
  async prepare(args, ctx) {
    const text = cleanMemoryText(args.text)
    if (!text) return { ok: false, error: "A memory needs some text." }
    const existing = await listMemories()
    if (existing.some((memory) => memory.text.toLowerCase() === text.toLowerCase())) {
      return { ok: false, error: "That is already remembered." }
    }
    return {
      ok: true,
      plan: {
        args: { text },
        preview: { summary: `Remembered ${quote(text)}`, fields: [field("memory", text)] },
        // Nothing is remembered silently: unless the owner asked for it in this
        // very message, it is a suggestion that needs their yes.
        alwaysConfirm: !REMEMBER_REQUEST_RE.test(ctx.userText),
      },
    }
  },
  async execute(args, ctx) {
    const result = await rememberLogged(actionContext(ctx), { text: String(args.text ?? "") })
    if (!result.ok) return failed(result)
    return { ok: true, actionId: result.actionId, data: { memory_id: result.memory.id } }
  },
}

const forget: WriteTool = {
  kind: "write",
  name: "forget",
  description:
    "Remove one remembered fact. memory_id is the short id shown next to it in your instructions.",
  parameters: objectSchema({ memory_id: { type: "string" } }, ["memory_id"]),
  async prepare(args) {
    const memory = await findMemoryByRef(strArg(args, "memory_id", 60))
    if (!memory) return { ok: false, error: "No remembered fact has that id." }
    return {
      ok: true,
      plan: {
        args: { memory_id: memory.id },
        preview: {
          summary: `Forgot ${quote(memory.text)}`,
          fields: [field("memory", memory.text)],
        },
      },
    }
  },
  async execute(args, ctx) {
    const result = await forgetLogged(actionContext(ctx), {
      memoryId: String(args.memory_id ?? ""),
    })
    if (!result.ok) return failed(result)
    return { ok: true, actionId: result.actionId, data: { forgotten: true } }
  },
}

export const WRITE_TOOLS: readonly WriteTool[] = [
  createNote,
  createTask,
  createEvent,
  updateEvent,
  cancelEvent,
  setTaskDone,
  moveNote,
  addTags,
  goalCheckin,
  markContacted,
  remember,
  forget,
  // Habit check-ins: `./life.ts`.
  ...LIFE_WRITE_TOOLS,
]
