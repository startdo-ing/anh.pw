/**
 * The daily brief, built from data the caller hands in. Pure: the same input
 * always gives the same brief, so it is tested on fixed data. Loading the data
 * is `./collect.ts`; storing and sending is `./deliver.ts`.
 */
import type { GoalSummaryDto } from "../goals/goalHelpers"
import type { HabitSummary } from "../habits/habits"
import { DEFAULT_NOTES_TIMEZONE } from "../notes/metadata"
import type { BriefSections } from "../notes/settings/schema"
import { shiftDateKey, zonedNow } from "../notes/zonedTime"
import type { PersonSummaryDto, ScheduleItemDto } from "../relationships/peopleHelpers"
import {
  type BriefSourceDocument,
  type BriefSourceNote,
  capList,
  collectBirthdays,
  collectDocumentExpiries,
  collectEvents,
  collectGoalsNeedingAttention,
  collectHabitsForDay,
  collectOpenTasks,
  collectOverduePeople,
  collectRenewals,
  type LockedSpaces,
  splitDueTasks,
} from "./items"
import { BRIEF_DATA_VERSION, type DailyBriefData, type DailyBriefSections } from "./types"

export { renderBriefHtml, renderBriefText, renderBriefTitle } from "./render"

/** A renewal that passed this many days ago or less is still listed as expired. */
export const RECENTLY_EXPIRED_DAYS = 7
export const BIRTHDAY_WINDOW_DAYS = 7

export interface DailyBriefInput {
  now: Date
  timeZone?: string
  /** Which sections to include (`settings.brief.sections`). */
  sections: BriefSections
  /** Renewals and expiries within this many days are listed (`settings.brief.renewalDays`). */
  renewalDays: number
  notes: readonly BriefSourceNote[]
  /** Names of the locked Spaces. Their notes are dropped even if they are in `notes`. */
  lockedSpaces?: LockedSpaces
  scheduleItems: readonly ScheduleItemDto[]
  people: readonly PersonSummaryDto[]
  goals: readonly GoalSummaryDto[]
  /** Notes waiting in the Inbox, when the caller knows. */
  inboxWaiting?: number | null
  /**
   * Habit summaries computed for the day of the brief (`listHabitSummaries`).
   * `null` or absent while Habits is switched off (`settings.habits.enabled`):
   * the brief then has no habit section, whatever `sections.habits` says.
   */
  habits?: readonly HabitSummary[] | null
  /** Vault documents with an expiry date (`listVaultExpiries`). */
  documents?: readonly BriefSourceDocument[]
}

function listCount(list: { total: number } | undefined): number {
  return list?.total ?? 0
}

export function buildDailyBrief(input: DailyBriefInput): DailyBriefData {
  const timeZone = input.timeZone ?? DEFAULT_NOTES_TIMEZONE
  const todayKey = zonedNow(input.now, timeZone).dateKey
  const tomorrowKey = shiftDateKey(todayKey, 1)
  const sections: DailyBriefSections = {}

  if (input.sections.events) {
    const events = collectEvents(input.scheduleItems, todayKey, tomorrowKey)
    sections.events = {
      today: capList(events.filter((event) => event.dateKey === todayKey)),
      tomorrow: capList(events.filter((event) => event.dateKey === tomorrowKey)),
    }
  }

  if (input.sections.tasks) {
    const open = collectOpenTasks(input.notes, {
      now: input.now,
      todayKey,
      timeZone,
      lockedSpaces: input.lockedSpaces,
    })
    const due = splitDueTasks(open, todayKey)
    sections.tasks = { today: capList(due.today), overdue: capList(due.overdue) }
  }

  if (input.sections.habits && input.habits) {
    sections.habits = capList(collectHabitsForDay(input.habits))
  }

  const withinDays = Math.max(1, Math.round(input.renewalDays))
  if (input.sections.renewals) {
    sections.renewals = {
      ...capList(
        collectRenewals(input.notes, {
          todayKey,
          fromDays: -RECENTLY_EXPIRED_DAYS,
          toDays: withinDays,
          lockedSpaces: input.lockedSpaces,
        }),
      ),
      withinDays,
    }
  }

  if (input.sections.documents) {
    sections.documents = {
      ...capList(
        collectDocumentExpiries(input.documents ?? [], {
          todayKey,
          fromDays: -RECENTLY_EXPIRED_DAYS,
          toDays: withinDays,
        }),
      ),
      withinDays,
    }
  }

  if (input.sections.goals) {
    sections.goals = capList(collectGoalsNeedingAttention(input.goals, todayKey))
  }

  if (input.sections.people) {
    sections.people = capList(collectOverduePeople(input.people, todayKey))
  }

  if (input.sections.birthdays) {
    sections.birthdays = capList(
      collectBirthdays(
        input.people,
        todayKey,
        todayKey,
        shiftDateKey(todayKey, BIRTHDAY_WINDOW_DAYS),
      ),
    )
  }

  const itemCount =
    listCount(sections.events?.today) +
    listCount(sections.events?.tomorrow) +
    listCount(sections.tasks?.today) +
    listCount(sections.tasks?.overdue) +
    listCount(sections.habits) +
    listCount(sections.renewals) +
    listCount(sections.documents) +
    listCount(sections.goals) +
    listCount(sections.people) +
    listCount(sections.birthdays)

  const inboxWaiting =
    typeof input.inboxWaiting === "number" && input.inboxWaiting >= 0
      ? Math.round(input.inboxWaiting)
      : null

  return {
    version: BRIEF_DATA_VERSION,
    kind: "daily",
    dateKey: todayKey,
    generatedAt: input.now.toISOString(),
    sections,
    counts: { inboxWaiting },
    isEmpty: itemCount === 0 && !inboxWaiting,
  }
}
