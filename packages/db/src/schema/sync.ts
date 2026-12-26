/**
 * Calendar sync by ICS and automations (workstream E), migration `0039_sync.sql`.
 *
 * Rules:
 * - Import only from `drizzle-orm` / `drizzle-orm/pg-core`. Never import from
 *   `../schema`: this file is re-exported from it, and that would be a cycle.
 * - Foreign keys to tables in `schema.ts` (`memos`) are declared in the SQL
 *   migration only.
 * - Personal tables have no `user_id`: the app has a single owner.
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

// ─── Calendar subscriptions (in) ──────────────────────────────────────────────

export type CalendarSubscriptionStatus = "ok" | "not_modified" | "error"

/** One private ICS address. `url` is a secret: never send it to the browser. */
export const calendarSubscriptions = pgTable(
  "calendar_subscriptions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    /** Index into the shared calendar palette. */
    color: integer("color").notNull().default(0),
    url: text("url").notNull(),
    urlHost: text("url_host").notNull().default(""),
    urlHint: text("url_hint").notNull().default(""),
    /** false = paused. */
    enabled: boolean("enabled").notNull().default(true),
    showInCalendar: boolean("show_in_calendar").notNull().default(true),
    refreshMinutes: integer("refresh_minutes").notNull().default(30),
    etag: text("etag"),
    lastModified: text("last_modified"),
    lastAttemptAt: timestamp("last_attempt_at", { withTimezone: true }),
    lastSuccessAt: timestamp("last_success_at", { withTimezone: true }),
    lastStatus: text("last_status").$type<CalendarSubscriptionStatus>(),
    lastError: text("last_error"),
    eventCount: integer("event_count").notNull().default(0),
    failureCount: integer("failure_count").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("calendar_subscriptions_created_at_idx").on(t.createdAt)],
)

export type ExternalEventStatus = "confirmed" | "tentative" | "cancelled"

/**
 * Events read from a subscription: one row per series or one-off
 * (`recurrenceKey` = "") and one per overridden instance. `data` is the parsed
 * event; recurrences are expanded when a window is queried.
 */
export const externalEvents = pgTable(
  "external_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** FK to `calendar_subscriptions` (ON DELETE CASCADE) in SQL. */
    subscriptionId: uuid("subscription_id").notNull(),
    uid: text("uid").notNull(),
    recurrenceKey: text("recurrence_key").notNull().default(""),
    status: text("status").$type<ExternalEventStatus>().notNull().default("confirmed"),
    isAllDay: boolean("is_all_day").notNull().default(false),
    isRecurring: boolean("is_recurring").notNull().default(false),
    firstStart: timestamp("first_start", { withTimezone: true }).notNull(),
    /** null = repeats without end. */
    lastEnd: timestamp("last_end", { withTimezone: true }),
    summary: text("summary").notNull().default(""),
    data: jsonb("data").$type<Record<string, unknown>>().notNull(),
    seenAt: timestamp("seen_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("external_events_identity_idx").on(t.subscriptionId, t.uid, t.recurrenceKey),
    index("external_events_span_idx").on(t.subscriptionId, t.firstStart, t.lastEnd),
  ],
)

// ─── Calendar feed (out) ──────────────────────────────────────────────────────

/** The private feed's token, hashed. One row at most (`id` = "default"). */
export const calendarFeedTokens = pgTable("calendar_feed_tokens", {
  id: text("id").primaryKey().default("default"),
  tokenHash: text("token_hash").notNull(),
  tokenHint: text("token_hint").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
  useCount: integer("use_count").notNull().default(0),
})

// ─── Automations ──────────────────────────────────────────────────────────────

export type AutomationTriggerValue =
  | "note.created"
  | "note.updated"
  | "note.filed"
  | "schedule.daily"

export const automationRules = pgTable(
  "automation_rules",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    enabled: boolean("enabled").notNull().default(false),
    trigger: text("trigger").$type<AutomationTriggerValue>().notNull(),
    /** Validated by `apps/site/src/lib/automations/model.ts`. */
    conditions: jsonb("conditions").$type<unknown[]>().notNull().default([]),
    actions: jsonb("actions").$type<unknown[]>().notNull().default([]),
    starterKey: text("starter_key"),
    failureCount: integer("failure_count").notNull().default(0),
    disabledReason: text("disabled_reason"),
    lastRunAt: timestamp("last_run_at", { withTimezone: true }),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("automation_rules_starter_key_idx").on(t.starterKey),
    index("automation_rules_sort_idx").on(t.sortOrder, t.createdAt),
  ],
)

export type AutomationRunStatus = "running" | "applied" | "no_change" | "failed" | "skipped"

/** Run ledger and run log: one row per rule and note version. */
export const automationRuns = pgTable(
  "automation_runs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** FK to `automation_rules` (ON DELETE CASCADE) in SQL. */
    ruleId: uuid("rule_id").notNull(),
    /** FK to `memos` (ON DELETE CASCADE) in SQL. */
    memoId: uuid("memo_id").notNull(),
    version: text("version").notNull(),
    trigger: text("trigger").notNull(),
    status: text("status").$type<AutomationRunStatus>().notNull().default("running"),
    summary: text("summary").notNull().default(""),
    noteTitle: text("note_title").notNull().default(""),
    actionIds: jsonb("action_ids").$type<string[]>().notNull().default([]),
    error: text("error"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("automation_runs_ledger_idx").on(t.ruleId, t.memoId, t.version),
    index("automation_runs_rule_created_idx").on(t.ruleId, t.createdAt),
    index("automation_runs_created_idx").on(t.createdAt),
  ],
)

/** The calendar event a rule made for a note from one of its date properties. */
export const automationLinks = pgTable(
  "automation_links",
  {
    ruleId: uuid("rule_id").notNull(),
    memoId: uuid("memo_id").notNull(),
    linkKey: text("link_key").notNull(),
    /** No FK on purpose: a deleted event stays remembered. */
    scheduleItemId: uuid("schedule_item_id"),
    dateStr: text("date_str").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.ruleId, t.memoId, t.linkKey] })],
)
