/**
 * Runs the owner's rules. Server only.
 *
 * What keeps this safe:
 * - Notes are read through the private-scope helpers, so a note in a locked
 *   Space or in the trash is never matched; a note still waiting in the Inbox
 *   is not matched either (filing it is the owner's go-ahead).
 * - Every change goes through the logged operations (source "automation"), so
 *   it is in the action log with Undo. The operations refuse locked Spaces too.
 * - Its own writes run inside `runAsAutomation`, which the note hook ignores:
 *   a rule cannot trigger itself or another rule.
 * - The run ledger (`automation_runs`, unique on rule + note + version) lets a
 *   rule act on one version of a note once, whatever the number of events.
 * - Per-rule and global hourly caps, and a rule that keeps failing is switched
 *   off with a notification that says why.
 */
import { db } from "@anh-pw/db"
import { automationRules, automationRuns } from "@anh-pw/db/schema"
import { and, eq, sql } from "drizzle-orm"
import {
  type ActionContext,
  createScheduleItemLogged,
  updateNoteLogged,
  updateScheduleItemLogged,
} from "../assistant/operations"
import { createTranslator } from "../i18n"
import { getMemoForAutomation, listMemosForAutomation } from "../notes/privateScope"
import { getNotesSettingsOrDefaults } from "../notes/settings"
import type { NotesSettings } from "../notes/settings/schema"
import { zonedNow } from "../notes/zonedTime"
import { notify } from "../notify"
import { describeRun, type StepTranslator } from "./describe"
import { RULE_FAILURE_LIMIT, type RunCaps, runAsAutomation, runCaps } from "./guards"
import { matchesRule, noteFacts, type RuleNote } from "./match"
import type { AutomationRuleDto, AutomationTrigger, NoteTrigger } from "./model"
import { type PlannedStep, planRule, type RulePlan } from "./plan"
import { reasonText } from "./reasons"
import {
  getEventLinks,
  invalidateRuleCache,
  listEnabledRules,
  listRules,
  saveEventLink,
} from "./rules"

export const AUTOMATION_SOURCE = "automation"
/** Notes a daily rule looks at in one run. */
export const DAILY_SCAN_LIMIT = 2_000

export type RunOutcome =
  | { status: "applied"; runId: string; actionIds: string[]; summary: string }
  | { status: "failed"; runId: string; error: string }
  | {
      status: "skipped"
      reason:
        | "off"
        | "rule_off"
        | "not_available"
        | "no_match"
        | "no_change"
        | "already_handled"
        | "rate_cap"
    }

export interface EngineOptions {
  now?: Date
  settings?: NotesSettings
  caps?: RunCaps
}

function versionOf(note: RuleNote): string {
  const at = note.updatedAt instanceof Date ? note.updatedAt : new Date(note.updatedAt)
  return Number.isFinite(at.getTime()) ? at.toISOString() : String(note.updatedAt)
}

function errorText(error: unknown): string {
  return (error instanceof Error ? error.message : String(error)).slice(0, 300)
}

interface Execution {
  actionIds: string[]
  /** Steps that really happened (an event step may turn from "move" into "create"). */
  done: PlannedStep[]
  error: string | null
  /** The note after the rule's own change, when it made one. */
  noteAfter: RuleNote | null
}

async function executePlan(
  rule: AutomationRuleDto,
  note: RuleNote,
  plan: RulePlan,
  t: StepTranslator,
  options: { now: Date; settings: NotesSettings },
): Promise<Execution> {
  const execution: Execution = { actionIds: [], done: [], error: null, noteAfter: null }
  const noteSteps = plan.steps.filter(
    (step) => !step.noop && step.type !== "create_event" && step.type !== "notify",
  )
  const context = (steps: readonly PlannedStep[]): ActionContext => ({
    source: AUTOMATION_SOURCE,
    summary: describeRun(rule.name, steps, t),
  })

  // 1. The note itself: one logged update, one Undo.
  if (plan.notePatch && noteSteps.length > 0) {
    const result = await updateNoteLogged(context(noteSteps), note.id, plan.notePatch)
    if (result.ok) {
      execution.actionIds.push(result.actionId)
      execution.done.push(...noteSteps)
      execution.noteAfter = result.memo
    } else if (result.code !== "unchanged") {
      execution.error = result.error
      return execution
    }
  }

  // 2. Calendar events, each its own logged action.
  for (const step of plan.steps) {
    if (step.type !== "create_event" || step.noop || !step.dateStr) continue
    let scheduleItemId: string | null = null
    let done: PlannedStep = step
    if (step.mode === "move" && step.scheduleItemId) {
      const moved = await updateScheduleItemLogged(context([step]), step.scheduleItemId, {
        dateStr: step.dateStr,
      })
      if (moved.ok) {
        scheduleItemId = moved.item.id
        execution.actionIds.push(moved.actionId)
      } else if (moved.code === "unchanged") {
        scheduleItemId = step.scheduleItemId
      } else if (moved.code !== "not_found") {
        execution.error = moved.error
        return execution
      }
    }
    if (!scheduleItemId) {
      // No event yet, or the one made earlier is gone and the date has changed since.
      done = { ...step, mode: "create" }
      const created = await createScheduleItemLogged(context([done]), {
        kind: "event",
        title: step.title,
        dateStr: step.dateStr,
        recurrence: step.yearly ? "yearly_solar" : "none",
      })
      if (!created.ok) {
        execution.error = created.error
        return execution
      }
      scheduleItemId = created.item.id
      execution.actionIds.push(created.actionId)
    }
    await saveEventLink(rule.id, note.id, step.key, { scheduleItemId, dateStr: step.dateStr })
    execution.done.push(done)
  }

  // 3. Notifications. Not undoable; at most one per rule, note and day.
  for (const step of plan.steps) {
    if (step.type !== "notify") continue
    await notify(
      {
        kind: "automation",
        title: step.message,
        body: rule.name,
        url: "/notes/settings?section=automations",
        dedupeKey: `automation:${rule.id}:${note.id}:${zonedNow(options.now).dateKey}`,
      },
      { now: options.now, settings: options.settings },
    )
    execution.done.push(step)
  }
  return execution
}

