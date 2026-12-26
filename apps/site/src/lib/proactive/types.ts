/**
 * Shapes of a stored brief. Locale-neutral on purpose: the data is stored once
 * and rendered in whatever language the reader uses. Pure types: safe to import
 * from Svelte components.
 */
import type { HabitCadence, StreakUnit } from "../habits/streaks"
import type { TaskPriority } from "../notes/metadata"
import type { VaultDocType } from "../vault/documents"
import type { NextRun } from "./schedule"

export const BRIEF_DATA_VERSION = 1
/** Items kept per list. `total` still says how many there were. */
export const BRIEF_LIST_LIMIT = 40

export interface BriefList<T> {
  items: T[]
  total: number
}

export interface BriefEventItem {
  key: string
  kind: "mr" | "event"
  title: string
  dateKey: string
  startTime: string | null
  endTime: string | null
  location: string | null
  /** e.g. "15/08 ÂL" for an event that follows the lunar calendar. */
  lunarBadge: string | null
  /** Anniversary count for a yearly event that has an origin year. */
  yearsCount: number | null
  people: string[]
  url: string
}

export interface BriefTaskItem {
  memoId: string
  title: string
  dueDateKey: string | null
  dueTime: string | null
  /** Whole days past the due date; 0 for a task due today. */
  overdueDays: number
  priority: TaskPriority | null
  space: string | null
  url: string
}

export interface BriefRenewalItem {
  memoId: string
  title: string
  /** The owner's own property name, e.g. "renews" or "hết hạn". */
  propertyKey: string
  dateKey: string
  /** Days until the date; 0 = today, negative = already past. */
  daysLeft: number
  space: string | null
  url: string
}

export interface BriefGoalItem {
  goalId: string
  title: string
  reason: "at_risk" | "stale"
  daysSinceTouch: number | null
  progressPercent: number
  url: string
}

export interface BriefPersonItem {
  personId: string
  name: string
  /** `null` when no contact has ever been logged. */
  daysSinceContact: number | null
  cadenceDays: number
  url: string
}

export interface BriefBirthdayItem {
  personId: string
  name: string
  dateKey: string
  daysUntil: number
  lunarBadge: string | null
  /** The age they turn, when the birth year is known. */
  age: number | null
  url: string
}

/** One habit on the day of the brief. */
export interface BriefHabitItem {
  habitId: string
  name: string
  cadence: HabitCadence
  /** Check-ins logged that day, and how many the day asks for. */
  count: number
  target: number
  done: boolean
  /** Complete days of the ISO week so far, and how many the week asks for. */
  weekDone: number
  weekTarget: number
  /** Current streak, in days or (for a weekly habit) in weeks. */
  streak: number
  streakUnit: StreakUnit
  url: string
}

/**
 * A vault document that expires soon. Only what the page needs: no holder,
 * no notes, nothing about its files. Renderings that leave the app show the
 * type instead of the title (see `./render.ts`).
 */
export interface BriefDocumentItem {
  documentId: string
  title: string
  docType: VaultDocType
  dateKey: string
  /** Days until it expires; 0 = today, negative = already expired. */
  daysLeft: number
  url: string
}

export interface DailyBriefSections {
  events?: { today: BriefList<BriefEventItem>; tomorrow: BriefList<BriefEventItem> }
  tasks?: { today: BriefList<BriefTaskItem>; overdue: BriefList<BriefTaskItem> }
  /** Absent when the section or the Habits feature is switched off. */
  habits?: BriefList<BriefHabitItem>
  renewals?: BriefList<BriefRenewalItem> & { withinDays: number }
  /** Shown in the same block as `renewals`, marked as documents. */
  documents?: BriefList<BriefDocumentItem> & { withinDays: number }
  goals?: BriefList<BriefGoalItem>
  people?: BriefList<BriefPersonItem>
  birthdays?: BriefList<BriefBirthdayItem>
}

export interface DailyBriefData {
  version: typeof BRIEF_DATA_VERSION
  kind: "daily"
  /** The day the brief is for, YYYY-MM-DD in the notes timezone. */
  dateKey: string
  generatedAt: string
  /** A section that is switched off is absent, not empty. */
  sections: DailyBriefSections
  counts: {
    /** Notes waiting in the Inbox, or `null` when that is not known. */
    inboxWaiting: number | null
  }
  /** True when no included section has anything in it. */
  isEmpty: boolean
}

export interface ReviewGoalItem {
  goalId: string
  title: string
  /** Check-ins logged this week. */
  checkins: number
  /** Change of the tracked value across this week's check-ins; `null` when there were none. */
  valueDelta: number | null
  unit: string
  progressPercent: number
  status: string
  url: string
}

/** One habit over the reviewed week. */
export interface ReviewHabitItem {
  habitId: string
  name: string
  /** Complete days this week, out of the days the habit asked for. */
  done: number
  expected: number
  streak: number
  streakUnit: StreakUnit
  url: string
}

export interface ReviewPersonItem {
  personId: string
  name: string
  dateKey: string
  url: string
}

export interface WeeklyReviewData {
  version: typeof BRIEF_DATA_VERSION
  kind: "weekly"
  /** ISO week, e.g. "2026-W52". */
  weekKey: string
  /** Monday and Sunday of the reviewed week. */
  startDateKey: string
  endDateKey: string
  generatedAt: string
  done: BriefList<BriefTaskItem>
  missed: BriefList<BriefTaskItem>
  goals: BriefList<ReviewGoalItem>
  /** Active goals with no check-in this week. */
  goalsUntouched: number
  /** Absent in reviews stored before habits existed, and while Habits is switched off. */
  habits?: BriefList<ReviewHabitItem>
  people: BriefList<ReviewPersonItem>
  /** Index into the journal prompt list (`proactive.review.prompt.<n>`). */
  journalPrompt: number
  journalUrl: string
  nextWeek: {
    startDateKey: string
    endDateKey: string
    events: BriefList<BriefEventItem>
    tasks: BriefList<BriefTaskItem>
    renewals: BriefList<BriefRenewalItem>
    birthdays: BriefList<BriefBirthdayItem>
  }
  isEmpty: boolean
}

export type BriefData = DailyBriefData | WeeklyReviewData

/** A stored brief as the API and the page see it. */
export interface StoredBrief {
  id: string
  kind: "daily" | "weekly"
  periodKey: string
  data: BriefData
  summary: string
  delivered: {
    at?: string
    trigger?: "schedule" | "manual"
    notificationId?: string | null
    channels?: Partial<Record<"inapp" | "telegram" | "webpush", "sent" | "failed" | "skipped">>
  }
  createdAt: string
  updatedAt: string
}

/** What the history list shows for one stored brief. */
export interface BriefHistoryEntry {
  kind: "daily" | "weekly"
  periodKey: string
  createdAt: string
  isEmpty: boolean
  delivered: StoredBrief["delivered"]
}

/** What the settings page shows next to the switches (`GET /api/notes/brief/status`). */
export interface ProactiveStatus {
  now: string
  timezone: string
  daily: { enabled: boolean; next: NextRun; last: StoredBrief["delivered"] | null }
  weekly: { enabled: boolean; next: NextRun; last: StoredBrief["delivered"] | null }
  ai: { configured: boolean; privateAllowed: boolean }
}
