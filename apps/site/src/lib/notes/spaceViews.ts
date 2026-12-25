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
  /** Property the rows are grouped by before sorting within each group. */
  groupBy?: string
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
  const groupBy = typeof rec.groupBy === "string" ? rec.groupBy.trim().slice(0, 120) : ""
  return groupBy ? { key, dir, groupBy } : { key, dir }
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
  /** `amount` formats money results like the column's cells (optionally always with cents). */
  format: { amount?: boolean; alwaysCents?: boolean; locale?: string } = {},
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
  const show = (value: number) =>
    format.amount
      ? formatSpaceAmount(value, format.locale, format.alwaysCents)
      : formatSpaceNumber(value, format.locale)
  if (calc === "sum") return show(numbers.reduce((sum, value) => sum + value, 0))
  if (calc === "avg") {
    return show(numbers.reduce((sum, value) => sum + value, 0) / numbers.length)
  }
  if (calc === "min") return show(Math.min(...numbers))
  if (calc === "max") return show(Math.max(...numbers))
  return "—"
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

// ─── Presentation helpers (pure; shared by the table, list and grid chips) ─────

export type SpaceColumnType = "text" | "number" | "boolean" | "date" | "select" | "currency" | "url"

const SPACE_COLUMN_TYPES = new Set<SpaceColumnType>([
  "text",
  "number",
  "boolean",
  "date",
  "select",
  "currency",
  "url",
])

const HTTP_URL_RE = /^https?:\/\/\S+$/i

function readStringMap(memo: MemoFilterable, field: "customTypes" | "customRoles") {
  const raw = memo.metadata?.[field]
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {}
  return raw as Record<string, unknown>
}

function inferSpaceValueType(value: unknown): SpaceColumnType | null {
  if (value === undefined || value === null || value === "") return null
  if (typeof value === "boolean") return "boolean"
  if (typeof value === "number") return "number"
  if (typeof value !== "string") return "text"
  if (DATE_ONLY_RE.test(value)) return "date"
  if (HTTP_URL_RE.test(value)) return "url"
  if (asNumber(value) !== null) return "number"
  return "text"
}

/**
 * Decide how each property column should be rendered.
 * A declared type (`metadata.customTypes`) wins; otherwise the type is inferred
 * from the values, falling back to text when notes disagree.
 */
