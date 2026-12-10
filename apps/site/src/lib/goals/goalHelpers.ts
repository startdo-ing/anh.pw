import { diffDaysIso } from "../lunar/vietnameseLunar"
import { normalizeSearchFold, toSaigonDateKey } from "../relationships/peopleHelpers"

export const GOAL_PILLARS = ["health", "craft", "relationships", "finance", "mind", "play"] as const
export type GoalPillar = (typeof GOAL_PILLARS)[number]

export const GOAL_KINDS = ["outcome", "rhythm"] as const
export type GoalKind = (typeof GOAL_KINDS)[number]

export const GOAL_HORIZONS = ["month", "quarter", "year"] as const
export type GoalHorizon = (typeof GOAL_HORIZONS)[number]

export const GOAL_STATUSES = ["on_track", "at_risk", "paused", "achieved", "dropped"] as const
export type GoalStatus = (typeof GOAL_STATUSES)[number]

export interface GoalMilestone {
  id: string
  title: string
  done: boolean
}

export interface GoalCheckinDto {
  id: string
  goalId: string
  periodKey: string
  status: GoalStatus
  valueSnapshot: number
  note: string
  createdAt: string
}

export interface GoalSummaryDto {
  id: string
  title: string
  slugKey: string
  why: string
  pillar: GoalPillar
  kind: GoalKind
  horizon: GoalHorizon
  periodKey: string
  startDateStr: string
  endDateStr: string
  parentGoalId: string | null
  status: GoalStatus
  currentValue: number
  targetValue: number
  unit: string
  rhythmTarget: string | null
  milestones: GoalMilestone[]
  notes: string
  recentCheckins: GoalCheckinDto[]
  lastCheckinAt: string | null
  createdAt: string
  updatedAt: string
}

export const GOAL_PILLAR_META: Record<GoalPillar, { icon: string; label: string }> = {
  health: { icon: "🏃", label: "Health & Energy" },
  craft: { icon: "🛠️", label: "Craft & Career" },
  relationships: { icon: "🤝", label: "Relationships" },
  finance: { icon: "💰", label: "Finance" },
  mind: { icon: "🧘", label: "Inner Life & Learning" },
  play: { icon: "🎨", label: "Play & Adventure" },
}

export const GOAL_STATUS_META: Record<GoalStatus, { icon: string; label: string }> = {
  on_track: { icon: "🟢", label: "On Track" },
  at_risk: { icon: "🟠", label: "At Risk" },
  paused: { icon: "⏸️", label: "Paused" },
  achieved: { icon: "🏆", label: "Achieved" },
  dropped: { icon: "✕", label: "Dropped" },
}

export const GOAL_KIND_META: Record<GoalKind, { icon: string; label: string }> = {
  outcome: { icon: "🎯", label: "Outcome / Milestone" },
  rhythm: { icon: "🔁", label: "Rhythm / Habit" },
}

export function isGoalPillar(value: unknown): value is GoalPillar {
  return typeof value === "string" && (GOAL_PILLARS as readonly string[]).includes(value)
}

export function isGoalKind(value: unknown): value is GoalKind {
  return typeof value === "string" && (GOAL_KINDS as readonly string[]).includes(value)
}

export function isGoalHorizon(value: unknown): value is GoalHorizon {
  return typeof value === "string" && (GOAL_HORIZONS as readonly string[]).includes(value)
}

export function isGoalStatus(value: unknown): value is GoalStatus {
  return typeof value === "string" && (GOAL_STATUSES as readonly string[]).includes(value)
}

/** Convert a goal title or custom handle into a clean lowercase `^slug-key`. */
export function buildGoalSlugKey(raw: string): string {
  const folded = normalizeSearchFold(raw)
    .replace(/^\^/, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 36)
    .replace(/-+$/g, "")
  return folded || "goal"
}

/** Compute normalized 0..100 completion percentage from targetValue or milestones fallback. */
export function computeGoalProgressPercent(goal: {
  currentValue: number
  targetValue: number
  milestones?: readonly GoalMilestone[]
}): number {
  if (goal.targetValue > 0) {
    return Math.min(100, Math.max(0, Math.round((goal.currentValue / goal.targetValue) * 100)))
  }
  if (goal.milestones && goal.milestones.length > 0) {
    const doneCount = goal.milestones.filter((m) => m.done).length
    return Math.round((doneCount / goal.milestones.length) * 100)
  }
  return 0
}

/** Detect active goals that have not been updated or checked in for 14+ days. */
export function computeGoalStaleness(
  goal: { status: GoalStatus; updatedAt: string; lastCheckinAt: string | null },
  todayDateStr: string,
): { isStale: boolean; daysSinceTouch: number | null; label: string | null } {
  if (goal.status !== "on_track" && goal.status !== "at_risk") {
    return { isStale: false, daysSinceTouch: null, label: null }
  }
  const checkinDate = toSaigonDateKey(goal.lastCheckinAt)
  const updatedDate = toSaigonDateKey(goal.updatedAt)
  const latestTouch =
    checkinDate && updatedDate
      ? checkinDate >= updatedDate
        ? checkinDate
        : updatedDate
      : (checkinDate ?? updatedDate)
  if (!latestTouch) {
    return { isStale: false, daysSinceTouch: null, label: null }
  }

  const rawDiff = diffDaysIso(todayDateStr, latestTouch)
  if (rawDiff === null) return { isStale: false, daysSinceTouch: null, label: null }
  const daysSinceTouch = Math.max(0, rawDiff)
  if (daysSinceTouch >= 14) {
    return {
      isStale: true,
      daysSinceTouch,
      label: `No check-in in ${daysSinceTouch}d`,
    }
  }
  return { isStale: false, daysSinceTouch, label: null }
}

/** Extract unique lowercase `^goal-slug` tokens from markdown while ignoring math exponents like `2^10`. */
export function extractGoalMentionSlugs(markdown: string): string[] {
  if (!markdown?.includes("^")) return []
  const re = /(?:^|[\s(])\^([a-z0-9][a-z0-9_-]{1,39})(?=$|[\s.,;!?:)\]])/gim
  const seen = new Set<string>()
  const out: string[] = []
  for (const match of markdown.matchAll(re)) {
    const slug = match[1]?.toLowerCase()
    if (!slug || seen.has(slug)) continue
    seen.add(slug)
    out.push(slug)
  }
  return out
}
