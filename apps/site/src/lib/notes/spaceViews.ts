import type { MemoFilterable } from "./listing"
import { sortMemos } from "./listing"

export type SpaceViewLayout = "grid" | "list" | "table"
export type SpaceViewSortDir = "asc" | "desc"
export type SpaceViewFilterOp =
  | "eq"
  | "neq"
  | "contains"
  | "gt"
  | "gte"
  | "lt"
  | "lte"
  | "empty"
  | "not_empty"
  | "this_month"
  | "this_week"
  | "next_week"
  | "expired"
  | "in_days"

export interface SpaceViewCondition {
  key: string
  op: SpaceViewFilterOp
  value?: string | number | boolean | null
  days?: number
}

export interface SpaceViewFilter {
  search?: string
  conditions: SpaceViewCondition[]
}

export interface SpaceViewSort {
  key: string
  dir: SpaceViewSortDir
}

export type SpaceViewCalc = "none" | "sum" | "avg" | "min" | "max" | "count" | "unique"

export type SpaceViewTotals = Record<string, SpaceViewCalc>

export interface NoteSpaceView {
  id: string
  space: string
  name: string
  layout: SpaceViewLayout
  filter: SpaceViewFilter
  sort: SpaceViewSort
  columns: string[]
  totals: SpaceViewTotals
  sortOrder: number
}

export const BUILTIN_SPACE_VIEW_GRID = "grid"
export const BUILTIN_SPACE_VIEW_LIST = "list"
export const BUILTIN_SPACE_VIEW_TABLE = "table"
export const BUILTIN_SPACE_VIEW_NEW = "new"

export function sanitizeSpaceViewLayout(
  raw: unknown,
  fallback: SpaceViewLayout = "list",
): SpaceViewLayout {
  if (raw === "grid" || raw === "list" || raw === "table") return raw
  return fallback
}

export function resolveSpaceViewLayout(
  viewId: string,
  saved?: Pick<NoteSpaceView, "layout"> | null,
  draftLayout: SpaceViewLayout = "grid",
): SpaceViewLayout {
  if (viewId === BUILTIN_SPACE_VIEW_NEW) return draftLayout
  if (saved) return sanitizeSpaceViewLayout(saved.layout)
  if (viewId === BUILTIN_SPACE_VIEW_TABLE) return "table"
  if (viewId === BUILTIN_SPACE_VIEW_LIST) return "list"
  return "grid"
}

const DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/
const VALID_CALCS = new Set<SpaceViewCalc>(["none", "sum", "avg", "min", "max", "count", "unique"])
const VALID_OPS = new Set<SpaceViewFilterOp>([
  "eq",
  "neq",
  "contains",
  "gt",
  "gte",
  "lt",
  "lte",
  "empty",
  "not_empty",
  "this_month",
  "this_week",
  "next_week",
  "expired",
  "in_days",
])

export function sanitizeSpaceViewFilter(raw: unknown): SpaceViewFilter {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { conditions: [] }
  const rec = raw as Record<string, unknown>
  const conditions: SpaceViewCondition[] = []
  if (Array.isArray(rec.conditions)) {
    for (const item of rec.conditions) {
      if (!item || typeof item !== "object" || Array.isArray(item)) continue
      const cond = item as Record<string, unknown>
      const key = typeof cond.key === "string" ? cond.key.trim() : ""
      const op = typeof cond.op === "string" ? cond.op : ""
      if (!key || !VALID_OPS.has(op as SpaceViewFilterOp)) continue
      const next: SpaceViewCondition = { key, op: op as SpaceViewFilterOp }
      if (
        typeof cond.value === "string" ||
        typeof cond.value === "number" ||
        typeof cond.value === "boolean" ||
        cond.value === null
      ) {
        next.value = cond.value
      }
      if (typeof cond.days === "number" && Number.isFinite(cond.days)) next.days = cond.days
      conditions.push(next)
    }
  }
  return {
    search: typeof rec.search === "string" ? rec.search.trim() : undefined,
    conditions,
  }
}

export function sanitizeSpaceViewSort(raw: unknown): SpaceViewSort {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { key: "createdAt", dir: "desc" }
  }
  const rec = raw as Record<string, unknown>
  const key = typeof rec.key === "string" && rec.key.trim() ? rec.key.trim() : "createdAt"
  const dir = rec.dir === "asc" ? "asc" : "desc"
  return { key, dir }
}

export function sanitizeSpaceViewColumns(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  return Array.from(
    new Set(
      raw
        .filter((col): col is string => typeof col === "string")
        .map((col) => col.trim())
        .filter(Boolean),
    ),
  )
}