async function recordFailure(
  rule: AutomationRuleDto,
  error: string,
  options: { now: Date; settings: NotesSettings },
): Promise<void> {
  const [row] = await db
    .update(automationRules)
    .set({ failureCount: sql`${automationRules.failureCount} + 1`, lastRunAt: options.now })
    .where(eq(automationRules.id, rule.id))
    .returning({ failureCount: automationRules.failureCount })
  if (!row || row.failureCount < RULE_FAILURE_LIMIT) return
  await db
    .update(automationRules)
    .set({ enabled: false, disabledReason: error.slice(0, 300), updatedAt: options.now })
    .where(eq(automationRules.id, rule.id))
  invalidateRuleCache()
  const { t } = createTranslator(options.settings.brief.language)
  await notify(
    {
      kind: "automation",
      title: t("automations.notify.disabled.title", { rule: rule.name }),
      body: t("automations.notify.disabled.body", {
        count: row.failureCount,
        reason: reasonText(error, options.settings.brief.language, t),
      }),
      url: "/notes/settings?section=automations",
      dedupeKey: `automation:disabled:${rule.id}:${options.now.toISOString().slice(0, 13)}`,
    },
    { now: options.now, settings: options.settings },
  )
}

async function reportRateCap(
  rule: AutomationRuleDto,
  which: "rule" | "global",
  options: { now: Date; settings: NotesSettings },
): Promise<void> {
  const { t } = createTranslator(options.settings.brief.language)
  await notify(
    {
      kind: "automation",
      title:
        which === "rule"
          ? t("automations.notify.capped.rule", { rule: rule.name })
          : t("automations.notify.capped.global"),
      body: t("automations.notify.capped.body"),
      url: "/notes/settings?section=automations",
      // One per rule (or one for all) and hour.
      dedupeKey: `automation:capped:${which === "rule" ? rule.id : "all"}:${options.now.toISOString().slice(0, 13)}`,
    },
    { now: options.now, settings: options.settings },
  )
}

/**
 * Runs one rule on one note. The note must have been read through the
 * private-scope helpers. Never throws.
 */
