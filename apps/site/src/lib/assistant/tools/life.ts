/**
 * The assistant's tools for habits, money and the document vault.
 *
 * - Habits follow the owner's switch: while Habits is off in settings, the
 *   habit tools refuse and read nothing.
 * - Money is read from notes through the private-scope reader, so a note in a
 *   locked Space never counts. Totals are one line per currency and are never
 *   added together.
 * - Of the vault only what describes a document is returned: title, type,
 *   holder, dates and expiry state. Never its notes, a file name, a file's
 *   contents or where a file is stored.
 * - The one write, a habit check-in, goes through the confirm gate like every
 *   other write and is logged with an inverse (`./habitCheckin.ts`).
 */
import { HABIT_BACKFILL_DAYS, type HabitSummary } from "../../habits/habits"
import { getHabitSummary, listHabitSummaries } from "../../habits/model"
import type { MemoItem } from "../../models/memos"
import {
  extractMoneyItems,
  type MoneyItem,
  nextRenewals,
  totalsByCurrency,
} from "../../money/spend"
import { LockedSpaceError, listMemosForAutomation } from "../../notes/privateScope"
import { getNotesSettingsOrDefaults } from "../../notes/settings"
import { shiftDateKey } from "../../notes/zonedTime"
import {
  sortVaultDocuments,
  VAULT_DOC_TYPES,
  type VaultDocType,
  type VaultExpiryState,
  vaultExpiryState,
} from "../../vault/documents"
import { listVaultDocuments } from "../../vault/model"
import type { SourceRef } from "../types"
import { setHabitCheckinLogged } from "./habitCheckin"
import {
  boolArg,
  clip,
  dateArg,
  daysBetween,
  fold,
  intArg,
  isCapturedMemo,
  objectSchema,
  quote,
  type ReadTool,
  strArg,
  ToolInputError,
  uuidArg,
  type WriteTool,
} from "./shared"

const HABITS_OFF_MESSAGE =
  "Habits are switched off in the owner's settings, so they are not available. The owner can switch them on under Settings → Habits."
/** More notes than a personal archive holds; the scan stops here regardless. */
const MONEY_NOTE_SCAN_LIMIT = 5000
const WEEKDAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]

async function requireHabitsEnabled(): Promise<void> {
  const settings = await getNotesSettingsOrDefaults()
  if (!settings.habits.enabled) throw new ToolInputError(HABITS_OFF_MESSAGE)
}

function round2(value: number): number {
  return Math.round(value * 100) / 100
}

// ─── list_habits ─────────────────────────────────────────────────────────────

function scheduleLabel(habit: HabitSummary): string {
  if (habit.cadence === "weekly") return `${habit.weeklyTarget} days a week, any days`
  if (habit.cadence === "weekdays") {
    return `on ${habit.weekdays.map((day) => WEEKDAY_NAMES[day - 1]).join(", ")}`
  }
  return "every day"
}

/** The check-ins of today and the days before it that can still be changed. */
function recentDays(habit: HabitSummary, todayKey: string): Record<string, number> {
  const out: Record<string, number> = {}
  for (let offset = HABIT_BACKFILL_DAYS; offset >= 0; offset -= 1) {
    const dateKey = shiftDateKey(todayKey, -offset)
    const count = habit.checkins[dateKey] ?? 0
    if (count > 0) out[dateKey] = count
  }
  return out
}