export function sanitizeSpaceViewTotals(raw: unknown): SpaceViewTotals {
  const totals: SpaceViewTotals = {}
  if (Array.isArray(raw)) {
    for (const key of sanitizeSpaceViewColumns(raw)) totals[key] = "sum"
    return totals
  }
  if (!raw || typeof raw !== "object") return totals
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    const name = key.trim()
    if (!name || typeof value !== "string" || !VALID_CALCS.has(value as SpaceViewCalc)) continue
    totals[name] = value as SpaceViewCalc
  }
  return totals
}

function readCustom(memo: MemoFilterable): Record<string, unknown> {
  const custom = memo.metadata?.custom
  if (!custom || typeof custom !== "object" || Array.isArray(custom)) return {}
  return custom as Record<string, unknown>
}

function customValue(memo: MemoFilterable, key: string): unknown {
  if (key === "content") return memo.content
  if (key === "space") return memo.space
  if (key === "createdAt") return memo.createdAt
  if (key === "pinned") return memo.isPinned
  return readCustom(memo)[key]
}

function asNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value
  if (typeof value === "string" && value.trim() && Number.isFinite(Number(value)))
    return Number(value)
  return null
}

function asDateKey(value: unknown): string | null {
  if (typeof value === "string" && DATE_ONLY_RE.test(value)) return value
  return null
}

function parseDateKey(dateKey: string): Date {
  const [year, month, day] = dateKey.split("-").map(Number)
  return new Date(Date.UTC(year, month - 1, day))
}

function startOfWeek(dateKey: string): string {
  const date = parseDateKey(dateKey)
  const day = date.getUTCDay()
  const diff = day === 0 ? 6 : day - 1
  date.setUTCDate(date.getUTCDate() - diff)
  return date.toISOString().slice(0, 10)
}

