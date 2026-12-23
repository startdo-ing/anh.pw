import type { MemoFilterable } from "./listing"
import { formatDateKey } from "./metadata"

export type PulseBucket = "expired" | "this_week" | "next_week" | "this_month"

export interface PulseItem {
  memoId: string
  title: string
  space: string | null
  propertyKey: string
  dateKey: string
  bucket: PulseBucket
}

const DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/

function parseDateKey(dateKey: string): Date {
  const [year, month, day] = dateKey.split("-").map(Number)
  return new Date(Date.UTC(year, month - 1, day))
}

function addDays(dateKey: string, days: number): string {
  const date = parseDateKey(dateKey)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

function startOfWeek(dateKey: string): string {
  const date = parseDateKey(dateKey)
  const day = date.getUTCDay()
  const diff = day === 0 ? 6 : day - 1
  date.setUTCDate(date.getUTCDate() - diff)
  return date.toISOString().slice(0, 10)
}

export function readLifecycleDates(memo: MemoFilterable): Array<{ key: string; dateKey: string }> {
  const custom = memo.metadata?.custom
  if (!custom || typeof custom !== "object" || Array.isArray(custom)) return []
  const roles =
    memo.metadata && typeof memo.metadata === "object" && "customRoles" in memo.metadata
      ? ((memo.metadata as { customRoles?: Record<string, string> }).customRoles ?? {})
      : {}
  const types =
    memo.metadata && typeof memo.metadata === "object" && "customTypes" in memo.metadata
      ? ((memo.metadata as { customTypes?: Record<string, string> }).customTypes ?? {})
      : {}
  const out: Array<{ key: string; dateKey: string }> = []
  const hasRoles = Object.keys(roles).length > 0
  for (const [key, value] of Object.entries(custom as Record<string, unknown>)) {
    if (typeof value !== "string" || !DATE_ONLY_RE.test(value)) continue
    const role = roles[key]
    const type = types[key]
    if (role === "lifecycle" || (!hasRoles && (type === "date" || (!role && !type)))) {
      out.push({ key, dateKey: value })
    }
  }
  return out
}

export function classifyPulseBucket(dateKey: string, todayKey: string): PulseBucket | null {
  if (dateKey < todayKey) return "expired"
  const weekStart = startOfWeek(todayKey)
  const weekEnd = addDays(weekStart, 6)
  const nextWeekStart = addDays(weekStart, 7)
  const nextWeekEnd = addDays(weekStart, 13)
  if (dateKey >= todayKey && dateKey <= weekEnd) return "this_week"
  if (dateKey >= nextWeekStart && dateKey <= nextWeekEnd) return "next_week"
  if (dateKey.slice(0, 7) === todayKey.slice(0, 7)) return "this_month"
  return null
}

export function collectPulseItems(memos: readonly MemoFilterable[], todayKey: string): PulseItem[] {
  const items: PulseItem[] = []
  for (const memo of memos) {
    for (const life of readLifecycleDates(memo)) {
      const bucket = classifyPulseBucket(life.dateKey, todayKey)
      if (!bucket) continue
      items.push({
        memoId: memo.id,
        title:
          memo.content
            .split("\n")[0]
            ?.replace(/^#+\s*/, "")
            .trim() || "Untitled",
        space: memo.space,
        propertyKey: life.key,
        dateKey: life.dateKey,
        bucket,
      })
    }
  }
  const order: Record<PulseBucket, number> = {
    expired: 0,
    this_week: 1,
    next_week: 2,
    this_month: 3,
  }
  return items.sort(
    (a, b) => order[a.bucket] - order[b.bucket] || a.dateKey.localeCompare(b.dateKey),
  )
}

export function todayKeyInNotesZone(now = new Date()): string {
  return formatDateKey(now, "Asia/Ho_Chi_Minh")
}

export const DEFAULT_LIFECYCLE_REMINDER_DAYS = [7, 1, 0] as const
