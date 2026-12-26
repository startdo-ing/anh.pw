import { db } from "@anh-pw/db"
import { goalCheckins, goals, journalEntries, memos } from "@anh-pw/db/schema"
import { and, asc, desc, eq, gte, ilike, inArray, lte, ne } from "drizzle-orm"
import {
  buildGoalSlugKey,
  extractGoalMentionSlugs,
  type GoalCheckinDto,
  type GoalHorizon,
  type GoalKind,
  type GoalMilestone,
  type GoalPillar,
  type GoalStatus,
  type GoalSummaryDto,
  isGoalHorizon,
  isGoalKind,
  isGoalPillar,
  isGoalStatus,
} from "../goals/goalHelpers"
import { resolveJournalPeriod } from "../journal/periods"
import { stripMarkdownForPreview } from "../notes/attachments"
import { activeMemoConditions, getLockedSpaceNames, type MemoItem } from "./memos"

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function isValidGoalUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_RE.test(value.trim())
}

function sanitizeMilestones(raw: unknown): GoalMilestone[] {
  if (!Array.isArray(raw)) return []
  const out: GoalMilestone[] = []
  for (const item of raw) {
    if (!item || typeof item !== "object") continue
    const title = String((item as { title?: unknown }).title ?? "")
      .trim()
      .slice(0, 160)
    if (!title) continue
    const rawId = String((item as { id?: unknown }).id ?? "").trim()
    const id = rawId || crypto.randomUUID().slice(0, 8)
    const done = Boolean((item as { done?: unknown }).done)
    out.push({ id, title, done })
    if (out.length >= 30) break
  }
  return out
}

function sanitizeInt(raw: unknown, fallback: number, min = 0, max = 1_000_000_000): number {
  const num = typeof raw === "number" ? Math.round(raw) : Number.parseInt(String(raw ?? ""), 10)
  if (!Number.isFinite(num)) return fallback
  return Math.min(max, Math.max(min, num))
}

function serializeCheckin(row: typeof goalCheckins.$inferSelect): GoalCheckinDto {
  return {
    id: row.id,
    goalId: row.goalId,
    periodKey: row.periodKey,
    status: row.status,
    valueSnapshot: row.valueSnapshot,
    note: row.note ?? "",
    createdAt: row.createdAt.toISOString(),
  }
}

async function hydrateGoals(rows: Array<typeof goals.$inferSelect>): Promise<GoalSummaryDto[]> {
  if (rows.length === 0) return []
  const ids = rows.map((r) => r.id)
  const checkinRows = await db
    .select()
    .from(goalCheckins)
    .where(inArray(goalCheckins.goalId, ids))
    .orderBy(desc(goalCheckins.createdAt))

  const byGoal = new Map<string, GoalCheckinDto[]>()
  for (const row of checkinRows) {
    const list = byGoal.get(row.goalId) ?? []
    if (list.length < 5) {
      list.push(serializeCheckin(row))
      byGoal.set(row.goalId, list)
    }
  }

  return rows.map((row) => {
    const recentCheckins = byGoal.get(row.id) ?? []
    return {
      id: row.id,
      title: row.title,
      slugKey: row.slugKey,
      why: row.why ?? "",
      pillar: row.pillar,
      kind: row.kind,
      horizon: row.horizon,
      periodKey: row.periodKey,
      startDateStr: row.startDateStr,
      endDateStr: row.endDateStr,
      parentGoalId: row.parentGoalId ?? null,
      status: row.status,
      currentValue: row.currentValue,
      targetValue: row.targetValue,
      unit: row.unit || "%",
      rhythmTarget: row.rhythmTarget ?? null,
      milestones: Array.isArray(row.milestones) ? row.milestones : [],
      notes: row.notes ?? "",
      recentCheckins,
      lastCheckinAt: recentCheckins[0]?.createdAt ?? null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    }
  })
}

export async function listGoals(options?: {
  horizon?: GoalHorizon
  periodKey?: string
  pillar?: GoalPillar
  overlapStartDateStr?: string
  overlapEndDateStr?: string
  excludeDropped?: boolean
}): Promise<GoalSummaryDto[]> {
  const conditions = []
  if (options?.horizon) conditions.push(eq(goals.horizon, options.horizon))
  if (options?.periodKey) conditions.push(eq(goals.periodKey, options.periodKey))
  if (options?.pillar) conditions.push(eq(goals.pillar, options.pillar))
  if (options?.overlapStartDateStr && options?.overlapEndDateStr) {
    conditions.push(lte(goals.startDateStr, options.overlapEndDateStr))
    conditions.push(gte(goals.endDateStr, options.overlapStartDateStr))
  }
  if (options?.excludeDropped) {
    conditions.push(ne(goals.status, "dropped"))
  }

  const rows = await db
    .select()
    .from(goals)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(asc(goals.pillar), desc(goals.startDateStr), asc(goals.title))

  return hydrateGoals(rows)
}

