/**
 * Answers the API's read requests from the copy on the device. Pure.
 */
import {
  dayItemFromSummary,
  type HabitSummary,
  habitDayState,
  habitSchedule,
} from "../habits/habits"
import { computeStreak } from "../habits/streaks"
import { describeInboxContent } from "../inbox/preview"
import { EMPTY_SUGGESTION } from "../inbox/triage"
import {
  filterAndSortMemos,
  getMemoCalendarDateKeys,
  parseNotesQueryParams,
} from "../notes/listing"
import { DEFAULT_NOTES_TIMEZONE, mergeIncomingMemoMetadata } from "../notes/metadata"
import { extractMemoTasks, MEMO_TASK_LINE_RE } from "../notes/taskList"
import { projectScheduleOccurrences } from "../relationships/scheduleResolver"
import type { OfflineMemo, OfflineSnapshot, OutboxItem, TaskStatusPatch } from "./types"

type InboxItem = NonNullable<OfflineSnapshot["inbox"]>["items"][number]

function noteFromItem(item: OutboxItem): OfflineMemo {
  const body = item.body as { content?: string; isPinned?: unknown; space?: unknown }
  const at = new Date(item.createdAt).toISOString()
  return {
    id: item.id,
    content: String(body.content ?? "").trim(),
    visibility: item.body.visibility === "public" ? "public" : "private",
    maturity: typeof item.body.maturity === "string" ? item.body.maturity : "seedling",
    passwordHash: null,
    isPinned: Boolean(body.isPinned),
    isArchived: false,
    space: typeof body.space === "string" && body.space.trim() ? body.space.trim() : null,
    streamScope: item.body.streamScope === "contact" ? "contact" : "main",
    metadata: mergeIncomingMemoMetadata({}, item.body.metadata),
    createdAt: at,
    updatedAt: at,
    deletedAt: null,
  }
}

export function inboxItemFromOutbox(item: OutboxItem): InboxItem {
  const at = new Date(item.createdAt).toISOString()
  const content = String(item.body.text ?? "")
  const source = { kind: "manual" as const, at }
  return {
    id: item.id,
    createdAt: at,
    updatedAt: at,
    content,
    source,
    tags: [],
    ...describeInboxContent(content, null, source),
    suggestion: EMPTY_SUGGESTION,
  }
}

function toggleTask(content: string, index: number, text: string, done: boolean): string {
  const at = extractMemoTasks(content)[index]?.text === text ? index : -1
  if (at < 0) return content
  let seen = 0
  return content
    .split("\n")
    .map((line) => {
      const match = MEMO_TASK_LINE_RE.exec(line)
      if (!match) return line
      return seen++ === at ? `${match[1]}[${done ? "x" : " "}]${match[3]}` : line
    })
    .join("\n")
}

export function withCheckin(
  habit: HabitSummary,
  dateKey: string,
  count: number,
  todayKey: string,
): HabitSummary {
  const checkins = { ...habit.checkins }
  if (count > 0) checkins[dateKey] = count
  else delete checkins[dateKey]
  return habitOnDay({ ...habit, checkins }, todayKey)
}

/** The habit as of `todayKey`, which may be days after the copy was made. */
function habitOnDay(habit: HabitSummary, todayKey: string): HabitSummary {
  const map = new Map(Object.entries(habit.checkins))
  const streak = computeStreak(habitSchedule(habit), map, todayKey)
  return {
    ...habit,
    streak: { ...streak, best: Math.max(streak.best, habit.streak.best) },
    today: habitDayState(habit, map, todayKey),
  }
}

/** The copy with the unsent writes on top. Refused writes are left out: they did not happen. */
export function applyOutbox(
  snapshot: OfflineSnapshot,
  items: readonly OutboxItem[],
  todayKey: string = snapshot.todayKey,
): OfflineSnapshot {
  let { notes, habits, inbox, stats } = snapshot
  if (todayKey !== snapshot.todayKey) habits = habits.map((habit) => habitOnDay(habit, todayKey))

  for (const item of [...items].sort((a, b) => a.seq - b.seq)) {
    if (item.state === "failed") continue
    const targetId = item.url.split("/")[item.kind === "habit.checkin" ? 4 : 3]
    if (item.kind === "note.create") {
      if (notes.some((note) => note.id === item.id)) continue
      const note = noteFromItem(item)
      notes = [note, ...notes]
      stats = {
        ...stats,
        total: stats.total + 1,
        pinnedCount: stats.pinnedCount + (note.isPinned ? 1 : 0),
      }
    } else if (item.kind === "inbox.create") {
      if (!inbox || inbox.items.some((entry) => entry.id === item.id)) continue
      inbox = {
        ...inbox,
        items: [inboxItemFromOutbox(item), ...inbox.items],
        total: inbox.total + 1,
        waiting: inbox.waiting + 1,
        counts: { ...inbox.counts, manual: (inbox.counts.manual ?? 0) + 1 },
      }
    } else if (item.kind === "task.toggle") {
      const { taskIndex, taskText, taskCompleted } = item.body
      notes = notes.map((note) =>
        note.id === targetId
          ? {
              ...note,
              content: toggleTask(
                note.content,
                Number(taskIndex),
                String(taskText),
                taskCompleted === true,
              ),
            }
          : note,
      )
    } else if (item.kind === "task.status") {
      const patch = item.body.taskPatch as TaskStatusPatch
      notes = notes.map((note) =>
        note.id === targetId
          ? {
              ...note,
              metadata: mergeIncomingMemoMetadata(note.metadata, {
                task: { ...(note.metadata?.task ?? {}), enabled: true, ...patch },
              }),
            }
          : note,
      )
    } else {
      habits = habits.map((habit) =>
        habit.id === targetId
          ? withCheckin(habit, String(item.body.dateKey), Number(item.body.count), todayKey)
          : habit,
      )
    }
  }
  return { ...snapshot, todayKey, notes, habits, inbox, stats }
}

