/**
 * The assistant's read tools. Notes are read only through the private-scope
 * helpers, so a note in a locked Space or in the trash can never appear in a
 * result. Results are compact and carry ids, so answers can cite and link.
 */
import { computeGoalProgressPercent, computeGoalStaleness } from "../../goals/goalHelpers"
import { JOURNAL_HORIZONS, type JournalHorizon } from "../../journal/periods"
import { deriveMemoTitleAndDescription } from "../../knowledge/refs"
import { listGoals } from "../../models/goals"
import { listRecentJournalEntries } from "../../models/journal"
import type { MemoItem } from "../../models/memos"
import {
  listPeople,
  listScheduleItemsForPerson,
  listScheduleItemsWithPeople,
} from "../../models/relationships"
import {
  DEFAULT_NOTES_TIMEZONE,
  formatDateKey,
  type MemoTaskSummary,
  resolveMemoTaskSummary,
} from "../../notes/metadata"
import {
  getMemoForAutomation,
  LockedSpaceError,
  listMemosForAutomation,
} from "../../notes/privateScope"
import { readLifecycleDates } from "../../notes/pulse"
import { computePersonWarmth, toSaigonDateKey } from "../../relationships/peopleHelpers"
import { projectScheduleOccurrences } from "../../relationships/scheduleResolver"
import type { SourceRef } from "../types"
import { LIFE_READ_TOOLS } from "./life"
import {
  boolArg,
  clip,
  dateArg,
  dateRange,
  daysBetween,
  fold,
  intArg,
  isCapturedMemo,
  memoTags,
  objectSchema,
  type ReadTool,
  strArg,
  ToolInputError,
  uuidArg,
} from "./shared"

const LOCKED_SPACE_MESSAGE =
  "That Space is locked. Locked Spaces are never available to the assistant."

function memoTitle(memo: Pick<MemoItem, "content">): string {
  return clip(deriveMemoTitleAndDescription(memo.content).title, 100)
}

function noteSource(memo: MemoItem): SourceRef {
  return { type: "note", id: memo.id, title: memoTitle(memo) }
}

function taskView(summary: MemoTaskSummary) {
  const due = summary.dueDateKey
    ? summary.dueTimeLabel
      ? `${summary.dueDateKey} ${summary.dueTimeLabel}`
      : summary.dueDateKey
    : (summary.scheduledDateKey ?? null)
  return {
    status: summary.status,
    due,
    overdue: summary.isOverdue,
    priority: summary.priority,
  }
}

/** Text around the first match, so the model sees why a note was found. */
function snippet(content: string, terms: readonly string[], max = 220): string {
  const flat = content.replace(/\s+/g, " ").trim()
  const folded = fold(flat)
  let at = -1
  for (const term of terms) {
    const index = folded.indexOf(fold(term))
    if (index !== -1 && (at === -1 || index < at)) at = index
  }
  if (at <= 60) return clip(flat, max)
  const start = Math.max(0, at - 60)
  return `…${clip(flat.slice(start), max)}`
}

async function listNotes(
  options: Parameters<typeof listMemosForAutomation>[0],
): Promise<MemoItem[]> {
  try {
    return await listMemosForAutomation(options)
  } catch (error) {
    if (error instanceof LockedSpaceError) throw new ToolInputError(LOCKED_SPACE_MESSAGE)
    throw error
  }
}

// ─── search_notes ────────────────────────────────────────────────────────────