const listHabits: ReadTool = {
  kind: "read",
  name: "list_habits",
  description:
    "List the owner's habits with today's state (done or not, count and target), progress this week, and the current and best streak. Each habit carries the id that habit_checkin needs.",
  parameters: objectSchema({
    include_archived: { type: "boolean", description: "Also list archived habits." },
  }),
  async run(args, ctx) {
    await requireHabitsEnabled()
    const includeArchived = boolArg(args, "include_archived", false)
    const habits = await listHabitSummaries({ includeArchived, todayKey: ctx.todayKey })
    const top = habits.slice(0, 60)
    const sources: SourceRef[] = []
    for (const habit of top) {
      if (habit.goalId && habit.goalTitle) {
        sources.push({ type: "goal", id: habit.goalId, title: clip(habit.goalTitle, 100) })
      }
    }
    return {
      data: {
        today: ctx.todayKey,
        total: habits.length,
        done_today: top.filter((habit) => !habit.archived && habit.today.done).length,
        still_due_today: top.filter(
          (habit) => !habit.archived && habit.today.due && !habit.today.done,
        ).length,
        habits: top.map((habit) => ({
          id: habit.id,
          name: clip(habit.name, 100),
          schedule: scheduleLabel(habit),
          today: {
            done: habit.today.done,
            count: habit.today.count,
            target: habit.today.target,
            // False on a rest day and for a weekly habit whose week is complete.
            asked_for_today: habit.today.due,
          },
          this_week: { done_days: habit.today.weekDone, target_days: habit.today.weekTarget },
          streak: {
            current: habit.streak.current,
            best: habit.streak.best,
            counted_in: habit.streak.unit === "week" ? "weeks" : "days",
          },
          recent_checkins: recentDays(habit, ctx.todayKey),
          started: habit.startDateKey,
          ...(habit.goalId && habit.goalTitle
            ? { goal: { id: habit.goalId, title: clip(habit.goalTitle, 100) } }
            : {}),
          ...(habit.archived ? { archived: true } : {}),
        })),
      },
      sources,
    }
  },
}

// ─── money_overview ──────────────────────────────────────────────────────────

const moneyOverview: ReadTool = {
  kind: "read",
  name: "money_overview",
  description:
    "Recurring costs and upcoming renewals, read from notes that carry a cost or a renewal date (subscriptions, devices, software). Gives the monthly and yearly total as one line per currency, and the next renewal or expiry dates with their amounts. Amounts in different currencies are never added together.",
  parameters: objectSchema({
    within_days: {
      type: "integer",
      minimum: 1,
      maximum: 800,
      description: "Only renewals at most this many days away. Default: no limit.",
    },
    limit: { type: "integer", minimum: 1, maximum: 20, description: "Renewals to list." },
  }),
  async run(args, ctx) {
    const limit = intArg(args, "limit", { min: 1, max: 20, fallback: 8 })
    const withinDays = intArg(args, "within_days", { min: 0, max: 800, fallback: 0 })
    const settings = await getNotesSettingsOrDefaults()
    const defaultCurrency = settings.money.defaultCurrency

    let memos: MemoItem[]
    try {
      memos = await listMemosForAutomation({ limit: MONEY_NOTE_SCAN_LIMIT, includeArchived: false })
    } catch (error) {
      if (error instanceof LockedSpaceError) {
        throw new ToolInputError("Locked Spaces are never available to the assistant.")
      }
      throw error
    }
    const byId = new Map(memos.map((memo) => [memo.id, memo]))
    const items: MoneyItem[] = extractMoneyItems(memos, { defaultCurrency })

    const upcoming = nextRenewals(items, ctx.todayKey, 500).filter(
      (row) => withinDays === 0 || row.days <= withinDays,
    )
    const top = upcoming.slice(0, limit)
    const shownMemos = top
      .map((row) => byId.get(row.item.memoId))
      .filter((memo): memo is MemoItem => memo !== undefined)

    const seen = new Set<string>()
    const sources: SourceRef[] = []
    for (const row of top) {
      if (seen.has(row.item.memoId)) continue
      seen.add(row.item.memoId)
      sources.push({ type: "note", id: row.item.memoId, title: clip(row.item.title, 100) })
    }

    return {
      data: {
        today: ctx.todayKey,
        default_currency: defaultCurrency,
        recurring_totals: totalsByCurrency(items).map((total) => ({
          currency: total.currency,
          per_month: round2(total.monthly),
          per_year: round2(total.yearly),
          items: total.count,
        })),
        totals_rule:
          "One line per currency. Report each currency on its own: never add amounts in different currencies together and never convert them.",
        upcoming_renewals_total: upcoming.length,
        upcoming_renewals: top.map((row) => ({
          id: row.item.memoId,
          title: clip(row.item.title, 100),
          what: clip(row.propertyKey, 60),
          date: row.dateKey,
          days_from_today: row.days,
          ...(row.item.amount !== null
            ? {
                amount: row.item.amount,
                currency: row.item.currency,
                billed: row.item.period,
                ...(row.item.periodAssumed ? { billing_period_is_a_guess: true } : {}),
              }
            : {}),
          ...(row.item.autoRenew !== null ? { renews_by_itself: row.item.autoRenew } : {}),
          ...(row.item.category ? { category: clip(row.item.category, 60) } : {}),
          space: row.item.space ?? null,
        })),
      },
      sources,
      untrusted: shownMemos.some(isCapturedMemo),
    }
  },
}