export async function getGoalById(id: string): Promise<GoalSummaryDto | null> {
  if (!isValidGoalUuid(id)) return null
  const rows = await db.select().from(goals).where(eq(goals.id, id)).limit(1)
  if (!rows[0]) return null
  const hydrated = await hydrateGoals(rows)
  return hydrated[0] ?? null
}

function escapeIlikeLiteral(raw: string): string {
  return raw.replace(/[\\%_]/g, "\\$&")
}

export interface GoalDetailDto {
  goal: GoalSummaryDto
  checkins: GoalCheckinDto[]
  childGoals: GoalSummaryDto[]
  linkedMemos: Array<{ id: string; preview: string; createdAt: string }>
  linkedReflections: Array<{
    id: string
    horizon: "day" | "week" | "month" | "quarter" | "year"
    periodKey: string
    headline: string
  }>
}

export async function getGoalDetailById(id: string): Promise<GoalDetailDto | null> {
  const goal = await getGoalById(id)
  if (!goal) return null

  const tokenPattern = `%^${escapeIlikeLiteral(goal.slugKey)}%`
  const [checkinRows, childRows, memoRows, reflectionRows, lockedSpaces] = await Promise.all([
    db
      .select()
      .from(goalCheckins)
      .where(eq(goalCheckins.goalId, goal.id))
      .orderBy(desc(goalCheckins.createdAt))
      .limit(40),
    db
      .select()
      .from(goals)
      .where(eq(goals.parentGoalId, goal.id))
      .orderBy(asc(goals.startDateStr), asc(goals.title)),
    db
      .select()
      .from(memos)
      .where(and(...activeMemoConditions(), ilike(memos.content, tokenPattern)))
      .orderBy(desc(memos.createdAt))
      .limit(60),
    db
      .select({
        id: journalEntries.id,
        horizon: journalEntries.horizon,
        periodKey: journalEntries.periodKey,
        headline: journalEntries.headline,
        body: journalEntries.body,
      })
      .from(journalEntries)
      .where(ilike(journalEntries.body, tokenPattern))
      .orderBy(desc(journalEntries.startDateStr))
      .limit(40),
    getLockedSpaceNames().catch(() => [] as string[]),
  ])

  const lockedSet = new Set(lockedSpaces)
  const childGoals = await hydrateGoals(childRows)
  const linkedMemos = (memoRows as MemoItem[])
    .filter(
      (m) =>
        (!m.space || !lockedSet.has(m.space)) &&
        extractGoalMentionSlugs(m.content).includes(goal.slugKey),
    )
    .slice(0, 25)
    .map((m) => ({
      id: m.id,
      preview: stripMarkdownForPreview(m.content, 120) || "Untitled note",
      createdAt: m.createdAt.toISOString(),
    }))

  const linkedReflections = reflectionRows
    .filter((r) => extractGoalMentionSlugs(r.body ?? "").includes(goal.slugKey))
    .slice(0, 20)
    .map((r) => ({
      id: r.id,
      horizon: r.horizon,
      periodKey: r.periodKey,
      headline: r.headline ?? "",
    }))

  return {
    goal,
    checkins: checkinRows.map(serializeCheckin),
    childGoals,
    linkedMemos,
    linkedReflections,
  }
}

export interface UpsertGoalInput {
  title: string
  slugKey?: string
  why?: string
  pillar?: GoalPillar
  kind?: GoalKind
  horizon: GoalHorizon
  periodKey: string
  parentGoalId?: string | null
  status?: GoalStatus
  currentValue?: number
  targetValue?: number
  unit?: string
  rhythmTarget?: string | null
  milestones?: GoalMilestone[]
  notes?: string
}

export async function createGoal(input: UpsertGoalInput): Promise<GoalSummaryDto> {
  const title = input.title.trim().slice(0, 180)
  if (!title) throw new Error("Goal title is required.")

  const horizon: GoalHorizon = isGoalHorizon(input.horizon) ? input.horizon : "quarter"
  const period = resolveJournalPeriod(horizon, input.periodKey)
  if (!period) {
    throw new Error(`Invalid periodKey "${input.periodKey}" for goal horizon "${horizon}".`)
  }

  const slugKey = buildGoalSlugKey(input.slugKey?.trim() || title)
  const pillar: GoalPillar = isGoalPillar(input.pillar) ? input.pillar : "craft"
  const kind: GoalKind = isGoalKind(input.kind) ? input.kind : "outcome"
  const status: GoalStatus = isGoalStatus(input.status) ? input.status : "on_track"

  const [row] = await db
    .insert(goals)
    .values({
      title,
      slugKey,
      why: (input.why ?? "").trim().slice(0, 600),
      pillar,
      kind,
      horizon,
      periodKey: period.periodKey,
      startDateStr: period.startDateStr,
      endDateStr: period.endDateStr,
      parentGoalId: isValidGoalUuid(input.parentGoalId) ? input.parentGoalId : null,
      status,
      currentValue: sanitizeInt(input.currentValue, 0),
      targetValue: sanitizeInt(input.targetValue, 100, 0),
      unit: (input.unit ?? "%").trim().slice(0, 24) || "%",
      rhythmTarget: input.rhythmTarget?.trim().slice(0, 80) || null,
      milestones: sanitizeMilestones(input.milestones ?? []),
      notes: (input.notes ?? "").trim().slice(0, 10000),
    })
    .returning()

  if (!row) throw new Error("Failed to create goal.")
  const hydrated = await hydrateGoals([row])
  if (!hydrated[0]) throw new Error("Failed to load created goal.")
  return hydrated[0]
}