const searchNotes: ReadTool = {
  kind: "read",
  name: "search_notes",
  description:
    "Find notes by keyword (title, text, tags, properties), newest and best matches first. Leave query empty to list the most recent notes. Matching is literal: use the words and spelling the owner would have written, and try a second wording when nothing is found.",
  parameters: objectSchema({
    query: { type: "string", description: "Keywords. A few words work better than a sentence." },
    space: { type: "string", description: "Only notes in this Space (exact name)." },
    tag: { type: "string", description: "Only notes with this tag (without #)." },
    limit: { type: "integer", minimum: 1, maximum: 15 },
  }),
  async run(args, ctx) {
    const query = strArg(args, "query", 200)
    const space = strArg(args, "space", 80) || undefined
    const tag = strArg(args, "tag", 60).replace(/^#/, "") || undefined
    const limit = intArg(args, "limit", { min: 1, max: 15, fallback: 8 })

    const terms = [...new Set(query.split(/[\s,;]+/).filter((term) => term.length >= 2))].slice(
      0,
      5,
    )
    const base = { space, tag, includeContactNotes: true } as const
    const found = new Map<string, MemoItem>()
    if (!query) {
      for (const memo of await listNotes({ ...base, limit })) found.set(memo.id, memo)
    } else {
      const searches = terms.length > 1 ? [query, ...terms] : [query]
      for (const search of searches) {
        for (const memo of await listNotes({ ...base, search, limit: 40 })) {
          found.set(memo.id, memo)
        }
      }
    }

    const foldedQuery = fold(query)
    const foldedTerms = terms.map(fold)
    const scored = [...found.values()].map((memo) => {
      const title = fold(memoTitle(memo))
      const body = fold(memo.content)
      let score = 0
      if (foldedQuery) {
        if (title.includes(foldedQuery)) score += 6
        else if (body.includes(foldedQuery)) score += 4
      }
      for (const term of foldedTerms) {
        if (title.includes(term)) score += 3
        else if (body.includes(term)) score += 1
        else score += 0.5 // matched in tags or properties
      }
      const ageDays = (ctx.now.getTime() - memo.createdAt.getTime()) / 86_400_000
      if (ageDays <= 7) score += 2
      else if (ageDays <= 30) score += 1
      return { memo, score }
    })
    scored.sort(
      (a, b) => b.score - a.score || b.memo.createdAt.getTime() - a.memo.createdAt.getTime(),
    )

    const top = scored.slice(0, limit).map((entry) => entry.memo)
    return {
      data: {
        total_found: scored.length,
        notes: top.map((memo) => {
          const task = resolveMemoTaskSummary(memo, {
            now: ctx.now,
            timeZone: DEFAULT_NOTES_TIMEZONE,
          })
          return {
            id: memo.id,
            title: memoTitle(memo),
            snippet: snippet(memo.content, query ? [query, ...terms] : []),
            space: memo.space ?? null,
            tags: memoTags(memo).slice(0, 8),
            created: formatDateKey(memo.createdAt, DEFAULT_NOTES_TIMEZONE),
            ...(task.isTask ? { task: taskView(task) } : {}),
          }
        }),
      },
      sources: top.map(noteSource),
      untrusted: top.some(isCapturedMemo),
    }
  },
}

// ─── get_note ────────────────────────────────────────────────────────────────

const getNote: ReadTool = {
  kind: "read",
  name: "get_note",
  description:
    "Read one note in full: text, Space, tags, task state, checklist items (with their index) and properties.",
  parameters: objectSchema({ id: { type: "string", description: "The note id." } }, ["id"]),
  async run(args, ctx) {
    const id = uuidArg(args, "id", "a note")
    const memo = await getMemoForAutomation(id)
    if (!memo) {
      throw new ToolInputError(
        "That note does not exist, is in the trash, or is in a locked Space.",
      )
    }
    const task = resolveMemoTaskSummary(memo, { now: ctx.now, timeZone: DEFAULT_NOTES_TIMEZONE })
    const custom = (memo.metadata as { custom?: Record<string, unknown> } | null)?.custom ?? {}
    const properties: Record<string, string | number | boolean> = {}
    for (const [key, value] of Object.entries(custom).slice(0, 30)) {
      if (typeof value === "string") properties[clip(key, 60)] = clip(value, 200)
      else if (typeof value === "number" || typeof value === "boolean") {
        properties[clip(key, 60)] = value
      }
    }
    const captured = isCapturedMemo(memo)
    return {
      data: {
        id: memo.id,
        title: memoTitle(memo),
        text: memo.content.length > 4000 ? `${memo.content.slice(0, 4000)}\n…(cut)` : memo.content,
        space: memo.space ?? null,
        tags: memoTags(memo).slice(0, 20),
        created: formatDateKey(memo.createdAt, DEFAULT_NOTES_TIMEZONE),
        updated: formatDateKey(memo.updatedAt, DEFAULT_NOTES_TIMEZONE),
        pinned: memo.isPinned,
        archived: memo.isArchived,
        ...(task.isTask ? { task: taskView(task) } : {}),
        ...(task.checklist.length > 0
          ? {
              checklist: task.checklist.slice(0, 40).map((item) => ({
                index: item.index,
                text: clip(item.text, 160),
                done: item.completed,
              })),
            }
          : {}),
        ...(Object.keys(properties).length > 0 ? { properties } : {}),
        ...(captured ? { captured_from_outside: true } : {}),
      },
      sources: [noteSource(memo)],
      untrusted: captured,
    }
  },
}

// ─── list_tasks ──────────────────────────────────────────────────────────────

const TASK_STATUS_FILTERS = ["open", "overdue", "done", "all"] as const

const listTasks: ReadTool = {
  kind: "read",
  name: "list_tasks",
  description:
    "List tasks (task notes and notes with checklists) by state and due date. With a date range, open tasks that are already overdue are included too unless include_overdue is false. Tasks without a date are left out when a range is given.",
  parameters: objectSchema({
    status: { type: "string", enum: [...TASK_STATUS_FILTERS], description: "Default: open." },
    due_from: { type: "string", description: "YYYY-MM-DD, inclusive." },
    due_to: { type: "string", description: "YYYY-MM-DD, inclusive." },
    include_overdue: { type: "boolean" },
    limit: { type: "integer", minimum: 1, maximum: 40 },
  }),
  async run(args, ctx) {
    const rawStatus = strArg(args, "status", 20)
    const status = (TASK_STATUS_FILTERS as readonly string[]).includes(rawStatus)
      ? (rawStatus as (typeof TASK_STATUS_FILTERS)[number])
      : "open"
    const from = dateArg(args, "due_from")
    const to = dateArg(args, "due_to")
    if (from && to && to < from) throw new ToolInputError('"due_to" must not be before "due_from".')
    const includeOverdue = boolArg(args, "include_overdue", true)
    const limit = intArg(args, "limit", { min: 1, max: 40, fallback: 20 })

    const memos = await listNotes({ onlyTasks: true, limit: 1500 })
    const rows = memos
      .map((memo) => ({
        memo,
        task: resolveMemoTaskSummary(memo, { now: ctx.now, timeZone: DEFAULT_NOTES_TIMEZONE }),
      }))
      .filter(({ task }) => {
        if (!task.isTask) return false
        if (status === "open" && task.isCompleted) return false
        if (status === "done" && !task.isCompleted) return false
        if (status === "overdue" && !task.isOverdue) return false
        if (!from && !to) return true
        if (status === "open" && includeOverdue && task.isOverdue) return true
        const key = status === "done" ? (task.targetDateKey ?? null) : task.targetDateKey
        if (!key) return false
        return (!from || key >= from) && (!to || key <= to)
      })
    rows.sort((a, b) => {
      const left = a.task.targetDateKey ?? "9999-99-99"
      const right = b.task.targetDateKey ?? "9999-99-99"
      return left.localeCompare(right) || b.memo.createdAt.getTime() - a.memo.createdAt.getTime()
    })

    const top = rows.slice(0, limit)
    return {
      data: {
        today: ctx.todayKey,
        total: rows.length,
        shown: top.length,
        tasks: top.map(({ memo, task }) => ({
          id: memo.id,
          title: memoTitle(memo),
          ...taskView(task),
          space: memo.space ?? null,
          ...(task.checklistTotal > 0
            ? {
                checklist: {
                  done: task.checklistCompleted,
                  total: task.checklistTotal,
                  open_items: task.checklist
                    .filter((item) => !item.completed)
                    .slice(0, 5)
                    .map((item) => ({ index: item.index, text: clip(item.text, 120) })),
                },
              }
            : {}),
        })),
      },
      sources: top.map(({ memo }) => noteSource(memo)),
      untrusted: top.some(({ memo }) => isCapturedMemo(memo)),
    }
  },
}

// ─── list_schedule ───────────────────────────────────────────────────────────

const listSchedule: ReadTool = {
  kind: "read",
  name: "list_schedule",
  description:
    "List what is on the calendar between two dates: events, meetings and birthdays, with recurring and lunar-calendar events placed on their real dates. Defaults to the next 7 days. Use query to find one event by name over a longer range.",
  parameters: objectSchema({
    from: { type: "string", description: "YYYY-MM-DD, inclusive. Default: today." },
    to: { type: "string", description: "YYYY-MM-DD, inclusive. At most 400 days after from." },
    query: { type: "string", description: "Only entries whose title, place or people match." },
  }),
  async run(args, ctx) {
    const { from, to } = dateRange(args, ctx, { defaultDays: 7, maxDays: 400 })
    const query = fold(strArg(args, "query", 120))
    const [items, people] = await Promise.all([listScheduleItemsWithPeople(), listPeople()])
    let occurrences = projectScheduleOccurrences({
      items,
      people,
      startDateStr: from,
      endDateStr: to,
    })
    if (query) {
      occurrences = occurrences.filter((occurrence) =>
        fold(
          [
            occurrence.title,
            occurrence.location ?? "",
            ...occurrence.attendees.map((person) => `${person.name} ${person.nickname ?? ""}`),
          ].join(" "),
        ).includes(query),
      )
    }
    occurrences.sort(
      (a, b) =>
        a.occurrenceDateStr.localeCompare(b.occurrenceDateStr) ||
        (a.startTime ?? "").localeCompare(b.startTime ?? ""),
    )
    const top = occurrences.slice(0, 60)
    const sources: SourceRef[] = []
    for (const occurrence of top) {
      if (occurrence.scheduleItemId) {
        sources.push({
          type: "event",
          id: occurrence.scheduleItemId,
          title: clip(occurrence.title, 100),
          date: occurrence.occurrenceDateStr,
        })
      } else if (occurrence.personId) {
        sources.push({
          type: "person",
          id: occurrence.personId,
          title: clip(occurrence.title, 100),
        })
      }
    }
    return {
      data: {
        from,
        to,
        total: occurrences.length,
        entries: top.map((occurrence) => ({
          ...(occurrence.scheduleItemId ? { event_id: occurrence.scheduleItemId } : {}),
          ...(occurrence.personId ? { person_id: occurrence.personId } : {}),
          kind: occurrence.source === "mr" ? "meeting" : occurrence.source,
          title: clip(occurrence.title, 140),
          date: occurrence.occurrenceDateStr,
          ...(occurrence.startTime ? { start: occurrence.startTime } : {}),
          ...(occurrence.endTime ? { end: occurrence.endTime } : {}),
          ...(occurrence.spanEndDateStr > occurrence.spanStartDateStr
            ? { spans: `${occurrence.spanStartDateStr} to ${occurrence.spanEndDateStr}` }
            : {}),
          ...(occurrence.mrStatus && occurrence.source === "mr"
            ? { status: occurrence.mrStatus }
            : {}),
          ...(occurrence.location ? { place: clip(occurrence.location, 120) } : {}),
          ...(occurrence.attendees.length > 0
            ? { with: occurrence.attendees.slice(0, 8).map((person) => person.name) }
            : {}),
          ...(occurrence.recurrence !== "none" ? { repeats: occurrence.recurrence } : {}),
          ...(occurrence.lunarBadge ? { lunar: occurrence.lunarBadge } : {}),
          ...(occurrence.yearsCount ? { years: occurrence.yearsCount } : {}),
        })),
      },
      sources,
      // An event does not record where it came from, and its title may have been taken
      // from a mail or a shared page. Birthdays are built from the owner's own people.
      untrusted: top.some((occurrence) => Boolean(occurrence.scheduleItemId)),
    }
  },
}

// ─── find_people ─────────────────────────────────────────────────────────────

const findPeople: ReadTool = {
  kind: "read",
  name: "find_people",
  description:
    "Find people by name, nickname, organisation or tag, with when the owner was last in touch, the last and next meeting, and whether contact is overdue for their usual rhythm. Leave query empty with overdue_only to list who to reach out to.",
  parameters: objectSchema({
    query: { type: "string" },
    overdue_only: { type: "boolean", description: "Only people whose contact is overdue." },
    limit: { type: "integer", minimum: 1, maximum: 20 },
  }),
  async run(args, ctx) {
    const query = fold(strArg(args, "query", 120))
    const overdueOnly = boolArg(args, "overdue_only", false)
    const limit = intArg(args, "limit", { min: 1, max: 20, fallback: 8 })

    const people = await listPeople()
    const matches = people
      .map((person) => ({ person, warmth: computePersonWarmth(person, ctx.todayKey) }))
      .filter(({ person, warmth }) => {
        if (overdueOnly && warmth.status !== "drifting") return false
        if (!query) return true
        const haystack = fold(
          [person.name, person.nickname, person.organization, person.role, ...person.tags].join(
            " ",
          ),
        )
        return query.split(/\s+/).every((word) => haystack.includes(word))
      })
    // An exact name first, then whoever has waited longest.
    matches.sort((a, b) => {
      const exactA = fold(a.person.name) === query || fold(a.person.nickname) === query ? 0 : 1
      const exactB = fold(b.person.name) === query || fold(b.person.nickname) === query ? 0 : 1
      return (
        exactA - exactB ||
        (b.warmth.daysSinceContact ?? -1) - (a.warmth.daysSinceContact ?? -1) ||
        a.person.name.localeCompare(b.person.name)
      )
    })
    const top = matches.slice(0, limit)

    const meetings = new Map<
      string,
      { last?: Record<string, string>; next?: Record<string, string> }
    >()
    for (const { person } of top.slice(0, 6)) {
      const items = (await listScheduleItemsForPerson(person.id)).filter(
        (item) => !(item.kind === "mr" && item.mrStatus === "cancelled"),
      )
      const past = items.filter((item) => item.dateStr <= ctx.todayKey)
      const future = items.filter((item) => item.dateStr > ctx.todayKey)
      const last = past[0]
      const next = future[future.length - 1]
      meetings.set(person.id, {
        ...(last
          ? { last: { event_id: last.id, title: clip(last.title, 100), date: last.dateStr } }
          : {}),
        ...(next
          ? { next: { event_id: next.id, title: clip(next.title, 100), date: next.dateStr } }
          : {}),
      })
    }

    const sources: SourceRef[] = top.map(({ person }) => ({
      type: "person",
      id: person.id,
      title: clip(person.name, 100),
    }))
    for (const entry of meetings.values()) {
      for (const meeting of [entry.last, entry.next]) {
        if (meeting) {
          sources.push({
            type: "event",
            id: meeting.event_id,
            title: meeting.title,
            date: meeting.date,
          })
        }
      }
    }

    return {
      data: {
        today: ctx.todayKey,
        total: matches.length,
        people: top.map(({ person, warmth }) => ({
          id: person.id,
          name: person.name,
          ...(person.nickname ? { nickname: person.nickname } : {}),
          circle: person.circle,
          ...(person.role ? { role: clip(person.role, 80) } : {}),
          ...(person.organization ? { organisation: clip(person.organization, 80) } : {}),
          last_contact: toSaigonDateKey(person.lastContactedAt),
          days_since_contact: warmth.daysSinceContact,
          usual_rhythm_days: person.cadenceDays,
          contact_state: warmth.status,
          ...(person.birthdayMonth && person.birthdayDay
            ? {
                birthday: `${String(person.birthdayMonth).padStart(2, "0")}-${String(person.birthdayDay).padStart(2, "0")}${person.birthdayIsLunar ? " (lunar calendar)" : ""}`,
              }
            : {}),
          ...(meetings.get(person.id)?.last ? { last_meeting: meetings.get(person.id)?.last } : {}),
          ...(meetings.get(person.id)?.next ? { next_meeting: meetings.get(person.id)?.next } : {}),
          ...(person.memoryCue ? { memory_cue: clip(person.memoryCue, 200) } : {}),
          ...(person.notes ? { notes: clip(person.notes, 300) } : {}),
        })),
      },
      sources,
      // Meeting titles, as in list_schedule.
      untrusted: [...meetings.values()].some((entry) => Boolean(entry.last || entry.next)),
    }
  },
}

// ─── list_goals ──────────────────────────────────────────────────────────────

const GOAL_FILTERS = ["active", "at_risk", "achieved", "paused", "all"] as const

const listGoalsTool: ReadTool = {
  kind: "read",
  name: "list_goals",
  description:
    "List goals with their progress, state, period and last check-in. Default: active goals (on track or at risk).",
  parameters: objectSchema({
    state: { type: "string", enum: [...GOAL_FILTERS] },
    limit: { type: "integer", minimum: 1, maximum: 40 },
  }),
  async run(args, ctx) {
    const rawState = strArg(args, "state", 20)
    const state = (GOAL_FILTERS as readonly string[]).includes(rawState)
      ? (rawState as (typeof GOAL_FILTERS)[number])
      : "active"
    const limit = intArg(args, "limit", { min: 1, max: 40, fallback: 20 })
    const goals = (await listGoals({ excludeDropped: true })).filter((goal) => {
      if (state === "all") return true
      if (state === "active") return goal.status === "on_track" || goal.status === "at_risk"
      return goal.status === state
    })
    const top = goals.slice(0, limit)
    return {
      data: {
        total: goals.length,
        goals: top.map((goal) => {
          const staleness = computeGoalStaleness(goal, ctx.todayKey)
          return {
            id: goal.id,
            title: clip(goal.title, 140),
            area: goal.pillar,
            kind: goal.kind,
            period: `${goal.horizon} ${goal.periodKey}`,
            ends: goal.endDateStr,
            state: goal.status,
            progress_percent: computeGoalProgressPercent(goal),
            current: goal.currentValue,
            target: goal.targetValue,
            ...(goal.unit ? { unit: goal.unit } : {}),
            ...(goal.rhythmTarget ? { rhythm: clip(goal.rhythmTarget, 80) } : {}),
            last_checkin: toSaigonDateKey(goal.lastCheckinAt),
            ...(staleness.isStale ? { days_without_checkin: staleness.daysSinceTouch } : {}),
          }
        }),
      },
      sources: top.map((goal) => ({ type: "goal", id: goal.id, title: clip(goal.title, 100) })),
    }
  },
}

// ─── recent_journal ──────────────────────────────────────────────────────────

const recentJournal: ReadTool = {
  kind: "read",
  name: "recent_journal",
  description:
    "Read the most recent journal entries of one kind (day, week, month, quarter or year): headline, mood (1 to 5) and text.",
  parameters: objectSchema({
    kind: { type: "string", enum: [...JOURNAL_HORIZONS], description: "Default: day." },
    limit: { type: "integer", minimum: 1, maximum: 14 },
  }),
  async run(args) {
    const rawKind = strArg(args, "kind", 12)
    const horizon: JournalHorizon = (JOURNAL_HORIZONS as readonly string[]).includes(rawKind)
      ? (rawKind as JournalHorizon)
      : "day"
    const limit = intArg(args, "limit", { min: 1, max: 14, fallback: 7 })
    const entries = await listRecentJournalEntries(horizon, limit)
    return {
      data: {
        kind: horizon,
        entries: entries.map((entry) => ({
          id: entry.id,
          period: entry.periodKey,
          from: entry.startDateStr,
          to: entry.endDateStr,
          headline: clip(entry.headline, 200),
          mood: entry.mood,
          text: clip(entry.body, 700),
          tags: entry.tags.slice(0, 8),
        })),
      },
      sources: entries.map((entry) => ({
        type: "journal",
        id: entry.id,
        title: clip(entry.headline, 100) || entry.periodKey,
        date: entry.periodKey,
        hint: horizon,
      })),
    }
  },
}

// ─── list_renewals ───────────────────────────────────────────────────────────

const listRenewals: ReadTool = {
  kind: "read",
  name: "list_renewals",
  description:
    "List renewals and expiries: notes that carry a renewal, expiry or warranty date (subscriptions, devices, software, documents), between two dates. Defaults to the next 60 days; set include_expired to also get what already passed.",
  parameters: objectSchema({
    from: { type: "string", description: "YYYY-MM-DD, inclusive. Default: today." },
    to: { type: "string", description: "YYYY-MM-DD, inclusive. At most 800 days after from." },
    include_expired: { type: "boolean", description: "Also list dates before today." },
  }),
  async run(args, ctx) {
    const { from, to } = dateRange(args, ctx, { defaultDays: 60, maxDays: 800 })
    const includeExpired = boolArg(args, "include_expired", false)
    const memos = await listNotes({ limit: 3000 })
    const rows: Array<{ memo: MemoItem; key: string; dateKey: string }> = []
    for (const memo of memos) {
      for (const life of readLifecycleDates(memo)) {
        const inRange = life.dateKey >= from && life.dateKey <= to
        const expired = includeExpired && life.dateKey < ctx.todayKey
        if (inRange || expired) rows.push({ memo, key: life.key, dateKey: life.dateKey })
      }
    }
    rows.sort((a, b) => a.dateKey.localeCompare(b.dateKey))
    const top = rows.slice(0, 50)
    return {
      data: {
        today: ctx.todayKey,
        from,
        to,
        total: rows.length,
        items: top.map(({ memo, key, dateKey }) => {
          const custom = (memo.metadata as { custom?: Record<string, unknown> } | null)?.custom
          const details: Record<string, string | number | boolean> = {}
          for (const [name, value] of Object.entries(custom ?? {})) {
            if (name === key || Object.keys(details).length >= 6) continue
            if (typeof value === "string" && value) details[clip(name, 40)] = clip(value, 80)
            else if (typeof value === "number" || typeof value === "boolean") {
              details[clip(name, 40)] = value
            }
          }
          return {
            id: memo.id,
            title: memoTitle(memo),
            space: memo.space ?? null,
            what: clip(key, 60),
            date: dateKey,
            days_from_today: daysBetween(ctx.todayKey, dateKey),
            ...(Object.keys(details).length > 0 ? { details } : {}),
          }
        }),
      },
      sources: top.map(({ memo }) => noteSource(memo)),
      untrusted: top.some(({ memo }) => isCapturedMemo(memo)),
    }
  },
}

export const READ_TOOLS: readonly ReadTool[] = [
  searchNotes,
  getNote,
  listTasks,
  listSchedule,
  findPeople,
  listGoalsTool,
  recentJournal,
  listRenewals,
  // Habits, money and the document vault: `./life.ts`.
  ...LIFE_READ_TOOLS,
]
