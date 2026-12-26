/** Automation rules and their run log in the database. Server only. */
import { db } from "@anh-pw/db"
import { automationLinks, automationRules, automationRuns } from "@anh-pw/db/schema"
import { and, asc, count, desc, eq, lt } from "drizzle-orm"
import {
  type AutomationRuleDto,
  type AutomationRuleInput,
  type AutomationRunDto,
  isStarterKey,
  parseStoredActions,
  parseStoredConditions,
  RULE_MAX_COUNT,
  type StarterKey,
} from "./model"
import type { EventLink } from "./plan"

type RuleRow = typeof automationRules.$inferSelect
type RunRow = typeof automationRuns.$inferSelect

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const RUN_LOG_RETENTION_DAYS = 90

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_RE.test(value)
}

export class RuleLimitError extends Error {
  constructor() {
    super(`You can have at most ${RULE_MAX_COUNT} rules. Remove one first.`)
    this.name = "RuleLimitError"
  }
}

export function toRuleDto(row: RuleRow): AutomationRuleDto {
  return {
    id: row.id,
    name: row.name,
    enabled: row.enabled,
    trigger: row.trigger,
    conditions: parseStoredConditions(row.conditions),
    actions: parseStoredActions(row.actions),
    starterKey: row.starterKey ?? null,
    failureCount: row.failureCount,
    disabledReason: row.disabledReason ?? null,
    lastRunAt: row.lastRunAt ? row.lastRunAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

function toRunDto(row: RunRow): AutomationRunDto {
  return {
    id: row.id,
    ruleId: row.ruleId,
    memoId: row.memoId,
    trigger: row.trigger,
    status: row.status,
    summary: row.summary,
    noteTitle: row.noteTitle,
    actionIds: Array.isArray(row.actionIds) ? row.actionIds.filter(isUuid) : [],
    error: row.error ?? null,
    createdAt: row.createdAt.toISOString(),
  }
}

// The hook asks for the enabled rules on every note write: keep them for a moment.
let enabledCache: { at: number; rules: AutomationRuleDto[] } | null = null
const ENABLED_CACHE_MS = 5_000

export function invalidateRuleCache(): void {
  enabledCache = null
}

export async function listRules(): Promise<AutomationRuleDto[]> {
  const rows = await db
    .select()
    .from(automationRules)
    .orderBy(asc(automationRules.sortOrder), asc(automationRules.createdAt))
  return rows.map(toRuleDto)
}

export async function listEnabledRules(now: number = Date.now()): Promise<AutomationRuleDto[]> {
  if (enabledCache && now - enabledCache.at < ENABLED_CACHE_MS) return enabledCache.rules
  const rows = await db
    .select()
    .from(automationRules)
    .where(eq(automationRules.enabled, true))
    .orderBy(asc(automationRules.sortOrder), asc(automationRules.createdAt))
  const rules = rows.map(toRuleDto)
  enabledCache = { at: now, rules }
  return rules
}

export async function getRule(id: string): Promise<AutomationRuleDto | null> {
  if (!isUuid(id)) return null
  const rows = await db.select().from(automationRules).where(eq(automationRules.id, id)).limit(1)
  return rows[0] ? toRuleDto(rows[0]) : null
}

/** Saves a validated rule. `starterKey` marks a rule added from a starter. */
export async function createRule(
  input: AutomationRuleInput,
  options: { starterKey?: StarterKey | null } = {},
): Promise<AutomationRuleDto> {
  const [{ total } = { total: 0 }] = await db.select({ total: count() }).from(automationRules)
  if (total >= RULE_MAX_COUNT) throw new RuleLimitError()
  const [row] = await db
    .insert(automationRules)
    .values({
      name: input.name,
      enabled: input.enabled,
      trigger: input.trigger,
      conditions: input.conditions,
      actions: input.actions,
      starterKey: isStarterKey(options.starterKey) ? options.starterKey : null,
      sortOrder: total,
    })
    .returning()
  if (!row) throw new Error("The rule could not be saved.")
  invalidateRuleCache()
  return toRuleDto(row)
}

/** Replaces a rule's definition. Saving clears the failure state: the owner has looked at it. */
export async function updateRule(
  id: string,
  input: AutomationRuleInput,
): Promise<AutomationRuleDto | null> {
  if (!isUuid(id)) return null
  const [row] = await db
    .update(automationRules)
    .set({
      name: input.name,
      enabled: input.enabled,
      trigger: input.trigger,
      conditions: input.conditions,
      actions: input.actions,
      failureCount: 0,
      disabledReason: null,
      updatedAt: new Date(),
    })
    .where(eq(automationRules.id, id))
    .returning()
  invalidateRuleCache()
  return row ? toRuleDto(row) : null
}

export async function setRuleEnabled(
  id: string,
  enabled: boolean,
): Promise<AutomationRuleDto | null> {
  if (!isUuid(id)) return null
  const [row] = await db
    .update(automationRules)
    .set({
      enabled,
      ...(enabled ? { failureCount: 0, disabledReason: null } : {}),
      updatedAt: new Date(),
    })
    .where(eq(automationRules.id, id))
    .returning()
  invalidateRuleCache()
  return row ? toRuleDto(row) : null
}

/** Removes the rule with its run log and links (foreign keys). What it already did stays done. */
export async function deleteRule(id: string): Promise<boolean> {
  if (!isUuid(id)) return false
  const removed = await db
    .delete(automationRules)
    .where(eq(automationRules.id, id))
    .returning({ id: automationRules.id })
  invalidateRuleCache()
  return removed.length > 0
}

export async function listRuns(options: {
  ruleId?: string
  limit: number
  offset?: number
}): Promise<{ items: AutomationRunDto[]; total: number }> {
  const where =
    options.ruleId && isUuid(options.ruleId) ? eq(automationRuns.ruleId, options.ruleId) : undefined
  const limit = Math.min(100, Math.max(1, Math.round(options.limit)))
  const offset = Math.max(0, Math.round(options.offset ?? 0))
  const [rows, [{ total } = { total: 0 }]] = await Promise.all([
    db
      .select()
      .from(automationRuns)
      .where(where)
      .orderBy(desc(automationRuns.createdAt))
      .limit(limit)
      .offset(offset),
    db.select({ total: count() }).from(automationRuns).where(where),
  ])
  return { items: rows.map(toRunDto), total }
}

/** Links of one rule and note, by lower-case property name. */
export async function getEventLinks(
  ruleId: string,
  memoId: string,
): Promise<Record<string, EventLink>> {
  const rows = await db
    .select()
    .from(automationLinks)
    .where(and(eq(automationLinks.ruleId, ruleId), eq(automationLinks.memoId, memoId)))
  const links: Record<string, EventLink> = {}
  for (const row of rows) {
    links[row.linkKey] = { scheduleItemId: row.scheduleItemId ?? null, dateStr: row.dateStr }
  }
  return links
}

export async function saveEventLink(
  ruleId: string,
  memoId: string,
  key: string,
  link: EventLink,
): Promise<void> {
  const now = new Date()
  await db
    .insert(automationLinks)
    .values({
      ruleId,
      memoId,
      linkKey: key.trim().toLowerCase(),
      scheduleItemId: link.scheduleItemId,
      dateStr: link.dateStr,
    })
    .onConflictDoUpdate({
      target: [automationLinks.ruleId, automationLinks.memoId, automationLinks.linkKey],
      set: { scheduleItemId: link.scheduleItemId, dateStr: link.dateStr, updatedAt: now },
    })
}

/** Drops run-log rows older than the retention. Returns how many went. */
export async function pruneRuns(now: Date = new Date()): Promise<number> {
  const cutoff = new Date(now.getTime() - RUN_LOG_RETENTION_DAYS * 86_400_000)
  const removed = await db
    .delete(automationRuns)
    .where(lt(automationRuns.createdAt, cutoff))
    .returning({ id: automationRuns.id })
  return removed.length
}
