export type LifeZoomLevel = "years" | "months" | "weeks" | "days"
export type LifeDefaultZoom = "years" | "months" | "weeks"

export type LifeChapterColor =
  | "indigo"
  | "emerald"
  | "amber"
  | "rose"
  | "sky"
  | "violet"
  | "teal"
  | "coral"

export type LifeMilestoneKind = "milestone" | "bucket"

export type LifeMilestoneCategory =
  | "education"
  | "career"
  | "family"
  | "travel"
  | "health"
  | "creative"
  | "personal"

export interface LifeProfileDto {
  id: string
  birthDateStr: string
  expectedLifespanYears: number
  defaultZoom: LifeDefaultZoom
  motto: string
  updatedAt: string
}

export interface LifeChapterDto {
  id: string
  title: string
  startDateStr: string
  endDateStr: string | null
  color: LifeChapterColor
  description: string
  sortOrder: number
  createdAt: string
  updatedAt: string
}

export interface LifeMilestoneDto {
  id: string
  title: string
  kind: LifeMilestoneKind
  dateStr: string | null
  category: LifeMilestoneCategory
  icon: string
  note: string
  isDone: boolean
  completedDateStr: string | null
  linkedMemoId: string | null
  createdAt: string
  updatedAt: string
}

export interface LifeJournalSnapshot {
  id: string
  horizon: "day" | "week" | "month" | "quarter" | "year"
  periodKey: string
  startDateStr: string
  endDateStr: string
  headline: string
  mood: number | null
}

export interface LifeGoalSnapshot {
  id: string
  title: string
  pillar: string
  status: string
  horizon: "month" | "quarter" | "year"
  periodKey: string
  startDateStr: string
  endDateStr: string
  currentValue: number
  targetValue: number
  unit: string
}

export interface LifePersonSnapshot {
  id: string
  name: string
  nickname: string | null
  avatarUrl: string | null
  circle: "inner" | "close" | "work" | "family" | "acquaintance"
  cadenceDays: number | null
  birthdayYear: number
  birthdayMonth: number | null
  birthdayDay: number | null
  birthdayIsLunar: boolean
  lastContactedAt: string | null
}

export interface LifeActivitySummary {
  memoCountsByYear: Record<string, number>
  memoCountsByMonth: Record<string, number>
  memoCountsByDay: Record<string, number>
  journalEntries: LifeJournalSnapshot[]
  goals: LifeGoalSnapshot[]
}

export interface LifeCalendarWorkspace {
  profile: LifeProfileDto | null
  chapters: LifeChapterDto[]
  milestones: LifeMilestoneDto[]
  activity: LifeActivitySummary
  people: LifePersonSnapshot[]
}

export const LIFE_CHAPTER_COLORS: readonly LifeChapterColor[] = [
  "indigo",
  "emerald",
  "amber",
  "rose",
  "sky",
  "violet",
  "teal",
  "coral",
] as const

export const LIFE_CHAPTER_PALETTE: Record<
  LifeChapterColor,
  { label: string; fill: string; fillSoft: string; border: string; text: string }
> = {
  indigo: {
    label: "Indigo",
    fill: "#6366f1",
    fillSoft: "rgba(99, 102, 241, 0.22)",
    border: "rgba(99, 102, 241, 0.55)",
    text: "#4338ca",
  },
  emerald: {
    label: "Emerald",
    fill: "#10b981",
    fillSoft: "rgba(16, 185, 129, 0.22)",
    border: "rgba(16, 185, 129, 0.55)",
    text: "#047857",
  },
  amber: {
    label: "Amber",
    fill: "#f59e0b",
    fillSoft: "rgba(245, 158, 11, 0.24)",
    border: "rgba(245, 158, 11, 0.55)",
    text: "#b45309",
  },
  rose: {
    label: "Rose",
    fill: "#f43f5e",
    fillSoft: "rgba(244, 63, 94, 0.22)",
    border: "rgba(244, 63, 94, 0.55)",
    text: "#be123c",
  },
  sky: {
    label: "Sky",
    fill: "#0ea5e9",
    fillSoft: "rgba(14, 165, 233, 0.22)",
    border: "rgba(14, 165, 233, 0.55)",
    text: "#0369a1",
  },
  violet: {
    label: "Violet",
    fill: "#8b5cf6",
    fillSoft: "rgba(139, 92, 246, 0.22)",
    border: "rgba(139, 92, 246, 0.55)",
    text: "#6d28d9",
  },
  teal: {
    label: "Teal",
    fill: "#14b8a6",
    fillSoft: "rgba(20, 184, 166, 0.22)",
    border: "rgba(20, 184, 166, 0.55)",
    text: "#0f766e",
  },
  coral: {
    label: "Coral",
    fill: "#f97316",
    fillSoft: "rgba(249, 115, 22, 0.22)",
    border: "rgba(249, 115, 22, 0.55)",
    text: "#c2410c",
  },
}

export const LIFE_MILESTONE_CATEGORIES: readonly LifeMilestoneCategory[] = [
  "personal",
  "education",
  "career",
  "family",
  "travel",
  "health",
  "creative",
] as const

export const LIFE_MILESTONE_CATEGORY_META: Record<
  LifeMilestoneCategory,
  { label: string; defaultIcon: string }
> = {
  personal: { label: "Personal", defaultIcon: "★" },
  education: { label: "Education", defaultIcon: "🎓" },
  career: { label: "Career", defaultIcon: "💼" },
  family: { label: "Family", defaultIcon: "♥" },
  travel: { label: "Travel", defaultIcon: "✈" },
  health: { label: "Health", defaultIcon: "⚡" },
  creative: { label: "Creative", defaultIcon: "✦" },
}

const VALID_COLORS = new Set<string>(LIFE_CHAPTER_COLORS)
const VALID_CATEGORIES = new Set<string>(LIFE_MILESTONE_CATEGORIES)
const VALID_DEFAULT_ZOOMS = new Set<string>(["years", "months", "weeks"])
const VALID_KINDS = new Set<string>(["milestone", "bucket"])
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

export function isLifeChapterColor(value: unknown): value is LifeChapterColor {
  return typeof value === "string" && VALID_COLORS.has(value)
}

export function isLifeMilestoneCategory(value: unknown): value is LifeMilestoneCategory {
  return typeof value === "string" && VALID_CATEGORIES.has(value)
}

export function isLifeDefaultZoom(value: unknown): value is LifeDefaultZoom {
  return typeof value === "string" && VALID_DEFAULT_ZOOMS.has(value)
}

export function isLifeMilestoneKind(value: unknown): value is LifeMilestoneKind {
  return typeof value === "string" && VALID_KINDS.has(value)
}

export function isValidIsoDateStr(value: unknown): value is string {
  if (typeof value !== "string" || !DATE_RE.test(value)) return false
  const [y, m, d] = value.split("-").map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d))
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d
}