function addDays(dateKey: string, days: number): string {
  const date = parseDateKey(dateKey)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

export function matchesSpaceViewCondition(
  memo: MemoFilterable,
  condition: SpaceViewCondition,
  todayKey: string,
): boolean {
  const value = customValue(memo, condition.key)
  const empty = value === undefined || value === null || value === ""
  if (condition.op === "empty") return empty
  if (condition.op === "not_empty") return !empty
  if (empty) return false

  if (condition.op === "eq") return String(value) === String(condition.value ?? "")
  if (condition.op === "neq") return String(value) !== String(condition.value ?? "")
  if (condition.op === "contains") {
    return String(value)
      .toLowerCase()
      .includes(String(condition.value ?? "").toLowerCase())
  }

  const leftNum = asNumber(value)
  const rightNum = asNumber(condition.value)
  if (leftNum !== null && rightNum !== null) {
    if (condition.op === "gt") return leftNum > rightNum
    if (condition.op === "gte") return leftNum >= rightNum
    if (condition.op === "lt") return leftNum < rightNum
    if (condition.op === "lte") return leftNum <= rightNum
  }

  const dateKey = asDateKey(value)
  if (!dateKey) return false
  if (condition.op === "expired") return dateKey < todayKey
  if (condition.op === "this_month") return dateKey.slice(0, 7) === todayKey.slice(0, 7)
  if (condition.op === "this_week") {
    const start = startOfWeek(todayKey)
    return dateKey >= start && dateKey <= addDays(start, 6)
  }
  if (condition.op === "next_week") {
    const start = addDays(startOfWeek(todayKey), 7)
    return dateKey >= start && dateKey <= addDays(start, 6)
  }
  if (condition.op === "in_days") {
    const days = condition.days ?? 7
    return dateKey >= todayKey && dateKey <= addDays(todayKey, days)
  }
  if (condition.op === "gt") return dateKey > String(condition.value ?? "")
  if (condition.op === "gte") return dateKey >= String(condition.value ?? "")
  if (condition.op === "lt") return dateKey < String(condition.value ?? "")
  if (condition.op === "lte") return dateKey <= String(condition.value ?? "")
  return false
}

export function applySpaceView<T extends MemoFilterable>(
  memos: readonly T[],
  view: Pick<NoteSpaceView, "filter" | "sort">,
  todayKey: string,
): T[] {
  const search = view.filter.search?.trim().toLowerCase() ?? ""
  const filtered = memos.filter((memo) => {
    if (search) {
      const customText = Object.entries(readCustom(memo))
        .map(([key, value]) => `${key} ${value ?? ""}`)
        .join(" ")
        .toLowerCase()
      if (!memo.content.toLowerCase().includes(search) && !customText.includes(search)) return false
    }
    return view.filter.conditions.every((condition) =>
      matchesSpaceViewCondition(memo, condition, todayKey),
    )
  })

  if (!view.sort.key || view.sort.key === "createdAt") {
    const sorted = sortMemos(filtered)
    return view.sort.dir === "asc" ? sorted.reverse() : sorted
  }

  return [...filtered].sort((a, b) => {
    const left = customValue(a, view.sort.key)
    const right = customValue(b, view.sort.key)
    const leftEmpty = left === undefined || left === null || left === ""
    const rightEmpty = right === undefined || right === null || right === ""
    if (leftEmpty && rightEmpty) return a.id.localeCompare(b.id)
    if (leftEmpty) return 1
    if (rightEmpty) return -1
    const leftNum = asNumber(left)
    const rightNum = asNumber(right)
    let cmp = 0
    if (leftNum !== null && rightNum !== null) cmp = leftNum - rightNum
    else cmp = String(left).localeCompare(String(right))
    if (cmp === 0) cmp = a.id.localeCompare(b.id)
    return view.sort.dir === "asc" ? cmp : -cmp
  })
}

export function sumSpaceViewTotals<T extends MemoFilterable>(
  memos: readonly T[],
  keys: readonly string[],
): Record<string, number> {
  const totals: Record<string, number> = {}
  for (const key of keys) {
    totals[key] = 0
    for (const memo of memos) {
      const n = asNumber(readCustom(memo)[key])
      if (n !== null) totals[key] += n
    }
  }
  return totals
}

function columnValues<T extends MemoFilterable>(memos: readonly T[], key: string): unknown[] {
  return memos.map((memo) => customValue(memo, key))
}

export function isNumericSpaceColumn<T extends MemoFilterable>(
  memos: readonly T[],
  key: string,
): boolean {
  if (key === "content" || key === "createdAt" || key === "pinned" || key === "space") return false
  let sawNumber = false
  for (const memo of memos) {
    const types =
      memo.metadata && typeof memo.metadata === "object" && "customTypes" in memo.metadata
        ? ((memo.metadata as { customTypes?: Record<string, string> }).customTypes ?? {})
        : {}
    if (types[key] === "number" || types[key] === "currency") return true
    const value = readCustom(memo)[key]
    if (value === undefined || value === null || value === "") continue
    if (asNumber(value) === null) return false
    sawNumber = true
  }
  return sawNumber
}

export function defaultSpaceViewCalc<T extends MemoFilterable>(
  memos: readonly T[],
  key: string,
): SpaceViewCalc {
  return isNumericSpaceColumn(memos, key) ? "sum" : "unique"
}

export function calculateSpaceViewColumn<T extends MemoFilterable>(
  memos: readonly T[],
  key: string,
  calc: SpaceViewCalc,
): string {
  if (calc === "none") return "—"
  const values = columnValues(memos, key)
  const filled = values.filter((value) => value !== undefined && value !== null && value !== "")
  if (calc === "count") return String(filled.length)
  if (calc === "unique") {
    return String(new Set(filled.map((value) => String(value))).size)
  }
  const numbers = filled.map(asNumber).filter((value): value is number => value !== null)
  if (numbers.length === 0) return "—"
  if (calc === "sum") return formatCalcNumber(numbers.reduce((sum, value) => sum + value, 0))
  if (calc === "avg") {
    return formatCalcNumber(numbers.reduce((sum, value) => sum + value, 0) / numbers.length)
  }
  if (calc === "min") return formatCalcNumber(Math.min(...numbers))
  if (calc === "max") return formatCalcNumber(Math.max(...numbers))
  return "—"
}

function formatCalcNumber(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(2)
}

export function collectSpacePropertyKeys<T extends MemoFilterable>(memos: readonly T[]): string[] {
  const keys = new Set<string>()
  for (const memo of memos) {
    for (const key of Object.keys(readCustom(memo))) keys.add(key)
  }
  return Array.from(keys).sort((a, b) => a.localeCompare(b))
}

export function collectSpaceTotalKeys<T extends MemoFilterable>(memos: readonly T[]): string[] {
  const keys = new Set<string>()
  for (const memo of memos) {
    const custom = readCustom(memo)
    const types =
      memo.metadata && typeof memo.metadata === "object" && "customTypes" in memo.metadata
        ? ((memo.metadata as { customTypes?: Record<string, string> }).customTypes ?? {})
        : {}
    const roles =
      memo.metadata && typeof memo.metadata === "object" && "customRoles" in memo.metadata
        ? ((memo.metadata as { customRoles?: Record<string, string> }).customRoles ?? {})
        : {}
    for (const key of Object.keys(custom)) {
      if (
        types[key] === "currency" ||
        roles[key] === "money" ||
        key === "cost" ||
        key.toLowerCase().includes("cost")
      ) {
        keys.add(key)
      }
    }
  }
  return Array.from(keys).sort((a, b) => a.localeCompare(b))
}