// ─── list_documents ──────────────────────────────────────────────────────────

const DOCUMENT_STATE_FILTERS = ["all", "expired", "expiring", "valid", "no_expiry"] as const
type DocumentStateFilter = (typeof DOCUMENT_STATE_FILTERS)[number]

const STATE_NAMES: Record<VaultExpiryState, Exclude<DocumentStateFilter, "all">> = {
  expired: "expired",
  expiring: "expiring",
  valid: "valid",
  none: "no_expiry",
}

const listDocuments: ReadTool = {
  kind: "read",
  name: "list_documents",
  description:
    "List the documents in the owner's vault (passport, ID card, insurance, warranty, contract, certificate): title, type, holder, issue and expiry date, days left and whether each is valid, expiring soon or expired. Only this description of a document is available: you cannot open, read or quote its files.",
  parameters: objectSchema({
    state: { type: "string", enum: [...DOCUMENT_STATE_FILTERS], description: "Default: all." },
    type: { type: "string", enum: [...VAULT_DOC_TYPES] },
    query: { type: "string", description: "Only documents whose title or holder matches." },
    limit: { type: "integer", minimum: 1, maximum: 30 },
  }),
  async run(args, ctx) {
    const rawState = strArg(args, "state", 12)
    const state: DocumentStateFilter = (DOCUMENT_STATE_FILTERS as readonly string[]).includes(
      rawState,
    )
      ? (rawState as DocumentStateFilter)
      : "all"
    const rawType = strArg(args, "type", 20)
    const type = (VAULT_DOC_TYPES as readonly string[]).includes(rawType)
      ? (rawType as VaultDocType)
      : null
    const query = fold(strArg(args, "query", 120))
    const limit = intArg(args, "limit", { min: 1, max: 30, fallback: 15 })

    const all = sortVaultDocuments(await listVaultDocuments(), ctx.todayKey).map((document) => ({
      document,
      state:
        STATE_NAMES[vaultExpiryState(document.expiryDateKey, document.reminderDays, ctx.todayKey)],
    }))
    const counts = { expired: 0, expiring: 0, valid: 0, no_expiry: 0 }
    for (const entry of all) counts[entry.state] += 1

    const matches = all.filter(({ document, state: documentState }) => {
      if (state !== "all" && documentState !== state) return false
      if (type && document.docType !== type) return false
      if (!query) return true
      const haystack = fold(
        [document.title, document.holderName, document.personName ?? ""].join(" "),
      )
      return query.split(/\s+/).every((word) => haystack.includes(word))
    })
    const top = matches.slice(0, limit)

    const sources: SourceRef[] = []
    for (const { document } of top) {
      if (document.personId && document.personName) {
        sources.push({
          type: "person",
          id: document.personId,
          title: clip(document.personName, 100),
        })
      }
    }

    return {
      data: {
        today: ctx.todayKey,
        in_vault: { total: all.length, ...counts },
        matching: matches.length,
        // Built field by field on purpose: notes, file names and anything about
        // where a file is kept never enter a tool result.
        documents: top.map(({ document, state: documentState }) => ({
          title: clip(document.title, 140),
          type: document.docType,
          ...(document.holderName ? { holder: clip(document.holderName, 100) } : {}),
          ...(document.personId && document.personName
            ? { person: { id: document.personId, name: clip(document.personName, 100) } }
            : {}),
          ...(document.issueDateKey ? { issued: document.issueDateKey } : {}),
          expires: document.expiryDateKey,
          ...(document.expiryDateKey
            ? { days_left: daysBetween(ctx.todayKey, document.expiryDateKey) }
            : {}),
          state: documentState,
          reminders_days_before: document.reminderDays,
          files_attached: document.files.length,
        })),
      },
      sources,
    }
  },
}

export const LIFE_READ_TOOLS: readonly ReadTool[] = [listHabits, moneyOverview, listDocuments]

// ─── habit_checkin ───────────────────────────────────────────────────────────

