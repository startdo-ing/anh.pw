/** Fixed data for the proactive tests. Not imported by application code. */
import type { GoalSummaryDto } from "../goals/goalHelpers"
import type { HabitSummary } from "../habits/habits"
import type { BriefSections } from "../notes/settings/schema"
import type { PersonSummaryDto, ScheduleItemDto } from "../relationships/peopleHelpers"
import type { BriefSourceDocument, BriefSourceNote } from "./items"

/** Friday 25 December 2026, 07:30 in Vietnam. */
export const FIXED_NOW = new Date("2026-12-25T00:30:00.000Z")
export const FIXED_TODAY = "2026-12-25"

export const ALL_SECTIONS: BriefSections = {
  events: true,
  tasks: true,
  renewals: true,
  goals: true,
  people: true,
  birthdays: true,
  habits: true,
  documents: true,
}

let counter = 0
function nextId(prefix: string): string {
  counter += 1
  return `${prefix}-${String(counter).padStart(4, "0")}`
}

export function note(partial: Partial<BriefSourceNote> & { content: string }): BriefSourceNote {
  return {
    id: nextId("memo"),
    space: null,
    metadata: {},
    isPinned: false,
    createdAt: "2026-12-01T03:00:00.000Z",
    updatedAt: "2026-12-01T03:00:00.000Z",
    ...partial,
  }
}

export function taskNote(
  title: string,
  task: Record<string, unknown>,
  extra: Partial<BriefSourceNote> = {},
): BriefSourceNote {
  return note({ content: title, metadata: { task: { enabled: true, ...task } }, ...extra })
}

export function renewalNote(
  title: string,
  key: string,
  dateKey: string,
  extra: Partial<BriefSourceNote> = {},
): BriefSourceNote {
  return note({
    content: `# ${title}\n\nDetails`,
    metadata: { custom: { [key]: dateKey }, customRoles: { [key]: "lifecycle" } },
    ...extra,
  })
}

export function scheduleItem(
  partial: Partial<ScheduleItemDto> & { title: string },
): ScheduleItemDto {
  return {
    id: nextId("event"),
    kind: "event",
    mrStatus: "draft",
    dateStr: FIXED_TODAY,
    endDateStr: null,
    startTime: null,
    endTime: null,
    recurrence: "none",
    lunarMonth: null,
    lunarDay: null,
    originYear: null,
    location: null,
    agenda: "",
    outcome: "",
    outcomeMemoId: null,
    reminderDays: [],
    color: null,
    attendees: [],
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...partial,
  }
}

export function person(partial: Partial<PersonSummaryDto> & { name: string }): PersonSummaryDto {
  return {
    id: nextId("person"),
    nickname: null,
    salutation: null,
    gender: null,
    isPinned: false,
    avatarUrl: null,
    avatarMediaAssetId: null,
    circle: "close",
    cadenceDays: null,
    role: null,
    organization: null,
    location: null,
    memoryCue: "",
    howWeMet: "",
    introducedByPersonId: null,
    tags: [],
    quickFacts: [],
    birthdayMonth: null,
    birthdayDay: null,
    birthdayYear: null,
    birthdayIsLunar: false,
    notes: "",
    lastContactedAt: null,
    isArchived: false,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...partial,
  }
}

export function goal(partial: Partial<GoalSummaryDto> & { title: string }): GoalSummaryDto {
  return {
    id: nextId("goal"),
    slugKey: "goal",
    why: "",
    pillar: "health",
    kind: "outcome",
    horizon: "quarter",
    periodKey: "2026-Q4",
    startDateStr: "2026-10-01",
    endDateStr: "2026-12-31",
    parentGoalId: null,
    status: "on_track",
    currentValue: 0,
    targetValue: 0,
    unit: "",
    rhythmTarget: null,
    milestones: [],
    notes: "",
    recentCheckins: [],
    lastCheckinAt: null,
    createdAt: "2026-10-01T00:00:00.000Z",
    updatedAt: "2026-12-24T00:00:00.000Z",
    ...partial,
  }
}

/**
 * A daily habit that started on 1 December. `checkins` are what the weekly
 * review counts; `today` and `streak` are what the model computed for the day
 * of the brief, so set them to what the test is about.
 */
export function habit(partial: Partial<HabitSummary> & { name: string }): HabitSummary {
  return {
    id: nextId("habit"),
    icon: "",
    color: null,
    cadence: "daily",
    weekdays: [],
    weeklyTarget: 3,
    dailyTarget: 1,
    goalId: null,
    goalTitle: null,
    startDateKey: "2026-12-01",
    archived: false,
    archivedDateKey: null,
    createdAt: "2026-12-01T00:00:00.000Z",
    checkins: {},
    streak: { current: 0, best: 0, unit: "day" },
    today: { count: 0, target: 1, done: false, due: true, weekDone: 0, weekTarget: 7 },
    ...partial,
  }
}

export function vaultDocument(
  partial: Partial<BriefSourceDocument> & { title: string; expiryDateKey: string },
): BriefSourceDocument {
  const documentId = partial.documentId ?? nextId("doc")
  return {
    documentId,
    docType: "passport",
    url: `/notes?view=money&m_tab=documents&m_doc=${documentId}`,
    ...partial,
  }
}
