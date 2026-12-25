/**
 * Renewals and spend, read from the typed properties of notes. Pure: no clock,
 * no database, safe in the browser.
 *
 * What a note needs to appear here: a property with the `money` role and/or
 * one with the `lifecycle` role (the Subscription, Device and Software
 * templates set these). Notes that carry typed properties but no roles at all
 * (older notes) are read by type: a `currency` property is the cost and a
 * `date` property is a renewal or expiry date, unless its name says it is a
 * purchase or start date.
 *
 * Conventions for the optional properties (names are matched without case,
 * spaces, dashes or underscores):
 * - billing period: `cycle` (also `billingPeriod`, `billing`, `period`,
 *   `interval`, `frequency`) with weekly, monthly, quarterly, yearly or once.
 *   Without it, a note tagged `subscription` is taken as monthly and anything
 *   else as a one-off purchase. `periodAssumed` marks those guesses.
 * - currency: `currency`, an ISO 4217 code. Without it the owner's default.
 * - auto-renewal: `autoRenew` (yes/no).
 * - category: `category`; otherwise the note's first tag.
 *
 * Amounts in different currencies are never added together: every total is a
 * list with one entry per currency.
 */
import { shiftDateKey } from "../notes/zonedTime"

export const BILLING_PERIODS = ["weekly", "monthly", "quarterly", "yearly", "once"] as const
export type BillingPeriod = (typeof BILLING_PERIODS)[number]

export type MoneyState = "active" | "paused" | "ended"

export interface MoneyDate {
  /** Property name as written on the note, e.g. "renewsOn" or "Warranty". */
  key: string
  dateKey: string
}

export interface MoneyItem {
  memoId: string
  title: string
  space: string | null
  category: string
  amount: number | null
  currency: string
  period: BillingPeriod
  /** True when the note does not say how often it is billed. */
  periodAssumed: boolean
  state: MoneyState
  /** The status as written on the note, "" when there is none. */
  statusLabel: string
  /** Only what the note says; `null` when it does not say. */
  autoRenew: boolean | null
  dates: MoneyDate[]
}

/** The parts of a note this module reads. */
export interface MoneySourceNote {
  id: string
  content: string
  space?: string | null
  metadata?: unknown
}

export interface CurrencyTotal {
  currency: string
  monthly: number
  yearly: number
  count: number
}

export interface CurrencyAmount {
  currency: string
  amount: number
  count: number
}

export const RENEWAL_BUCKETS = ["overdue", "week", "month", "quarter", "later"] as const
export type RenewalBucket = (typeof RENEWAL_BUCKETS)[number]

export interface RenewalRow {
  item: MoneyItem
  propertyKey: string
  dateKey: string
  /** Whole days from today; negative when the date has passed. */
  days: number
  bucket: RenewalBucket
}

export const MONEY_RANGES = ["30", "90", "365", "all"] as const
export type MoneyRange = (typeof MONEY_RANGES)[number]
export const DEFAULT_MONEY_RANGE: MoneyRange = "90"

export const MONEY_GROUPINGS = ["category", "space"] as const
export type MoneyGrouping = (typeof MONEY_GROUPINGS)[number]
export const DEFAULT_MONEY_GROUPING: MoneyGrouping = "category"

export interface SpendGroup {
  /** "" for notes without a category or Space. */
  key: string
  totals: CurrencyTotal[]
  items: MoneyItem[]
}

export interface MonthlyProjection {
  currency: string
  /** One entry per month, oldest first. */
  months: Array<{ monthKey: string; total: number }>
}

const DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/
const CURRENCY_RE = /^[A-Z]{3}$/
/** Date properties that describe the past, not a renewal or an expiry. */
const PAST_DATE_KEY_RE =
  /^(bought|purchased?|purchasedon|purchasedate|boughton|start(ed)?|startdate|startedon|created|createdon|issued|issuedon|issuedate|since|birthday|born|date|added|addedon|installed|installedon|ordered|orderedon|paid|paidon|lastpaid)$/

const PERIOD_KEYS = new Set([
  "cycle",
  "billingcycle",
  "billingperiod",
  "billing",
  "billed",
  "period",
  "interval",
  "frequency",
])

const PERIOD_WORDS: Record<string, BillingPeriod> = {
  weekly: "weekly",
  week: "weekly",
  monthly: "monthly",
  month: "monthly",
  quarterly: "quarterly",
  quarter: "quarterly",
  yearly: "yearly",
  year: "yearly",
  annual: "yearly",
  annually: "yearly",
  once: "once",
  onetime: "once",
  oneoff: "once",
  lifetime: "once",
  none: "once",
}

