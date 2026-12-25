/**
 * Counts behind the starter questions of the assistant view ("5 tasks are due
 * this week"). Computed on the server from the owner's data, locked Spaces
 * excluded, and shown only in the owner's browser: nothing here goes to the AI
 * provider, so it works before the consent switch is on.
 */
import { listGoals } from "../models/goals"
import { listPeople, listScheduleItemsWithPeople } from "../models/relationships"
import { DEFAULT_NOTES_TIMEZONE, resolveMemoTaskSummary } from "../notes/metadata"
import { listMemosForAutomation } from "../notes/privateScope"
import { readLifecycleDates } from "../notes/pulse"
import { shiftDateKey, zonedNow } from "../notes/zonedTime"
import { computePersonWarmth } from "../relationships/peopleHelpers"
import { projectScheduleOccurrences } from "../relationships/scheduleResolver"
import type { StarterCounts } from "./types"

export const EMPTY_STARTER_COUNTS: StarterCounts = {
  tasksDueThisWeek: 0,
  tasksOverdue: 0,
  eventsThisWeek: 0,
  renewalsNext30Days: 0,
  peopleToContact: 0,
  activeGoals: 0,
}

export async function computeStarterCounts(now = new Date()): Promise<StarterCounts> {
  const zoned = zonedNow(now, DEFAULT_NOTES_TIMEZONE)
  const today = zoned.dateKey
  const weekEnd = shiftDateKey(today, 7 - zoned.isoWeekday)
  const in30Days = shiftDateKey(today, 30)

  const [taskMemos, allMemos, people, items, goals] = await Promise.all([
    listMemosForAutomation({ onlyTasks: true, limit: 1500 }),
    listMemosForAutomation({ limit: 3000 }),
    listPeople(),
    listScheduleItemsWithPeople(),
    listGoals({ excludeDropped: true }),
  ])

  let tasksDueThisWeek = 0
  let tasksOverdue = 0
  for (const memo of taskMemos) {
    const task = resolveMemoTaskSummary(memo, { now, timeZone: DEFAULT_NOTES_TIMEZONE })
    if (!task.isTask || task.isCompleted) continue
    if (task.isOverdue) tasksOverdue += 1
    else if (task.targetDateKey && task.targetDateKey >= today && task.targetDateKey <= weekEnd) {
      tasksDueThisWeek += 1
    }
  }

  let renewalsNext30Days = 0
  for (const memo of allMemos) {
    for (const life of readLifecycleDates(memo)) {
      if (life.dateKey >= today && life.dateKey <= in30Days) renewalsNext30Days += 1
    }
  }

  const eventsThisWeek = projectScheduleOccurrences({
    items,
    people,
    startDateStr: today,
    endDateStr: weekEnd,
  }).length

  return {
    tasksDueThisWeek,
    tasksOverdue,
    eventsThisWeek,
    renewalsNext30Days,
    peopleToContact: people.filter(
      (person) => computePersonWarmth(person, today).status === "drifting",
    ).length,
    activeGoals: goals.filter((goal) => goal.status === "on_track" || goal.status === "at_risk")
      .length,
  }
}
