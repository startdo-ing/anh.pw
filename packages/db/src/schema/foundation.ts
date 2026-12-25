/**
 * Foundation tables for the /notes personal OS (migration 0034).
 *
 * Feature schema files import only from `drizzle-orm` so they can be re-exported
 * from `schema.ts` without an import cycle. Foreign keys to tables that live in
 * `schema.ts` are declared in the SQL migration only.
 */
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core"

// ─── Job runner ───────────────────────────────────────────────────────────────

export type JobRunStatus = "running" | "done" | "failed" | "skipped"

/** One row per (job, period). The primary key is what stops a period running twice. */
export const jobRuns = pgTable(
  "job_runs",
  {
    jobKey: text("job_key").notNull(),
    periodKey: text("period_key").notNull(),
    status: text("status").$type<JobRunStatus>().notNull().default("running"),
    detail: text("detail"),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (t) => [
    primaryKey({ columns: [t.jobKey, t.periodKey] }),
    index("job_runs_started_at_idx").on(t.startedAt),
  ],
)

// ─── Notifications ────────────────────────────────────────────────────────────

export type NotificationChannel = "inapp" | "telegram" | "webpush"
export type NotificationDeliveryStatus = "sent" | "failed" | "skipped"
export type NotificationDelivery = Partial<Record<NotificationChannel, NotificationDeliveryStatus>>

export const notifications = pgTable(
  "notifications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    kind: text("kind").notNull(),
    title: text("title").notNull(),
    body: text("body").notNull().default(""),
    /** Same-origin path to open, e.g. `/notes?view=inbox`. */
    url: text("url"),
    /** Unique when set: a second notify() with the same key is dropped. */
    dedupeKey: text("dedupe_key"),
    delivery: jsonb("delivery").$type<NotificationDelivery>().notNull().default({}),
    readAt: timestamp("read_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("notifications_dedupe_key_idx").on(t.dedupeKey),
    index("notifications_created_at_idx").on(t.createdAt.desc()),
  ],
)

export const pushSubscriptions = pgTable(
  "push_subscriptions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    endpoint: text("endpoint").notNull(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    label: text("label").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    lastSuccessAt: timestamp("last_success_at", { withTimezone: true }),
    failureCount: integer("failure_count").notNull().default(0),
  },
  (t) => [uniqueIndex("push_subscriptions_endpoint_idx").on(t.endpoint)],
)

// ─── AI usage log (counts only, never content) ───────────────────────────────

export const aiUsage = pgTable(
  "ai_usage",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    feature: text("feature").notNull(),
    model: text("model").notNull().default(""),
    promptTokens: integer("prompt_tokens").notNull().default(0),
    completionTokens: integer("completion_tokens").notNull().default(0),
    durationMs: integer("duration_ms").notNull().default(0),
    ok: boolean("ok").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("ai_usage_created_at_idx").on(t.createdAt.desc()),
    index("ai_usage_feature_created_idx").on(t.feature, t.createdAt),
  ],
)

// ─── Action log with undo ─────────────────────────────────────────────────────

export type AssistantActionStatus = "applied" | "undone" | "undo_failed"

/** Serialisable inverse of an action. `op` selects the undo handler. */
export interface AssistantActionUndo {
  op: string
  [key: string]: unknown
}

export const assistantActions = pgTable(
  "assistant_actions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Who made the change: "assistant", "automation", "inbox", "telegram", … */
    source: text("source").notNull(),
    conversationId: uuid("conversation_id"),
    tool: text("tool").notNull(),
    summary: text("summary").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id"),
    before: jsonb("before").$type<Record<string, unknown> | null>(),
    after: jsonb("after").$type<Record<string, unknown> | null>(),
    undo: jsonb("undo").$type<AssistantActionUndo>().notNull(),
    status: text("status").$type<AssistantActionStatus>().notNull().default("applied"),
    /** Why the last undo attempt was refused or failed. */
    undoError: text("undo_error"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    undoneAt: timestamp("undone_at", { withTimezone: true }),
  },
  (t) => [
    index("assistant_actions_created_at_idx").on(t.createdAt.desc()),
    index("assistant_actions_entity_idx").on(t.entityType, t.entityId),
  ],
)
