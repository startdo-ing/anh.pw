/**
 * The weekly review of the ISO week that contains `now` (Monday to Sunday):
 * what got done, what was missed, how goals moved, who you saw, a journal
 * prompt and what next week holds. Pure, like `./brief.ts`.
 */
import { computeGoalProgressPercent, type GoalSummaryDto } from "../goals/goalHelpers"
import type { HabitSummary } from "../habits/habits"
import { DEFAULT_NOTES_TIMEZONE, resolveMemoTaskSummary } from "../notes/metadata"
import { isoWeekdayOfDateKey, isoWeekKey, shiftDateKey, zonedNow } from "../notes/zonedTime"
import {
  type PersonSummaryDto,
  type ScheduleItemDto,
  toSaigonDateKey,
} from "../relationships/peopleHelpers"
import {
  type BriefSourceNote,
  capList,
  collectBirthdays,
  collectEvents,
  collectHabitWeek,
  collectOpenTasks,
  collectRenewals,
  daysBetween,
  dropLockedNotes,
  goalUrl,
  type LockedSpaces,
  personUrl,
  tasksInRange,
  taskTitle,
  taskUrl,
} from "./items"
import { REVIEW_PROMPT_COUNT } from "./render"
import {
  BRIEF_DATA_VERSION,
  type BriefTaskItem,
  type ReviewGoalItem,
  type ReviewPersonItem,
  type WeeklyReviewData,
} from "./types"

export interface WeeklyReviewInput {
  now: Date
  timeZone?: string
  /** Must include completed task notes: "done this week" is read from them. */
  notes: readonly BriefSourceNote[]
  lockedSpaces?: LockedSpaces
  scheduleItems: readonly ScheduleItemDto[]
  people: readonly PersonSummaryDto[]
  goals: readonly GoalSummaryDto[]
  /**
   * Habit summaries (`listHabitSummaries`), or `null`/absent while Habits is
   * switched off: the review then has no habit section at all.
   */
  habits?: readonly HabitSummary[] | null
}

/** Monday and Sunday of the ISO week that contains `dateKey`. */
export function weekBounds(dateKey: string): { startDateKey: string; endDateKey: string } {
  const startDateKey = shiftDateKey(dateKey, 1 - isoWeekdayOfDateKey(dateKey))
  return { startDateKey, endDateKey: shiftDateKey(startDateKey, 6) }
}

function inRange(dateKey: string | null, startKey: string, endKey: string): dateKey is string {
  return dateKey !== null && dateKey >= startKey && dateKey <= endKey
}

function collectDoneTasks(
  notes: readonly BriefSourceNote[],
  options: { now: Date; timeZone: string; startKey: string; endKey: string },
): BriefTaskItem[] {
  const out: Array<BriefTaskItem & { doneKey: string }> = []
  for (const note of notes) {
    const summary = resolveMemoTaskSummary(note, { now: options.now, timeZone: options.timeZone })
    if (!summary.isTask || summary.status !== "done") continue
    // A checklist note has no completion time of its own: its last edit stands in.
    const doneKey =
      toSaigonDateKey(summary.completedAt) ??
      toSaigonDateKey(note.updatedAt instanceof Date ? note.updatedAt : (note.updatedAt ?? null))
    if (!inRange(doneKey, options.startKey, options.endKey)) continue
    out.push({
      memoId: note.id,
      title: taskTitle(note.content),
      dueDateKey: summary.targetDateKey,
      dueTime: null,
      overdueDays: 0,
      priority: summary.priority,
      space: note.space,
      url: taskUrl(note.id),
      doneKey,
    })
  }
  return out
    .sort((a, b) => b.doneKey.localeCompare(a.doneKey) || a.title.localeCompare(b.title))
    .map(({ doneKey: _doneKey, ...item }) => item)
}

function collectGoalMovement(
  goals: readonly GoalSummaryDto[],
  startKey: string,
  endKey: string,
): { moved: ReviewGoalItem[]; untouched: number } {
  const moved: ReviewGoalItem[] = []
  let untouched = 0
  for (const goal of goals) {
    if (goal.startDateStr > endKey || goal.endDateStr < startKey) continue
    if (goal.status === "dropped" || goal.status === "paused") continue
    const byTime = [...goal.recentCheckins].sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    const inWeek = byTime.filter((checkin) =>
      inRange(toSaigonDateKey(checkin.createdAt), startKey, endKey),
    )
    if (inWeek.length === 0) {
      if (goal.status === "on_track" || goal.status === "at_risk") untouched += 1
      continue
    }
    const before = byTime.filter((checkin) => (toSaigonDateKey(checkin.createdAt) ?? "") < startKey)
    const baseline = before.length > 0 ? before[before.length - 1] : inWeek[0]
    const delta = inWeek[inWeek.length - 1].valueSnapshot - baseline.valueSnapshot
    moved.push({
      goalId: goal.id,
      title: goal.title,
      checkins: inWeek.length,
      valueDelta: Number.isFinite(delta) ? Math.round(delta * 100) / 100 : null,
      unit: goal.unit,
      progressPercent: computeGoalProgressPercent(goal),
      status: goal.status,
      url: goalUrl(goal.id),
    })
  }
  return {
    moved: moved.sort((a, b) => b.checkins - a.checkins || a.title.localeCompare(b.title)),
    untouched,
  }
}

