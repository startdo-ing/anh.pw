/**
 * Turns notes, schedule items, people and goals into the items a brief, a
 * weekly review or a nudge shows. Pure: no database, no clock of its own.
 *
 * Every function that reads notes drops the ones in a locked Space, also when
 * the caller already filtered them: a brief must never carry a locked title.
 */

import type { GoalSummaryDto } from "../goals/goalHelpers"
import { computeGoalProgressPercent, computeGoalStaleness } from "../goals/goalHelpers"
import { diffDaysIso } from "../lunar/vietnameseLunar"
import type { MemoFilterable } from "../notes/listing"
import {
  DEFAULT_NOTES_TIMEZONE,
  resolveMemoTaskSummary,
  type TaskPriority,
} from "../notes/metadata"
import { readLifecycleDates } from "../notes/pulse"
import { shiftDateKey } from "../notes/zonedTime"
import {
  computePersonWarmth,
  type PersonSummaryDto,
  type ScheduleItemDto,
} from "../relationships/peopleHelpers"
import { projectScheduleOccurrences } from "../relationships/scheduleResolver"
import {
  BRIEF_LIST_LIMIT,
  type BriefBirthdayItem,
  type BriefEventItem,
  type BriefGoalItem,
  type BriefList,
  type BriefPersonItem,
  type BriefRenewalItem,
  type BriefTaskItem,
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
      title: noteTitle(note.content),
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