function listNotes(url: URL, copy: OfflineSnapshot): Record<string, unknown> | null {
  const query = parseNotesQueryParams(url.searchParams)
  if (query.onlyDeleted) return null
  let matches = filterAndSortMemos(copy.notes, { ...query, searchQuery: query.search })
  const { month } = query
  if (month) {
    matches = matches.filter((note) =>
      getMemoCalendarDateKeys(note, { timeZone: DEFAULT_NOTES_TIMEZONE }).some((key) =>
        key.startsWith(month),
      ),
    )
  }
  return {
    ok: true,
    memos: matches.slice(query.offset, query.offset + query.limit),
    filteredTotal: matches.length,
    stats: copy.stats,
    viewStats: null,
  }
}

function listInbox(url: URL, copy: OfflineSnapshot): Record<string, unknown> | null {
  if (!copy.inbox) return null
  const source = url.searchParams.get("source") ?? ""
  const q = (url.searchParams.get("q") ?? "").trim().toLowerCase()
  const items = copy.inbox.items.filter(
    (item) =>
      (!source || (item.source?.kind ?? "manual") === source) &&
      (!q || item.content.toLowerCase().includes(q)),
  )
  // Nothing can be suggested without the server; the list itself is what counts here.
  return {
    ok: true,
    ...copy.inbox,
    items,
    total: source || q ? items.length : copy.inbox.total,
    status: { ...copy.inbox.status, autoTriage: false },
  }
}

/** The JSON the server would have sent, or null when the copy cannot answer. */
export function answerFromCopy(url: URL, copy: OfflineSnapshot): Record<string, unknown> | null {
  const path = url.pathname
  if (path === "/api/notes") return listNotes(url, copy)
  if (path === "/api/notes/people") {
    if (url.searchParams.get("archived") === "1") return null
    return {
      ok: true,
      people: copy.people,
      scheduleItems: copy.scheduleItems,
      upcomingOccurrences: projectScheduleOccurrences({
        items: copy.scheduleItems,
        people: copy.people,
        startDateStr: copy.todayKey,
        endDateStr: copy.todayKey,
      }),
      todayDateStr: copy.todayKey,
    }
  }
  if (path === "/api/notes/sync/events") {
    const from = url.searchParams.get("from") ?? ""
    const to = url.searchParams.get("to") ?? "9999"
    return {
      ok: true,
      ...copy.external,
      occurrences: copy.external.occurrences.filter(
        (entry) => entry.occurrenceDateStr >= from && entry.occurrenceDateStr <= to,
      ),
    }
  }
  if (path === "/api/notes/habits") {
    return { ok: true, todayKey: copy.todayKey, habits: copy.habits }
  }
  if (path === "/api/notes/habits/today") {
    return {
      ok: true,
      todayKey: copy.todayKey,
      enabled: copy.habitsEnabled,
      habits: copy.habits.map(dayItemFromSummary).filter((habit) => habit.due || habit.count > 0),
    }
  }
  if (path === "/api/notes/inbox") return listInbox(url, copy)
  if (path === "/api/notes/inbox/count") {
    return copy.inbox ? { ok: true, count: copy.inbox.waiting } : null
  }
  const id = /^\/api\/notes\/([0-9a-f-]{36})$/i.exec(path)?.[1]
  if (id) {
    const memo = copy.notes.find((note) => note.id === id)
    return memo ? { ok: true, memo } : null
  }
  return null
}

/** The answer a queued write gets right away, in the shape the server would use. */
export function answerForQueued(
  item: OutboxItem,
  copy: OfflineSnapshot | null,
): Record<string, unknown> {
  const targetId = item.url.split("/")[item.kind === "habit.checkin" ? 4 : 3]
  switch (item.kind) {
    case "note.create":
      return { ok: true, memo: noteFromItem(item), queued: true }
    case "inbox.create":
      return {
        ok: true,
        inInbox: true,
        actionId: "",
        item: inboxItemFromOutbox(item),
        queued: true,
      }
    case "task.toggle":
    case "task.status":
      return { ok: true, memo: copy?.notes.find((note) => note.id === targetId), queued: true }
    case "habit.checkin":
      return {
        ok: true,
        todayKey: copy?.todayKey,
        habit: copy?.habits.find((habit) => habit.id === targetId),
        queued: true,
      }
  }
}