function collectPeopleSeen(
  people: readonly PersonSummaryDto[],
  startKey: string,
  endKey: string,
): ReviewPersonItem[] {
  const out: ReviewPersonItem[] = []
  for (const person of people) {
    if (person.isArchived) continue
    const dateKey = toSaigonDateKey(person.lastContactedAt)
    if (!inRange(dateKey, startKey, endKey)) continue
    out.push({ personId: person.id, name: person.name, dateKey, url: personUrl(person.id) })
  }
  return out.sort((a, b) => b.dateKey.localeCompare(a.dateKey) || a.name.localeCompare(b.name))
}

export function buildWeeklyReview(input: WeeklyReviewInput): WeeklyReviewData {
  const timeZone = input.timeZone ?? DEFAULT_NOTES_TIMEZONE
  const todayKey = zonedNow(input.now, timeZone).dateKey
  const { startDateKey, endDateKey } = weekBounds(todayKey)
  const weekKey = isoWeekKey(todayKey)
  const nextStart = shiftDateKey(endDateKey, 1)
  const nextEnd = shiftDateKey(endDateKey, 7)

  const notes = dropLockedNotes(input.notes, input.lockedSpaces)
  const open = collectOpenTasks(notes, { now: input.now, todayKey, timeZone })

  const done = collectDoneTasks(notes, {
    now: input.now,
    timeZone,
    startKey: startDateKey,
    endKey: endDateKey,
  })
  // Due this week, up to today, and still open.
  const missed = tasksInRange(
    open,
    startDateKey,
    todayKey < endDateKey ? todayKey : endDateKey,
  ).map((task) => ({
    ...task,
    overdueDays: task.dueDateKey ? Math.max(0, daysBetween(task.dueDateKey, todayKey)) : 0,
  }))
  const goals = collectGoalMovement(input.goals, startDateKey, endDateKey)
  const people = collectPeopleSeen(input.people, startDateKey, endDateKey)
  const habits = input.habits ? collectHabitWeek(input.habits, startDateKey, endDateKey) : null

  // A trip that spans the week is one line (its first day), not one per day.
  const seenEvents = new Set<string>()
  const nextEvents = collectEvents(input.scheduleItems, nextStart, nextEnd).filter((event) => {
    const itemKey = event.key.slice(0, event.key.lastIndexOf(":"))
    if (seenEvents.has(itemKey)) return false
    seenEvents.add(itemKey)
    return true
  })
  const nextTasks = tasksInRange(open, nextStart, nextEnd)
  const nextRenewals = collectRenewals(notes, {
    todayKey,
    fromDays: daysBetween(todayKey, nextStart),
    toDays: daysBetween(todayKey, nextEnd),
  })
  const nextBirthdays = collectBirthdays(input.people, todayKey, nextStart, nextEnd)

  const weekNumber = Number(weekKey.slice(-2)) || 0
  const isEmpty =
    done.length +
      missed.length +
      goals.moved.length +
      goals.untouched +
      (habits?.length ?? 0) +
      people.length +
      nextEvents.length +
      nextTasks.length +
      nextRenewals.length +
      nextBirthdays.length ===
    0

  return {
    version: BRIEF_DATA_VERSION,
    kind: "weekly",
    weekKey,
    startDateKey,
    endDateKey,
    generatedAt: input.now.toISOString(),
    done: capList(done),
    missed: capList(missed),
    goals: capList(goals.moved),
    goalsUntouched: goals.untouched,
    ...(habits ? { habits: capList(habits) } : {}),
    people: capList(people),
    journalPrompt: weekNumber % REVIEW_PROMPT_COUNT,
    journalUrl: `/notes?view=journal&horizon=week&period=${weekKey}`,
    nextWeek: {
      startDateKey: nextStart,
      endDateKey: nextEnd,
      events: capList(nextEvents),
      tasks: capList(nextTasks),
      renewals: capList(nextRenewals),
      birthdays: capList(nextBirthdays),
    },
    isEmpty,
  }
}
