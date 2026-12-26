/**
 * Turns notes, schedule items, people and goals into the items a brief, a
 * weekly review or a nudge shows. Pure: no database, no clock of its own.
 *
 * Every function that reads notes drops the ones in a locked Space, also when
 * the caller already filtered them: a brief must never carry a locked title.
 */

import type { GoalSummaryDto } from "../goals/goalHelpers"
import { computeGoalProgressPercent, computeGoalStaleness } from "../goals/goalHelpers"
import { checkinMap, type HabitSummary, habitSchedule } from "../habits/habits"
import { completionRate } from "../habits/streaks"
import { diffDaysIso } from "../lunar/vietnameseLunar"
import type { MemoFilterable } from "../notes/listing"
import {
  DEFAULT_NOTES_TIMEZONE,
  resolveMemoTaskSummary,
  type TaskPriority,
} from "../notes/metadata"
import { buildModuleViewHref } from "../notes/modules"
import { readLifecycleDates } from "../notes/pulse"
import { quickTaskTitle } from "../notes/quickWidgets"
import { shiftDateKey } from "../notes/zonedTime"
import {
  computePersonWarmth,
  type PersonSummaryDto,
  type ScheduleItemDto,
} from "../relationships/peopleHelpers"
import { projectScheduleOccurrences } from "../relationships/scheduleResolver"
import { isVaultDocType } from "../vault/documents"
import {
  BRIEF_LIST_LIMIT,
  type BriefBirthdayItem,
  type BriefDocumentItem,
  type BriefEventItem,
  type BriefGoalItem,
  type BriefHabitItem,
  type BriefList,
  type BriefPersonItem,
  type BriefRenewalItem,
  type BriefTaskItem,
  type ReviewHabitItem,
} from "./types"

/** The note fields a brief reads. `MemoItem` rows satisfy it. */
export interface BriefSourceNote {
  id: string
  content: string
  space: string | null
  metadata: unknown
  isPinned?: boolean
  createdAt?: Date | string
  updatedAt?: Date | string
}

export type LockedSpaces = ReadonlySet<string> | readonly string[] | null | undefined

const TITLE_MAX = 140

function normalizeSpace(name: string | null | undefined): string {
  return (name ?? "").trim().toLowerCase()
}

/** Notes outside every locked Space. Names compare trimmed and case-insensitively. */
export function dropLockedNotes<T extends { space: string | null }>(
  notes: readonly T[],
  locked: LockedSpaces,
): T[] {
  const set = new Set([...(locked ?? [])].map(normalizeSpace).filter(Boolean))
  if (set.size === 0) return [...notes]
  return notes.filter((note) => !set.has(normalizeSpace(note.space)))
}