const PAUSED_WORDS = new Set(["paused", "onhold", "hold", "suspended", "spare", "repair"])
const ENDED_WORDS = new Set([
  "cancelled",
  "canceled",
  "expired",
  "retired",
  "ended",
  "inactive",
  "closed",
  "sold",
  "stopped",
])

function normaliseKey(key: string): string {
  return key.toLowerCase().replace(/[^a-z0-9]/g, "")
}

function asRecord(raw: unknown): Record<string, unknown> {
  return raw !== null && typeof raw === "object" && !Array.isArray(raw)
    ? (raw as Record<string, unknown>)
    : {}
}

function finiteNumber(raw: unknown): number | null {
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : null
  if (typeof raw === "string" && raw.trim()) {
    const value = Number(raw.trim().replace(/,/g, ""))
    return Number.isFinite(value) ? value : null
  }
  return null
}

function readBoolean(raw: unknown): boolean | null {
  if (typeof raw === "boolean") return raw
  if (typeof raw !== "string") return null
  const word = raw.trim().toLowerCase()
  if (["true", "yes", "y", "1", "on"].includes(word)) return true
  if (["false", "no", "n", "0", "off"].includes(word)) return false
  return null
}

export function parseBillingPeriod(raw: unknown): BillingPeriod | null {
  if (typeof raw !== "string") return null
  return PERIOD_WORDS[normaliseKey(raw)] ?? null
}

export function parseMoneyState(raw: unknown): MoneyState {
  if (typeof raw !== "string") return "active"
  const word = normaliseKey(raw)
  if (PAUSED_WORDS.has(word)) return "paused"
  if (ENDED_WORDS.has(word)) return "ended"
  return "active"
}

export function parseCurrencyCode(raw: unknown, fallback: string): string {
  const code = typeof raw === "string" ? raw.trim().toUpperCase() : ""
  if (CURRENCY_RE.test(code)) return code
  const safe = fallback.trim().toUpperCase()
  return CURRENCY_RE.test(safe) ? safe : "VND"
}