export async function runRuleOnNote(
  rule: AutomationRuleDto,
  note: RuleNote,
  trigger: AutomationTrigger,
  options: EngineOptions = {},
): Promise<RunOutcome> {
  const now = options.now ?? new Date()
  const caps = options.caps ?? runCaps
  let runId: string | null = null
  let settings: NotesSettings | null = null
  try {
    settings = options.settings ?? (await getNotesSettingsOrDefaults())
    if (!settings.automations.enabled) return { status: "skipped", reason: "off" }
    if (!rule.enabled) return { status: "skipped", reason: "rule_off" }

    const facts = noteFacts(note)
    const todayKey = zonedNow(now).dateKey
    if (!matchesRule(rule.conditions, facts, { todayKey })) {
      return { status: "skipped", reason: "no_match" }
    }
    const links = await getEventLinks(rule.id, note.id)
    const plan = planRule(rule.actions, facts, { todayKey, links })
    if (!plan.changes) return { status: "skipped", reason: "no_change" }

    const blocked = caps.blockedBy(rule.id, now.getTime())
    if (blocked) {
      await reportRateCap(rule, blocked, { now, settings })
      return { status: "skipped", reason: "rate_cap" }
    }

    // The claim: only the caller whose INSERT created the row goes on.
    const claimed = await db
      .insert(automationRuns)
      .values({
        ruleId: rule.id,
        memoId: note.id,
        version: versionOf(note),
        trigger,
        status: "running",
        noteTitle: facts.title.slice(0, 200),
      })
      .onConflictDoNothing()
      .returning({ id: automationRuns.id })
    if (!claimed[0]) return { status: "skipped", reason: "already_handled" }
    runId = claimed[0].id
    caps.count(rule.id, now.getTime())

    const { t } = createTranslator(settings.brief.language)
    const translate = t as StepTranslator
    const scoped = { now, settings }
    const execution = await runAsAutomation(rule.id, () =>
      executePlan(rule, note, plan, translate, scoped),
    )
    const summary =
      execution.done.length > 0 ? describeRun(rule.name, execution.done, translate) : ""

    // The ledger remembers the note as the rule left it, so its own change is not a new version.
    const version = execution.noteAfter ? versionOf(execution.noteAfter) : versionOf(note)
    const status = execution.error ? "failed" : execution.done.length > 0 ? "applied" : "no_change"
    await db
      .update(automationRuns)
      .set({ status, summary, actionIds: execution.actionIds, error: execution.error, version })
      .where(eq(automationRuns.id, runId))
      .catch(async () => {
        // Another run already holds the new version: keep this row under the old one.
        await db
          .update(automationRuns)
          .set({ status, summary, actionIds: execution.actionIds, error: execution.error })
          .where(eq(automationRuns.id, runId as string))
      })

    if (execution.error) {
      await recordFailure(rule, execution.error, scoped)
      return { status: "failed", runId, error: execution.error }
    }
    await db
      .update(automationRules)
      .set({ lastRunAt: now, failureCount: 0 })
      .where(eq(automationRules.id, rule.id))
    return { status: "applied", runId, actionIds: execution.actionIds, summary }
  } catch (error) {
    const message = errorText(error)
    try {
      if (runId) {
        await db
          .update(automationRuns)
          .set({ status: "failed", error: message })
          .where(and(eq(automationRuns.id, runId), eq(automationRuns.status, "running")))
        if (settings) await recordFailure(rule, message, { now, settings })
      }
    } catch {
      // Nothing more to do: the failure is reported to the caller below.
    }
    return runId
      ? { status: "failed", runId, error: message }
      : { status: "skipped", reason: "not_available" }
  }
}

/**
 * A note was created, updated or filed: run every enabled rule with that
 * trigger, in order, each on the note as the previous rule left it.
 */
export async function handleNoteEvent(
  trigger: NoteTrigger,
  memoId: string,
  options: EngineOptions = {},
): Promise<RunOutcome[]> {
  const settings = options.settings ?? (await getNotesSettingsOrDefaults())
  if (!settings.automations.enabled) return []
  // "note.updated" means "whenever a note is saved", so those rules see new notes too.
  const rules = (await listEnabledRules()).filter(
    (rule) =>
      rule.trigger === trigger || (trigger === "note.created" && rule.trigger === "note.updated"),
  )
  if (rules.length === 0) return []

  const outcomes: RunOutcome[] = []
  for (const rule of rules) {
    // Read again for every rule: locked, trashed or gone means stop.
    const note = await getMemoForAutomation(memoId)
    if (!note) {
      outcomes.push({ status: "skipped", reason: "not_available" })
      break
    }
    outcomes.push(await runRuleOnNote(rule, note, trigger, { ...options, settings }))
  }
  return outcomes
}

export interface DailyRunReport {
  rules: number
  scanned: number
  applied: number
  failed: number
  capped: boolean
}

/** Runs every enabled `schedule.daily` rule over the notes automated features may read. */
export async function runDailyRules(options: EngineOptions = {}): Promise<DailyRunReport> {
  const report: DailyRunReport = { rules: 0, scanned: 0, applied: 0, failed: 0, capped: false }
  const settings = options.settings ?? (await getNotesSettingsOrDefaults())
  if (!settings.automations.enabled) return report
  const rules = (await listRules()).filter(
    (rule) => rule.enabled && rule.trigger === "schedule.daily",
  )
  report.rules = rules.length
  if (rules.length === 0) return report

  // Locked Spaces, the trash and the Inbox are left out by the reader.
  const notes = await listMemosForAutomation({ limit: DAILY_SCAN_LIMIT, includeContactNotes: true })
  report.scanned = notes.length
  for (const rule of rules) {
    let failures = 0
    for (const note of notes) {
      const outcome = await runRuleOnNote(rule, note, "schedule.daily", { ...options, settings })
      if (outcome.status === "applied") {
        report.applied += 1
        failures = 0
      } else if (outcome.status === "failed") {
        report.failed += 1
        failures += 1
        // The engine has switched the rule off by now.
        if (failures >= RULE_FAILURE_LIMIT) break
      } else if (outcome.reason === "rate_cap") {
        // The rest of this rule's notes wait for the next run.
        report.capped = true
        break
      } else if (outcome.reason === "rule_off" || outcome.reason === "off") break
    }
  }
  return report
}
