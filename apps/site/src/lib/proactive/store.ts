/** Stored briefs and weekly reviews: one row per kind and period. */
import { db } from "@anh-pw/db"
import { type BriefDelivered, type BriefKind, briefs } from "@anh-pw/db/schema"
import { and, count, desc, eq, sql } from "drizzle-orm"
import type { BriefData, BriefHistoryEntry, StoredBrief } from "./types"

type BriefRow = typeof briefs.$inferSelect

const DAILY_KEY_RE = /^\d{4}-\d{2}-\d{2}$/
const WEEKLY_KEY_RE = /^\d{4}-W\d{2}$/

export function isBriefKind(value: unknown): value is BriefKind {
  return value === "daily" || value === "weekly"
}

/** A daily brief is keyed by its date, a weekly review by its ISO week. */
export function isBriefPeriodKey(kind: BriefKind, value: unknown): value is string {
  return typeof value === "string" && (kind === "daily" ? DAILY_KEY_RE : WEEKLY_KEY_RE).test(value)
}

function serialize(row: BriefRow): StoredBrief {
  return {
    id: row.id,
    kind: row.kind,
    periodKey: row.periodKey,
    data: row.data as unknown as BriefData,
    summary: row.summary,
    delivered: row.delivered ?? {},
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

/** Stores the brief for its period, replacing an earlier one for the same period. */
export async function saveBrief(input: {
  kind: BriefKind
  periodKey: string
  data: BriefData
  summary?: string
}): Promise<StoredBrief> {
  const data = input.data as unknown as Record<string, unknown>
  const summary = (input.summary ?? "").slice(0, 4000)
  const [row] = await db
    .insert(briefs)
    .values({ kind: input.kind, periodKey: input.periodKey, data, summary })
    .onConflictDoUpdate({
      target: [briefs.kind, briefs.periodKey],
      set: { data, summary, updatedAt: new Date() },
    })
    .returning()
  return serialize(row)
}

export async function setBriefDelivered(id: string, delivered: BriefDelivered): Promise<void> {
  await db.update(briefs).set({ delivered, updatedAt: new Date() }).where(eq(briefs.id, id))
}

export async function getBrief(kind: BriefKind, periodKey: string): Promise<StoredBrief | null> {
  const [row] = await db
    .select()
    .from(briefs)
    .where(and(eq(briefs.kind, kind), eq(briefs.periodKey, periodKey)))
    .limit(1)
  return row ? serialize(row) : null
}

/** Newest first. Only what the history list needs: never the full data. */
export async function listBriefHistory(options: {
  kind: BriefKind
  limit: number
  offset: number
}): Promise<{ items: BriefHistoryEntry[]; total: number }> {
  const where = eq(briefs.kind, options.kind)
  const [rows, [totals]] = await Promise.all([
    db
      .select({
        kind: briefs.kind,
        periodKey: briefs.periodKey,
        createdAt: briefs.createdAt,
        delivered: briefs.delivered,
        isEmpty: sql<boolean>`coalesce((${briefs.data}->>'isEmpty')::boolean, false)`,
      })
      .from(briefs)
      .where(where)
      .orderBy(desc(briefs.periodKey))
      .limit(options.limit)
      .offset(options.offset),
    db.select({ total: count() }).from(briefs).where(where),
  ])
  return {
    items: rows.map((row) => ({
      kind: row.kind,
      periodKey: row.periodKey,
      createdAt: row.createdAt.toISOString(),
      isEmpty: Boolean(row.isEmpty),
      delivered: row.delivered ?? {},
    })),
    total: totals?.total ?? 0,
  }
}

/** The most recent brief of a kind that was actually sent (has a delivery record). */
export async function getLastDeliveredBrief(
  kind: BriefKind,
): Promise<Pick<StoredBrief, "kind" | "periodKey" | "delivered"> | null> {
  const [row] = await db
    .select({ kind: briefs.kind, periodKey: briefs.periodKey, delivered: briefs.delivered })
    .from(briefs)
    .where(and(eq(briefs.kind, kind), sql`${briefs.delivered} ? 'at'`))
    .orderBy(desc(sql`${briefs.delivered}->>'at'`))
    .limit(1)
  return row ? { kind: row.kind, periodKey: row.periodKey, delivered: row.delivered ?? {} } : null
}
