/**
 * "What would this rule do right now?" Reads notes the same way the engine
 * does (never a locked Space, the trash or the Inbox), plans, and writes
 * nothing: no note, no event, no log entry, no notification.
 */
import { db } from "@anh-pw/db"
import { automationLinks } from "@anh-pw/db/schema"
import { eq } from "drizzle-orm"
import { listMemosForAutomation } from "../notes/privateScope"
import { zonedNow } from "../notes/zonedTime"
import { matchesRule, noteFacts } from "./match"
import type { AutomationRuleInput } from "./model"
import { type EventLink, type PlannedStep, planRule } from "./plan"
import { isUuid } from "./rules"

export const DRY_RUN_SCAN_LIMIT = 1_000
export const DRY_RUN_MAX_MATCHES = 50

export interface DryRunMatch {
  memoId: string
  /** The note's first line. Text only. */
  title: string
  space: string | null
  steps: PlannedStep[]
  changes: boolean
}

export interface DryRunResult {
  /** Notes looked at (the newest ones, up to the scan limit). */
  scanned: number
  matched: number
  wouldChange: number
  /** The first matches, those that would change first. */
  matches: DryRunMatch[]
  /** True when there are more notes than the scan looked at. */
  truncated: boolean
}

export async function dryRunRule(
  rule: AutomationRuleInput,
  options: { now?: Date; ruleId?: string | null; scanLimit?: number; maxMatches?: number } = {},
): Promise<DryRunResult> {
  const scanLimit = Math.min(
    DRY_RUN_SCAN_LIMIT,
    Math.max(1, options.scanLimit ?? DRY_RUN_SCAN_LIMIT),
  )
  const maxMatches = Math.min(
    DRY_RUN_MAX_MATCHES,
    Math.max(1, options.maxMatches ?? DRY_RUN_MAX_MATCHES),
  )
  const todayKey = zonedNow(options.now ?? new Date()).dateKey

  // Events a saved rule already made, so the preview says "already there" instead of "create".
  const linksByMemo = new Map<string, Record<string, EventLink>>()
  if (options.ruleId && isUuid(options.ruleId)) {
    const rows = await db
      .select()
      .from(automationLinks)
      .where(eq(automationLinks.ruleId, options.ruleId))
    for (const row of rows) {
      const links = linksByMemo.get(row.memoId) ?? {}
      links[row.linkKey] = { scheduleItemId: row.scheduleItemId ?? null, dateStr: row.dateStr }
      linksByMemo.set(row.memoId, links)
    }
  }

  const notes = await listMemosForAutomation({ limit: scanLimit + 1, includeContactNotes: true })
  const truncated = notes.length > scanLimit
  const result: DryRunResult = { scanned: 0, matched: 0, wouldChange: 0, matches: [], truncated }
  const quiet: DryRunMatch[] = []

  for (const note of notes.slice(0, scanLimit)) {
    result.scanned += 1
    const facts = noteFacts(note)
    if (!matchesRule(rule.conditions, facts, { todayKey })) continue
    result.matched += 1
    const plan = planRule(rule.actions, facts, { todayKey, links: linksByMemo.get(note.id) })
    if (plan.changes) result.wouldChange += 1
    const match: DryRunMatch = {
      memoId: note.id,
      title: facts.title,
      space: facts.space,
      steps: plan.steps,
      changes: plan.changes,
    }
    if (plan.changes) {
      if (result.matches.length < maxMatches) result.matches.push(match)
    } else if (quiet.length < maxMatches) {
      quiet.push(match)
    }
  }
  result.matches.push(...quiet.slice(0, Math.max(0, maxMatches - result.matches.length)))
  return result
}