/** First meaningful line of a note, without heading or checkbox markup. */
export function noteTitle(content: string): string {
  for (const rawLine of content.split("\n")) {
    const line = rawLine
      .trim()
      .replace(/^#{1,6}\s+/, "")
      .replace(/^[-*+]\s+\[[ xX]\]\s+/, "")
      .replace(/^[-*+]\s+/, "")
      .trim()
    if (!line || /^(```|~~~|:::)/.test(line)) continue
    return line.length > TITLE_MAX ? `${line.slice(0, TITLE_MAX - 1)}…` : line
  }
  return ""
}

/** A task's line in a brief: its title without the hashtags that trail it. */
export function taskTitle(content: string): string {
  return quickTaskTitle(noteTitle(content))
}

export function capList<T>(items: readonly T[], limit = BRIEF_LIST_LIMIT): BriefList<T> {
  return { items: items.slice(0, limit), total: items.length }
}

export function daysBetween(fromKey: string, toKey: string): number {
  return diffDaysIso(toKey, fromKey) ?? 0
}

// ─── Links into the app ──────────────────────────────────────────────────────

export function noteUrl(memoId: string): string {
  return `/notes?note=${encodeURIComponent(memoId)}`
}

export function taskUrl(memoId: string): string {
  return `/notes?view=tasks&note=${encodeURIComponent(memoId)}`
}

export function calendarUrl(dateKey: string): string {
  return `/notes?view=calendar&month=${dateKey.slice(0, 7)}&day=${dateKey}`
}

export function personUrl(personId: string): string {
  return `/notes?view=people&person=${encodeURIComponent(personId)}`
}

export function goalUrl(goalId: string): string {
  return `/notes?view=goals&goal=${encodeURIComponent(goalId)}`
}

export function habitUrl(habitId: string): string {
  return buildModuleViewHref("habits", { habit: habitId })
}

// ─── Tasks ───────────────────────────────────────────────────────────────────

const PRIORITY_WEIGHT: Record<TaskPriority, number> = { urgent: 4, high: 3, medium: 2, low: 1 }

function priorityWeight(priority: TaskPriority | null): number {
  return priority ? PRIORITY_WEIGHT[priority] : 0
}

export interface OpenTask extends BriefTaskItem {
  /** Due date, else the scheduled date; `null` for a task without any date. */
  targetDateKey: string | null
}

/** Every open (not done, not cancelled) task note, with its target date. */
export function collectOpenTasks(
  notes: readonly BriefSourceNote[],
  options: { now: Date; todayKey: string; timeZone?: string; lockedSpaces?: LockedSpaces },
): OpenTask[] {
  const timeZone = options.timeZone ?? DEFAULT_NOTES_TIMEZONE
  const out: OpenTask[] = []
  for (const note of dropLockedNotes(notes, options.lockedSpaces)) {
    const summary = resolveMemoTaskSummary(note, { now: options.now, timeZone })
    if (!summary.isTask || summary.isCompleted) continue
    const target = summary.targetDateKey
    out.push({
      memoId: note.id,
      title: taskTitle(note.content),
      dueDateKey: target,
      dueTime: summary.dueTimeLabel,
      overdueDays: target && target < options.todayKey ? daysBetween(target, options.todayKey) : 0,
      priority: summary.priority,
      space: note.space,
      url: taskUrl(note.id),
      targetDateKey: target,
    })
  }
  return out
}

function toTaskItem(task: OpenTask): BriefTaskItem {
  const { targetDateKey: _target, ...item } = task
  return item
}

/** Tasks due today (by time, then priority) and overdue ones (most recent first). */
export function splitDueTasks(
  tasks: readonly OpenTask[],
  todayKey: string,
): { today: BriefTaskItem[]; overdue: BriefTaskItem[] } {
  const today = tasks
    .filter((task) => task.targetDateKey === todayKey)
    .sort(
      (a, b) =>
        (a.dueTime ?? "99:99").localeCompare(b.dueTime ?? "99:99") ||
        priorityWeight(b.priority) - priorityWeight(a.priority) ||
        a.title.localeCompare(b.title),
    )
  const overdue = tasks
    .filter((task) => task.targetDateKey !== null && task.targetDateKey < todayKey)
    .sort(
      (a, b) =>
        a.overdueDays - b.overdueDays ||
        priorityWeight(b.priority) - priorityWeight(a.priority) ||
        a.title.localeCompare(b.title),
    )
  return { today: today.map(toTaskItem), overdue: overdue.map(toTaskItem) }
}

/** Open tasks whose target date falls inside [startKey, endKey], earliest first. */
export function tasksInRange(
  tasks: readonly OpenTask[],
  startKey: string,
  endKey: string,
): BriefTaskItem[] {
  return tasks
    .filter(
      (task) =>
        task.targetDateKey !== null &&
        task.targetDateKey >= startKey &&
        task.targetDateKey <= endKey,
    )
    .sort(
      (a, b) =>
        (a.targetDateKey ?? "").localeCompare(b.targetDateKey ?? "") ||
        priorityWeight(b.priority) - priorityWeight(a.priority) ||
        a.title.localeCompare(b.title),
    )
    .map(toTaskItem)
}

// ─── Renewals and expiries ───────────────────────────────────────────────────

/**
 * Lifecycle dates (renewal, expiry…) between `fromDays` and `toDays` relative to
 * today, soonest first. A negative `fromDays` includes dates already past.
 */
export function collectRenewals(
  notes: readonly BriefSourceNote[],
  options: { todayKey: string; fromDays: number; toDays: number; lockedSpaces?: LockedSpaces },
): BriefRenewalItem[] {
  const out: BriefRenewalItem[] = []
  for (const note of dropLockedNotes(notes, options.lockedSpaces)) {
    for (const life of readLifecycleDates(note as unknown as MemoFilterable)) {
      const daysLeft = diffDaysIso(life.dateKey, options.todayKey)
      if (daysLeft === null || daysLeft < options.fromDays || daysLeft > options.toDays) continue
      out.push({
        memoId: note.id,
        title: noteTitle(note.content),
        propertyKey: life.key,
        dateKey: life.dateKey,
        daysLeft,
        space: note.space,
        url: noteUrl(note.id),
      })
    }
  }
  return out.sort(
    (a, b) =>
      a.dateKey.localeCompare(b.dateKey) ||
      a.title.localeCompare(b.title) ||
      a.propertyKey.localeCompare(b.propertyKey),
  )
}

// ─── Vault documents ─────────────────────────────────────────────────────────

/** The document fields a brief reads. `VaultExpiry` rows satisfy it. */
export interface BriefSourceDocument {
  documentId: string
  title: string
  docType: string
  expiryDateKey: string
  url: string
}

/**
 * Vault documents that expire between `fromDays` and `toDays` relative to
 * today, soonest first. Only the title, type and date are carried on: never
 * the holder, the notes or anything about the files.
 */
export function collectDocumentExpiries(
  documents: readonly BriefSourceDocument[],
  options: { todayKey: string; fromDays: number; toDays: number },
): BriefDocumentItem[] {
  const out: BriefDocumentItem[] = []
  for (const document of documents) {
    const daysLeft = diffDaysIso(document.expiryDateKey, options.todayKey)
    if (daysLeft === null || daysLeft < options.fromDays || daysLeft > options.toDays) continue
    out.push({
      documentId: document.documentId,
      title:
        document.title.length > TITLE_MAX
          ? `${document.title.slice(0, TITLE_MAX - 1)}…`
          : document.title,
      docType: isVaultDocType(document.docType) ? document.docType : "other",
      dateKey: document.expiryDateKey,
      daysLeft,
      url: document.url,
    })
  }
  return out.sort((a, b) => a.dateKey.localeCompare(b.dateKey) || a.title.localeCompare(b.title))
}

// ─── Habits ──────────────────────────────────────────────────────────────────

/**
 * The habits that ask for something on the day their summaries were computed
 * for, plus any already checked that day: those still open first, each group
 * in the owner's saved order. Archived habits are left out.
 */
export function collectHabitsForDay(habits: readonly HabitSummary[]): BriefHabitItem[] {
  const out: BriefHabitItem[] = []
  for (const habit of habits) {
    if (habit.archived) continue
    const state = habit.today
    if (!state.due && state.count === 0) continue
    out.push({
      habitId: habit.id,
      name: habit.name,
      cadence: habit.cadence,
      count: state.count,
      target: state.target,
      done: state.done,
      weekDone: state.weekDone,
      weekTarget: state.weekTarget,
      streak: habit.streak.current,
      streakUnit: habit.streak.unit,
      url: habitUrl(habit.id),
    })
  }
  return [...out.filter((item) => !item.done), ...out.filter((item) => item.done)]
}

/**
 * Each active habit over [startKey, endKey]: complete days out of the days it
 * asked for (a habit that started mid-week is only asked for the days since).
 * Habits that asked for nothing in the range are left out.
 */
export function collectHabitWeek(
  habits: readonly HabitSummary[],
  startKey: string,
  endKey: string,
): ReviewHabitItem[] {
  const out: ReviewHabitItem[] = []
  for (const habit of habits) {
    if (habit.archived) continue
    const rate = completionRate(habitSchedule(habit), checkinMap(habit.checkins), startKey, endKey)
    if (rate.expected === 0) continue
    out.push({
      habitId: habit.id,
      name: habit.name,
      done: rate.done,
      expected: rate.expected,
      streak: habit.streak.current,
      streakUnit: habit.streak.unit,
      url: habitUrl(habit.id),
    })
  }
  return out
}

// ─── Calendar ────────────────────────────────────────────────────────────────

/** Events and meetings on each day of [startKey, endKey]; recurring and lunar ones resolved. */
export function collectEvents(
  scheduleItems: readonly ScheduleItemDto[],
  startKey: string,
  endKey: string,
): BriefEventItem[] {
  return projectScheduleOccurrences({
    items: scheduleItems,
    people: [],
    startDateStr: startKey,
    endDateStr: endKey,
  }).map((occurrence) => ({
    key: occurrence.occurrenceKey,
    kind: occurrence.source === "mr" ? "mr" : "event",
    title: occurrence.title,
    dateKey: occurrence.occurrenceDateStr,
    startTime: occurrence.startTime,
    endTime: occurrence.endTime,
    location: occurrence.location?.trim() || null,
    lunarBadge: occurrence.lunarBadge,
    yearsCount: occurrence.yearsCount,
    people: occurrence.attendees.map((attendee) => attendee.name),
    url: calendarUrl(occurrence.occurrenceDateStr),
  }))
}

/** Birthdays (solar or lunar) on each day of [startKey, endKey], soonest first. */
export function collectBirthdays(
  people: readonly PersonSummaryDto[],
  todayKey: string,
  startKey: string,
  endKey: string,
): BriefBirthdayItem[] {
  return projectScheduleOccurrences({
    items: [],
    people,
    startDateStr: startKey,
    endDateStr: endKey,
  })
    .filter((occurrence) => occurrence.source === "birthday" && occurrence.personId)
    .map((occurrence) => ({
      personId: occurrence.personId as string,
      name: occurrence.attendees[0]?.name ?? occurrence.title,
      dateKey: occurrence.occurrenceDateStr,
      daysUntil: daysBetween(todayKey, occurrence.occurrenceDateStr),
      lunarBadge: occurrence.lunarBadge,
      age: occurrence.yearsCount,
      url: personUrl(occurrence.personId as string),
    }))
}

// ─── People and goals ────────────────────────────────────────────────────────

/** People past their keep-in-touch cadence, the most overdue first. */
export function collectOverduePeople(
  people: readonly PersonSummaryDto[],
  todayKey: string,
): BriefPersonItem[] {
  const out: BriefPersonItem[] = []
  for (const person of people) {
    if (person.isArchived) continue
    const warmth = computePersonWarmth(person, todayKey)
    if (warmth.status !== "drifting" || !person.cadenceDays) continue
    out.push({
      personId: person.id,
      name: person.name,
      daysSinceContact: warmth.daysSinceContact,
      cadenceDays: person.cadenceDays,
      url: personUrl(person.id),
    })
  }
  const overdueBy = (item: BriefPersonItem) =>
    item.daysSinceContact === null ? -1 : item.daysSinceContact - item.cadenceDays
  return out.sort((a, b) => overdueBy(b) - overdueBy(a) || a.name.localeCompare(b.name))
}

/** Goals of the current period that are marked at risk or have gone stale. */
export function collectGoalsNeedingAttention(
  goals: readonly GoalSummaryDto[],
  todayKey: string,
): BriefGoalItem[] {
  const out: BriefGoalItem[] = []
  for (const goal of goals) {
    if (goal.startDateStr > todayKey || goal.endDateStr < todayKey) continue
    const staleness = computeGoalStaleness(goal, todayKey)
    const reason = goal.status === "at_risk" ? "at_risk" : staleness.isStale ? "stale" : null
    if (!reason) continue
    out.push({
      goalId: goal.id,
      title: goal.title,
      reason,
      daysSinceTouch: staleness.daysSinceTouch,
      progressPercent: computeGoalProgressPercent(goal),
      url: goalUrl(goal.id),
    })
  }
  return out.sort(
    (a, b) =>
      (a.reason === "at_risk" ? 0 : 1) - (b.reason === "at_risk" ? 0 : 1) ||
      (b.daysSinceTouch ?? 0) - (a.daysSinceTouch ?? 0) ||
      a.title.localeCompare(b.title),
  )
}

export { shiftDateKey }