/** First line of a note without its heading marks and trailing hashtags. */
export function moneyNoteTitle(content: string): string {
  const line = content.split("\n").find((entry) => entry.trim()) ?? ""
  const plain = line
    .replace(/^#+\s*/, "")
    .replace(/(?:\s+#[\p{L}\p{N}_/-]+)+\s*$/u, "")
    .trim()
  return plain.slice(0, 200)
}

/**
 * Reads one note. Returns `null` when the note has neither a cost nor a
 * renewal/expiry date.
 */
export function extractMoneyItem(
  note: MoneySourceNote,
  options: { defaultCurrency: string },
): MoneyItem | null {
  const metadata = asRecord(note.metadata)
  const custom = asRecord(metadata.custom)
  const roles = asRecord(metadata.customRoles)
  const types = asRecord(metadata.customTypes)
  const hasRoles = Object.values(roles).some((role) => typeof role === "string" && role)

  let amount: number | null = null
  let statusRaw: unknown
  let periodRaw: unknown
  let currencyRaw: unknown
  let categoryRaw: unknown
  let autoRenew: boolean | null = null
  const dates: MoneyDate[] = []

  for (const [key, value] of Object.entries(custom)) {
    const name = normaliseKey(key)
    const role = hasRoles ? roles[key] : undefined
    const type = types[key]

    const isMoney = hasRoles ? role === "money" : type === "currency"
    const isLifecycle = hasRoles
      ? role === "lifecycle"
      : type === "date" && !PAST_DATE_KEY_RE.test(name)
    const isStatus = role === "status" || (!role && (name === "status" || name === "state"))

    if (isMoney) {
      if (amount === null) amount = finiteNumber(value)
    } else if (isLifecycle) {
      if (typeof value === "string" && DATE_ONLY_RE.test(value)) dates.push({ key, dateKey: value })
    } else if (isStatus) {
      if (statusRaw === undefined) statusRaw = value
    } else if (PERIOD_KEYS.has(name)) {
      periodRaw = value
    } else if (name === "currency") {
      currencyRaw = value
    } else if (name === "category") {
      categoryRaw = value
    } else if (name === "autorenew" || name === "autorenews" || name === "autorenewal") {
      autoRenew = readBoolean(value)
    }
  }

  if (amount === null && dates.length === 0) return null

  const tags = Array.isArray(metadata.tags)
    ? metadata.tags.filter((tag): tag is string => typeof tag === "string" && tag.trim() !== "")
    : []
  const explicitPeriod = parseBillingPeriod(periodRaw)
  const isSubscription = tags.some((tag) => normaliseKey(tag) === "subscription")
  const period: BillingPeriod = explicitPeriod ?? (isSubscription ? "monthly" : "once")

  const category =
    typeof categoryRaw === "string" && categoryRaw.trim()
      ? categoryRaw.trim().slice(0, 60)
      : (tags[0]?.trim().slice(0, 60) ?? "")

  dates.sort((a, b) => a.dateKey.localeCompare(b.dateKey) || a.key.localeCompare(b.key))

  return {
    memoId: note.id,
    title: moneyNoteTitle(note.content),
    space: note.space?.trim() || null,
    category,
    amount,
    currency: parseCurrencyCode(currencyRaw, options.defaultCurrency),
    period,
    periodAssumed: explicitPeriod === null && amount !== null,
    state: parseMoneyState(statusRaw),
    statusLabel: typeof statusRaw === "string" ? statusRaw.trim().slice(0, 40) : "",
    autoRenew,
    dates,
  }
}

export function extractMoneyItems(
  notes: readonly MoneySourceNote[],
  options: { defaultCurrency: string },
): MoneyItem[] {
  const items: MoneyItem[] = []
  for (const note of notes) {
    const item = extractMoneyItem(note, options)
    if (item) items.push(item)
  }
  return items
}

// ─── Cost ────────────────────────────────────────────────────────────────────

const WEEKS_PER_YEAR = 52

/** Cost per month and per year for a recurring amount; `null` for a one-off. */
export function normaliseCost(
  amount: number,
  period: BillingPeriod,
): { monthly: number; yearly: number } | null {
  if (!Number.isFinite(amount)) return null
  switch (period) {
    case "weekly":
      return { monthly: (amount * WEEKS_PER_YEAR) / 12, yearly: amount * WEEKS_PER_YEAR }
    case "monthly":
      return { monthly: amount, yearly: amount * 12 }
    case "quarterly":
      return { monthly: amount / 3, yearly: amount * 4 }
    case "yearly":
      return { monthly: amount / 12, yearly: amount }
    default:
      return null
  }
}

/** An active item that is billed again and again, with a known amount above zero. */
export function isRecurringCost(item: MoneyItem): boolean {
  return (
    item.state === "active" && item.period !== "once" && item.amount !== null && item.amount > 0
  )
}

export function itemCost(item: MoneyItem): { monthly: number; yearly: number } | null {
  if (!isRecurringCost(item) || item.amount === null) return null
  return normaliseCost(item.amount, item.period)
}

/** Recurring cost per currency, largest yearly total first within a stable currency order. */
export function totalsByCurrency(items: readonly MoneyItem[]): CurrencyTotal[] {
  const totals = new Map<string, CurrencyTotal>()
  for (const item of items) {
    const cost = itemCost(item)
    if (!cost) continue
    const entry = totals.get(item.currency) ?? {
      currency: item.currency,
      monthly: 0,
      yearly: 0,
      count: 0,
    }
    entry.monthly += cost.monthly
    entry.yearly += cost.yearly
    entry.count += 1
    totals.set(item.currency, entry)
  }
  return [...totals.values()].sort((a, b) => a.currency.localeCompare(b.currency))
}

/** One-off purchases of active items, per currency. */
export function oneOffByCurrency(items: readonly MoneyItem[]): CurrencyAmount[] {
  const totals = new Map<string, CurrencyAmount>()
  for (const item of items) {
    if (item.state !== "active" || item.period !== "once") continue
    if (item.amount === null || item.amount <= 0) continue
    const entry = totals.get(item.currency) ?? { currency: item.currency, amount: 0, count: 0 }
    entry.amount += item.amount
    entry.count += 1
    totals.set(item.currency, entry)
  }
  return [...totals.values()].sort((a, b) => a.currency.localeCompare(b.currency))
}

/**
 * Recurring spend split by category or by Space. Groups are ordered by their
 * yearly cost in `primaryCurrency`, then by name; a group lists its own items
 * most expensive first.
 */
export function groupSpend(
  items: readonly MoneyItem[],
  by: MoneyGrouping,
  primaryCurrency: string,
): SpendGroup[] {
  const groups = new Map<string, MoneyItem[]>()
  for (const item of items) {
    if (!isRecurringCost(item)) continue
    const key = (by === "space" ? item.space : item.category) ?? ""
    const list = groups.get(key) ?? []
    list.push(item)
    groups.set(key, list)
  }
  const yearlyIn = (group: SpendGroup) =>
    group.totals.find((total) => total.currency === primaryCurrency)?.yearly ?? 0
  return [...groups.entries()]
    .map(([key, list]) => ({
      key,
      totals: totalsByCurrency(list),
      items: [...list].sort(
        (a, b) =>
          (itemCost(b)?.yearly ?? 0) - (itemCost(a)?.yearly ?? 0) || a.title.localeCompare(b.title),
      ),
    }))
    .sort((a, b) => yearlyIn(b) - yearlyIn(a) || a.key.localeCompare(b.key))
}

// ─── Renewals ────────────────────────────────────────────────────────────────

/** Whole days from `fromKey` to `toKey` (negative when `toKey` is earlier). */
export function daysBetweenKeys(fromKey: string, toKey: string): number {
  const [fy, fm, fd] = fromKey.split("-").map(Number)
  const [ty, tm, td] = toKey.split("-").map(Number)
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86_400_000)
}

/**
 * Overdue: before today. Week: today up to 7 days ahead. Month: 8 to 30 days.
 * Quarter: 31 to 90 days. Later: beyond that.
 */
export function renewalBucket(dateKey: string, todayKey: string): RenewalBucket {
  const days = daysBetweenKeys(todayKey, dateKey)
  if (days < 0) return "overdue"
  if (days <= 7) return "week"
  if (days <= 30) return "month"
  if (days <= 90) return "quarter"
  return "later"
}

export function parseMoneyRange(raw: string | null | undefined): MoneyRange {
  return (MONEY_RANGES as readonly string[]).includes(raw ?? "")
    ? (raw as MoneyRange)
    : DEFAULT_MONEY_RANGE
}

export function parseMoneyGrouping(raw: string | null | undefined): MoneyGrouping {
  return (MONEY_GROUPINGS as readonly string[]).includes(raw ?? "")
    ? (raw as MoneyGrouping)
    : DEFAULT_MONEY_GROUPING
}

/**
 * Every renewal or expiry date of the active items, soonest first. Overdue
 * dates are always included; future ones up to `range` days ahead.
 */
export function collectRenewals(
  items: readonly MoneyItem[],
  todayKey: string,
  range: MoneyRange = "all",
): RenewalRow[] {
  const limitKey = range === "all" ? null : shiftDateKey(todayKey, Number(range))
  const rows: RenewalRow[] = []
  for (const item of items) {
    if (item.state !== "active") continue
    for (const date of item.dates) {
      if (limitKey && date.dateKey > limitKey) continue
      rows.push({
        item,
        propertyKey: date.key,
        dateKey: date.dateKey,
        days: daysBetweenKeys(todayKey, date.dateKey),
        bucket: renewalBucket(date.dateKey, todayKey),
      })
    }
  }
  return rows.sort(
    (a, b) => a.dateKey.localeCompare(b.dateKey) || a.item.title.localeCompare(b.item.title),
  )
}

export function groupRenewals(
  rows: readonly RenewalRow[],
): Array<{ bucket: RenewalBucket; rows: RenewalRow[] }> {
  return RENEWAL_BUCKETS.map((bucket) => ({
    bucket,
    rows: rows.filter((row) => row.bucket === bucket),
  })).filter((group) => group.rows.length > 0)
}

/** The next dates that are today or later, for a compact list. */
export function nextRenewals(
  items: readonly MoneyItem[],
  todayKey: string,
  limit = 3,
): RenewalRow[] {
  return collectRenewals(items, todayKey, "all")
    .filter((row) => row.days >= 0)
    .slice(0, Math.max(0, limit))
}

// ─── Projection ──────────────────────────────────────────────────────────────

function monthIndex(monthKey: string): number {
  const [year, month] = monthKey.split("-").map(Number)
  return year * 12 + (month - 1)
}

function monthKeyOf(index: number): string {
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`
}

/**
 * What the active recurring items are expected to charge in each of the next
 * `months` months, starting with the month of `todayKey`.
 *
 * A quarterly or yearly item with a renewal date is charged in the months its
 * cycle lands on; one without a date, and every weekly item, is spread evenly.
 */
export function projectMonthlySpend(
  items: readonly MoneyItem[],
  todayKey: string,
  months = 12,
): MonthlyProjection[] {
  const count = Math.min(36, Math.max(1, Math.trunc(months)))
  const first = monthIndex(todayKey.slice(0, 7))
  const byCurrency = new Map<string, number[]>()

  for (const item of items) {
    const cost = itemCost(item)
    if (!cost || item.amount === null) continue
    const series = byCurrency.get(item.currency) ?? new Array<number>(count).fill(0)
    const anchorKey = item.dates[0]?.dateKey
    const step = item.period === "quarterly" ? 3 : item.period === "yearly" ? 12 : 0
    for (let offset = 0; offset < count; offset += 1) {
      if (step > 0 && anchorKey) {
        const distance = first + offset - monthIndex(anchorKey.slice(0, 7))
        if (((distance % step) + step) % step === 0) series[offset] += item.amount
      } else {
        series[offset] += cost.monthly
      }
    }
    byCurrency.set(item.currency, series)
  }

  return [...byCurrency.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([currency, series]) => ({
      currency,
      months: series.map((total, offset) => ({ monthKey: monthKeyOf(first + offset), total })),
    }))
}
