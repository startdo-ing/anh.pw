/**
 * Proactive (workstream B): stored briefs and weekly reviews, nudge history.
 * Migration `0036_proactive.sql`.
 *
 * Rules:
 * - Import only from `drizzle-orm` / `drizzle-orm/pg-core`. Never import from
 *   `../schema`: this file is re-exported from it, and that would be a cycle.
 * - Declare foreign keys to tables in `schema.ts` in the SQL migration only.
 * - Personal tables have no `user_id`: the app has a single owner.
 */
import {
  index,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core"

export type BriefKind = "daily" | "weekly"

/** What happened the last time this brief was sent. Channel values mirror `notify()`. */
export interface BriefDelivered {
  at?: string
  trigger?: "schedule" | "manual"
  notificationId?: string | null
  channels?: Partial<Record<"inapp" | "telegram" | "webpush", "sent" | "failed" | "skipped">>
}

/**
 * One stored brief per kind and period: "2026-12-25" for a daily brief,
 * "2026-W52" for a weekly review. `data` is locale-neutral structured data
 * (see `apps/site/src/lib/proactive/types.ts`); the page renders it.
 */
export const briefs = pgTable(
  "briefs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    kind: text("kind").$type<BriefKind>().notNull(),
    periodKey: text("period_key").notNull(),
    data: jsonb("data").$type<Record<string, unknown>>().notNull(),
    /** Optional opening written by the AI provider; empty when AI is off. */
    summary: text("summary").notNull().default(""),
    delivered: jsonb("delivered").$type<BriefDelivered>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // Declared UNIQUE in the migration: one brief per kind and period.
    uniqueIndex("briefs_kind_period_idx").on(t.kind, t.periodKey),
    index("briefs_created_at_idx").on(t.createdAt.desc()),
  ],
)

/**
 * One row per nudge that reached the owner. The primary key is the claim that
 * stops the same item being nudged twice on one day, also across processes.
 * A row is removed again when delivery failed, so the nudge is retried.
 */
export const proactiveNudges = pgTable(
  "proactive_nudges",
  {
    /** "goal" | "event" | "people". Renewals keep their history in `note_lifecycle_reminders`. */
    kind: text("kind").notNull(),
    /** The item, e.g. a goal id, "<event id>:<occurrence date>:<days before>", a person id. */
    itemKey: text("item_key").notNull(),
    /** YYYY-MM-DD in the notes timezone. */
    dateKey: text("date_key").notNull(),
    sentAt: timestamp("sent_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.kind, t.itemKey, t.dateKey] }),
    index("proactive_nudges_sent_at_idx").on(t.sentAt),
  ],
)
