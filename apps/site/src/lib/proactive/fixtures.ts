/** Fixed data for the proactive tests. Not imported by application code. */
import type { GoalSummaryDto } from "../goals/goalHelpers"
import type { BriefSections } from "../notes/settings/schema"
import type { PersonSummaryDto, ScheduleItemDto } from "../relationships/peopleHelpers"
import type { BriefSourceNote } from "./items"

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