export async function updateGoal(
  id: string,
  input: Partial<UpsertGoalInput>,
): Promise<GoalSummaryDto | null> {
  if (!isValidGoalUuid(id)) return null
  const existing = await getGoalById(id)
  if (!existing) return null

  const nextHorizon: GoalHorizon =
    input.horizon !== undefined && isGoalHorizon(input.horizon) ? input.horizon : existing.horizon
  const nextPeriodKey = input.periodKey !== undefined ? input.periodKey.trim() : existing.periodKey
  const period = resolveJournalPeriod(nextHorizon, nextPeriodKey)
  if (!period) {
    throw new Error(`Invalid periodKey "${nextPeriodKey}" for goal horizon "${nextHorizon}".`)
  }

  const patch: Partial<typeof goals.$inferInsert> = {
    horizon: nextHorizon,
    periodKey: period.periodKey,
    startDateStr: period.startDateStr,
    endDateStr: period.endDateStr,
    updatedAt: new Date(),
  }

  if (input.title !== undefined) {
    const clean = input.title.trim().slice(0, 180)
    if (!clean) throw new Error("Goal title cannot be empty.")
    patch.title = clean
  }
  if (input.slugKey !== undefined) {
    patch.slugKey = buildGoalSlugKey(input.slugKey)
  }
  if (input.why !== undefined) patch.why = input.why.trim().slice(0, 600)
  if (input.pillar !== undefined && isGoalPillar(input.pillar)) patch.pillar = input.pillar
  if (input.kind !== undefined && isGoalKind(input.kind)) patch.kind = input.kind
  if (input.status !== undefined && isGoalStatus(input.status)) patch.status = input.status
  if (input.parentGoalId !== undefined) {
    patch.parentGoalId =
      isValidGoalUuid(input.parentGoalId) && input.parentGoalId !== id ? input.parentGoalId : null
  }
  if (input.currentValue !== undefined) {
    patch.currentValue = sanitizeInt(input.currentValue, existing.currentValue)
  }
  if (input.targetValue !== undefined) {
    patch.targetValue = sanitizeInt(input.targetValue, existing.targetValue, 0)
  }
  if (input.unit !== undefined) {
    patch.unit = input.unit.trim().slice(0, 24) || "%"
  }
  if (input.rhythmTarget !== undefined) {
    patch.rhythmTarget = input.rhythmTarget?.trim().slice(0, 80) || null
  }
  if (input.milestones !== undefined) {
    patch.milestones = sanitizeMilestones(input.milestones)
  }
  if (input.notes !== undefined) patch.notes = input.notes.trim().slice(0, 10000)

  await db.update(goals).set(patch).where(eq(goals.id, id))
  return getGoalById(id)
}

export async function deleteGoal(id: string): Promise<boolean> {
  if (!isValidGoalUuid(id)) return false
  const deleted = await db.delete(goals).where(eq(goals.id, id)).returning({ id: goals.id })
  return deleted.length > 0
}

export async function recordGoalCheckin(input: {
  goalId: string
  periodKey: string
  status?: GoalStatus
  currentValue?: number
  note?: string
}): Promise<{ goal: GoalSummaryDto; checkin: GoalCheckinDto } | null> {
  const existing = await getGoalById(input.goalId)
  if (!existing) return null

  const nextStatus: GoalStatus =
    input.status !== undefined && isGoalStatus(input.status) ? input.status : existing.status
  const nextValue =
    input.currentValue !== undefined
      ? sanitizeInt(input.currentValue, existing.currentValue)
      : existing.currentValue
  const periodKey = input.periodKey.trim().slice(0, 32) || existing.periodKey
  const note = (input.note ?? "").trim().slice(0, 1000)

  const checkinRow = await db.transaction(async (tx) => {
    const [inserted] = await tx
      .insert(goalCheckins)
      .values({
        goalId: existing.id,
        periodKey,
        status: nextStatus,
        valueSnapshot: nextValue,
        note,
      })
      .returning()

    if (!inserted) throw new Error("Failed to record goal check-in.")

    await tx
      .update(goals)
      .set({
        status: nextStatus,
        currentValue: nextValue,
        updatedAt: new Date(),
      })
      .where(eq(goals.id, existing.id))

    return inserted
  })

  const updated = await getGoalById(existing.id)
  if (!updated) throw new Error("Failed to reload updated goal.")
  return {
    goal: updated,
    checkin: serializeCheckin(checkinRow),
  }
}