const habitCheckin: WriteTool = {
  kind: "write",
  name: "habit_checkin",
  description:
    "Check in a habit, or take a check-in back, for today or one of the 7 days before it. Get the habit_id from list_habits first. For a habit done several times a day, each check-in adds one unless count gives the day's total.",
  parameters: objectSchema(
    {
      habit_id: { type: "string" },
      done: {
        type: "boolean",
        description: "true: check in. false: remove that day's check-in.",
      },
      date: { type: "string", description: "YYYY-MM-DD. Default: today." },
      count: {
        type: "integer",
        minimum: 1,
        maximum: 99,
        description: "The day's total, for a habit done several times a day.",
      },
    },
    ["habit_id", "done"],
  ),
  async prepare(args, ctx) {
    await requireHabitsEnabled()
    const id = uuidArg(args, "habit_id", "a habit")
    if (typeof args.done !== "boolean") {
      return { ok: false, error: '"done" must be true or false.' }
    }
    const habit = await getHabitSummary(id, ctx.todayKey)
    if (!habit) {
      return { ok: false, error: "That habit does not exist. Use list_habits to get its id." }
    }
    if (habit.archived) {
      return { ok: false, error: "That habit is archived. Its check-ins cannot be changed." }
    }

    const date = dateArg(args, "date") ?? ctx.todayKey
    if (date > ctx.todayKey) {
      return { ok: false, error: "A check-in cannot be recorded for a day in the future." }
    }
    if (date < shiftDateKey(ctx.todayKey, -HABIT_BACKFILL_DAYS)) {
      return {
        ok: false,
        error: `A check-in can only be changed for today and the ${HABIT_BACKFILL_DAYS} days before it.`,
      }
    }

    const target = habit.dailyTarget
    const previous = habit.checkins[date] ?? 0
    let next = 0
    if (args.done) {
      const given = args.count !== undefined && args.count !== null
      next = given
        ? intArg(args, "count", { min: 1, max: 99, fallback: previous + 1 })
        : Math.min(99, previous + 1)
      if (!given && previous >= target) {
        return { ok: false, error: `That habit is already checked in for ${date}.` }
      }
    } else if (previous === 0) {
      return { ok: false, error: `There is no check-in on ${date} to remove.` }
    }
    if (next === previous) {
      return { ok: false, error: `The check-in for ${date} already looks like that.` }
    }

    const progress = (count: number) => (target > 1 ? `${count} of ${target}` : "")
    const state = (count: number) =>
      target > 1 ? `${count}/${target}` : count >= target ? "done" : "not done"
    return {
      ok: true,
      plan: {
        args: { habit_id: habit.id, date, count: next },
        preview: {
          summary:
            next === 0
              ? `Removed the check-in of habit ${quote(habit.name)} on ${date}`
              : `Checked in habit ${quote(habit.name)} for ${date}${progress(next) ? ` (${progress(next)})` : ""}`,
          fields: [
            { key: "habit", value: habit.name },
            { key: "date", value: date },
            { key: "checkin", value: state(next), from: state(previous) },
          ],
        },
      },
    }
  },
  async execute(args, ctx) {
    // The owner may have switched Habits off between the proposal and the confirmation.
    const settings = await getNotesSettingsOrDefaults()
    if (!settings.habits.enabled) return { ok: false, error: HABITS_OFF_MESSAGE }
    const result = await setHabitCheckinLogged(
      { source: "assistant", conversationId: ctx.conversationId, summary: ctx.summary },
      {
        habitId: String(args.habit_id ?? ""),
        dateKey: String(args.date ?? ""),
        count: typeof args.count === "number" ? args.count : Number.NaN,
      },
    )
    if (!result.ok) return { ok: false, error: result.error }
    const dateKey = String(args.date ?? "")
    const count = result.habit.checkins[dateKey] ?? 0
    return {
      ok: true,
      actionId: result.actionId,
      data: {
        habit_id: result.habit.id,
        name: result.habit.name,
        date: dateKey,
        count,
        target: result.habit.dailyTarget,
        day_complete: count >= result.habit.dailyTarget,
        streak: result.habit.streak.current,
      },
    }
  },
}

export const LIFE_WRITE_TOOLS: readonly WriteTool[] = [habitCheckin]