export function resolveSpaceColumnTypes<T extends MemoFilterable>(
  memos: readonly T[],
  keys: readonly string[],
): Record<string, SpaceColumnType> {
  const out: Record<string, SpaceColumnType> = {}
  for (const key of keys) {
    const declared = new Map<SpaceColumnType, number>()
    const inferred = new Set<SpaceColumnType>()
    for (const memo of memos) {
      const type = readStringMap(memo, "customTypes")[key]
      if (typeof type === "string" && SPACE_COLUMN_TYPES.has(type as SpaceColumnType)) {
        declared.set(type as SpaceColumnType, (declared.get(type as SpaceColumnType) ?? 0) + 1)
      }
      const guess = inferSpaceValueType(readCustom(memo)[key])
      if (guess) inferred.add(guess)
    }
    if (declared.size > 0) {
      out[key] = [...declared.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "text"
    } else if (inferred.size === 1) {
      out[key] = [...inferred][0] ?? "text"
    } else {
      out[key] = "text"
    }
  }
  return out
}

/** Property keys that drive lifecycle reminders (renewals, expiries, warranties). */
export function collectLifecycleKeys<T extends MemoFilterable>(memos: readonly T[]): Set<string> {
  const keys = new Set<string>()
  for (const memo of memos) {
    const roles = readStringMap(memo, "customRoles")
    const types = readStringMap(memo, "customTypes")
    const hasRoles = Object.keys(roles).length > 0
    for (const [key, value] of Object.entries(readCustom(memo))) {
      if (typeof value !== "string" || !DATE_ONLY_RE.test(value)) continue
      const role = roles[key]
      const type = types[key]
      if (role === "lifecycle" || (!hasRoles && (type === "date" || (!role && !type)))) {
        keys.add(key)
      }
    }
  }
  return keys
}

/** Read a column value from a note (built-in pseudo columns included). */
export function readSpaceValue(memo: MemoFilterable, key: string): unknown {
  return customValue(memo, key)
}

/** First meaningful line of a note with Markdown markers and trailing #tags removed. */
export function noteTitle(content: string): string {
  for (const raw of content.split("\n")) {
    const line = cleanMarkdownLine(raw)
    if (line) return line
  }
  return "Untitled"
}

/** A short plain-text preview of everything after the title line. */
export function notePreview(content: string, maxLength = 140): string {
  const lines = content.split("\n")
  const parts: string[] = []
  let sawTitle = false
  for (const raw of lines) {
    const line = cleanMarkdownLine(raw)
    if (!line) continue
    if (!sawTitle) {
      sawTitle = true
      continue
    }
    parts.push(line)
    if (parts.join(" ").length >= maxLength) break
  }
  const text = parts.join(" ")
  return text.length > maxLength ? `${text.slice(0, maxLength - 1).trimEnd()}…` : text
}

function cleanMarkdownLine(raw: string): string {
  return raw
    .replace(/^\s{0,3}(#{1,6}\s+|>\s?|[-*+]\s+(\[[ xX]\]\s+)?|\d+[.)]\s+)/, "")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/\[\[[a-z]+:[0-9a-f-]+(?:\|([^\]]+))?\]\]/gi, "$1")
    .replace(/(\*\*|__|~~|`)/g, "")
    .replace(/(^|\s)#[\p{L}\p{N}_/-]+/gu, "$1")
    .replace(/\s+/g, " ")
    .trim()
}

/** Locale number with grouping and at most two decimals (no trailing noise). */
export function formatSpaceNumber(value: number, locale?: string): string {
  return new Intl.NumberFormat(locale, {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(value)
}

/**
 * Money without a currency code: two decimals unless it is a whole amount.
 * Pass `alwaysCents` when other amounts in the same column have cents, so the
 * column lines up ("100.00" above "12.50") instead of looking ragged.
 */
export function formatSpaceAmount(value: number, locale?: string, alwaysCents = false): string {
  const whole = Number.isInteger(value)
  return new Intl.NumberFormat(locale, {
    minimumFractionDigits: whole && !alwaysCents ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(value)
}

/** Currency columns in which at least one amount has cents. */
export function collectFractionalAmountKeys<T extends MemoFilterable>(
  memos: readonly T[],
  types: Record<string, SpaceColumnType>,
): Set<string> {
  const keys = new Set<string>()
  for (const memo of memos) {
    for (const [key, value] of Object.entries(readCustom(memo))) {
      if (types[key] !== "currency" || keys.has(key)) continue
      const amount = asNumber(value)
      if (amount !== null && !Number.isInteger(amount)) keys.add(key)
    }
  }
  return keys
}

/** "Jan 4, 2027" for a YYYY-MM-DD key, without time-zone drift. */
export function formatSpaceDate(dateKey: string, locale?: string, todayKey?: string): string {
  const date = parseDateKey(dateKey)
  const sameYear = todayKey ? dateKey.slice(0, 4) === todayKey.slice(0, 4) : false
  return new Intl.DateTimeFormat(locale, {
    month: "short",
    day: "numeric",
    ...(sameYear ? {} : { year: "numeric" }),
    timeZone: "UTC",
  }).format(date)
}

export type SpaceDateTone = "expired" | "today" | "soon" | "upcoming" | "past"

export interface SpaceDateDistance {
  days: number
  /** "today", "tomorrow", "in 5 days", "3 weeks ago"… */
  label: string
  tone: SpaceDateTone
}

function daysBetweenKeys(fromKey: string, toKey: string): number {
  return Math.round((parseDateKey(toKey).getTime() - parseDateKey(fromKey).getTime()) / 86_400_000)
}

function pluralize(count: number, unit: string): string {
  return `${count} ${unit}${count === 1 ? "" : "s"}`
}

/**
 * How far a date is from today, in words.
 * `lifecycle` dates (renewals, expiries) read as expired/soon; ordinary dates in
 * the past (a purchase date) are simply "past".
 */
export function describeSpaceDate(
  dateKey: string,
  todayKey: string,
  lifecycle = false,
): SpaceDateDistance {
  const days = daysBetweenKeys(todayKey, dateKey)
  const distance = Math.abs(days)
  let span: string
  if (distance < 14) span = pluralize(distance, "day")
  else if (distance < 60) span = pluralize(Math.round(distance / 7), "week")
  else if (distance < 730) span = pluralize(Math.round(distance / 30.44), "month")
  else span = pluralize(Math.round(distance / 365.25), "year")

  if (days === 0) return { days, label: "today", tone: lifecycle ? "today" : "upcoming" }
  if (days === 1) return { days, label: "tomorrow", tone: lifecycle ? "soon" : "upcoming" }
  if (days === -1) return { days, label: "yesterday", tone: lifecycle ? "expired" : "past" }
  if (days > 0) {
    return { days, label: `in ${span}`, tone: lifecycle && days <= 7 ? "soon" : "upcoming" }
  }
  return { days, label: `${span} ago`, tone: lifecycle ? "expired" : "past" }
}

/** Hostname (without www.) for compact link cells; null when the value is not an http(s) URL. */
export function spaceUrlHost(value: unknown): string | null {
  if (typeof value !== "string" || !HTTP_URL_RE.test(value.trim())) return null
  try {
    return new URL(value.trim()).hostname.replace(/^www\./, "")
  } catch {
    return null
  }
}

/** Plain-text rendering of a cell (used for titles, tooltips and list chips). */
export function formatSpaceCellText(
  value: unknown,
  type: SpaceColumnType,
  options: { locale?: string; todayKey?: string; alwaysCents?: boolean } = {},
): string {
  if (value === undefined || value === null || value === "") return ""
  if (type === "boolean" || typeof value === "boolean") {
    return value === true || value === "true" ? "Yes" : "No"
  }
  if (type === "currency") {
    const n = asNumber(value)
    return n === null ? String(value) : formatSpaceAmount(n, options.locale, options.alwaysCents)
  }
  if (type === "number") {
    const n = asNumber(value)
    return n === null ? String(value) : formatSpaceNumber(n, options.locale)
  }
  if (type === "date") {
    const key = asDateKey(value)
    return key ? formatSpaceDate(key, options.locale, options.todayKey) : String(value)
  }
  if (type === "url") return spaceUrlHost(value) ?? String(value)
  return String(value)
}

/** Stable palette slot (0 … slots-1) for a select value, so "Cloud" is always the same colour. */
export function spaceChipHue(value: string, slots = 6): number {
  let hash = 0
  for (const char of value.trim().toLowerCase()) {
    hash = (hash * 31 + (char.codePointAt(0) ?? 0)) >>> 0
  }
  return hash % Math.max(1, slots)
}

export interface SpaceMemoGroup<T> {
  /** Raw group value as a string; "" for notes without a value. */
  value: string
  label: string
  memos: T[]
}

/**
 * Split notes into groups by a property, keeping the incoming (already sorted)
 * order inside each group. Declared select options order the groups; other values
 * follow in natural order, dates chronologically, and notes without a value last.
 */
export function groupSpaceMemos<T extends MemoFilterable>(
  memos: readonly T[],
  key: string,
  options: { type?: SpaceColumnType; locale?: string; todayKey?: string } = {},
): SpaceMemoGroup<T>[] {
  const type = options.type ?? "text"
  const groups = new Map<string, T[]>()
  for (const memo of memos) {
    const raw = customValue(memo, key)
    const value = raw === undefined || raw === null || raw === "" ? "" : String(raw)
    const bucket = groups.get(value)
    if (bucket) bucket.push(memo)
    else groups.set(value, [memo])
  }

  const declared: string[] = []
  for (const memo of memos) {
    const allOptions = (memo.metadata as { customOptions?: unknown } | null)?.customOptions
    const list =
      allOptions && typeof allOptions === "object" && !Array.isArray(allOptions)
        ? (allOptions as Record<string, unknown>)[key]
        : null
    if (!Array.isArray(list)) continue
    for (const option of list) {
      if (typeof option === "string" && !declared.includes(option)) declared.push(option)
    }
  }

  const rank = (value: string): number => {
    if (value === "") return Number.MAX_SAFE_INTEGER
    const index = declared.indexOf(value)
    return index === -1 ? declared.length : index
  }

  return [...groups.entries()]
    .sort(([a], [b]) => {
      const byRank = rank(a) - rank(b)
      if (byRank !== 0) return byRank
      const numA = asNumber(a)
      const numB = asNumber(b)
      if (numA !== null && numB !== null) return numA - numB
      return a.localeCompare(b, options.locale, { numeric: true })
    })
    .map(([value, items]) => ({
      value,
      label:
        value === ""
          ? `No ${key}`
          : formatSpaceCellText(type === "boolean" ? value === "true" : value, type, options),
      memos: items,
    }))
}

/** True when two view configurations would render differently (order of object keys ignored). */
export function sameSpaceViewConfig(
  a: Pick<NoteSpaceView, "filter" | "sort" | "columns" | "totals">,
  b: Pick<NoteSpaceView, "filter" | "sort" | "columns" | "totals">,
): boolean {
  const normalize = (view: Pick<NoteSpaceView, "filter" | "sort" | "columns" | "totals">) =>
    JSON.stringify({
      search: view.filter.search?.trim() ?? "",
      conditions: [...view.filter.conditions]
        .map((c) => `${c.key}|${c.op}|${c.value ?? ""}|${c.days ?? ""}`)
        .sort(),
      sort: [view.sort.key || "createdAt", view.sort.dir, view.sort.groupBy ?? ""],
      columns: view.columns,
      totals: Object.entries(view.totals)
        .filter(([, calc]) => calc !== "none")
        .sort(([x], [y]) => x.localeCompare(y)),
    })
  return normalize(a) === normalize(b)
}
