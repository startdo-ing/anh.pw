/**
 * Habits and the document vault (workstream D), migration `0038_life.sql`.
 * The Money view has no table: it reads the typed properties of notes.
 *
 * Rules:
 * - Import only from `drizzle-orm` / `drizzle-orm/pg-core`. Never import from
 *   `../schema`: this file is re-exported from it, and that would be a cycle.
 * - Foreign keys to tables in `schema.ts` (`goals`, `people`) are declared in
 *   the SQL migration only.
 * - Personal tables have no `user_id`: the app has a single owner.
 */
import {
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

// ─── Habits ───────────────────────────────────────────────────────────────────

export type HabitCadenceValue = "daily" | "weekdays" | "weekly"

export const habits = pgTable(
  "habits",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    /** Key of a built-in icon; "" is the default mark. */
    icon: text("icon").notNull().default(""),
    /** Index into the shared calendar palette; null = derived from the name. */
    color: integer("color"),
    cadence: text("cadence").$type<HabitCadenceValue>().notNull().default("daily"),
    /** ISO weekdays (1 = Monday … 7 = Sunday) for the `weekdays` cadence. */
    weekdays: jsonb("weekdays").$type<number[]>().notNull().default([]),
    /** Days per ISO week for the `weekly` cadence. */
    weeklyTarget: integer("weekly_target").notNull().default(3),
    /** Check-ins a day needs before it counts. */
    dailyTarget: integer("daily_target").notNull().default(1),
    /** Optional rhythm goal (FK to `goals` in SQL, ON DELETE SET NULL). */
    goalId: uuid("goal_id"),
    /** First day the habit counts, YYYY-MM-DD in the notes timezone. */
    startDateStr: text("start_date_str").notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    /** The day it was archived: streaks freeze here. */
    archivedDateStr: text("archived_date_str"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("habits_archived_sort_idx").on(t.archivedAt, t.sortOrder, t.createdAt),
    index("habits_goal_id_idx").on(t.goalId),
  ],
)

/** One row per habit and day; no row means no check-in. */
export const habitCheckins = pgTable(
  "habit_checkins",
  {
    /** FK to `habits` in SQL, ON DELETE CASCADE. */
    habitId: uuid("habit_id").notNull(),
    dateStr: text("date_str").notNull(),
    count: integer("count").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.habitId, t.dateStr] }),
    index("habit_checkins_date_idx").on(t.dateStr),
  ],
)

// ─── Document vault ───────────────────────────────────────────────────────────

export type VaultDocTypeValue =
  | "passport"
  | "id"
  | "insurance"
  | "warranty"
  | "contract"
  | "certificate"
  | "other"

export const vaultDocuments = pgTable(
  "vault_documents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    title: text("title").notNull(),
    docType: text("doc_type").$type<VaultDocTypeValue>().notNull().default("other"),
    holderName: text("holder_name").notNull().default(""),
    /** Optional link to a person (FK to `people` in SQL, ON DELETE SET NULL). */
    personId: uuid("person_id"),
    issueDateStr: text("issue_date_str"),
    expiryDateStr: text("expiry_date_str"),
    /** Days before expiry to remind on, largest first. */
    reminderDays: jsonb("reminder_days").$type<number[]>().notNull().default([30, 7]),
    notes: text("notes").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("vault_documents_expiry_idx").on(t.expiryDateStr),
    index("vault_documents_person_id_idx").on(t.personId),
  ],
)

/**
 * Metadata of an encrypted file. The bytes live on disk under `VAULT_DIR`,
 * named by `storageKey`; the original filename exists only here.
 */
export const vaultFiles = pgTable(
  "vault_files",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** FK to `vault_documents` in SQL, ON DELETE CASCADE. */
    documentId: uuid("document_id").notNull(),
    originalName: text("original_name").notNull(),
    mime: text("mime").notNull(),
    /** Size of the original file, before encryption. */
    sizeBytes: integer("size_bytes").notNull(),
    storageKey: text("storage_key").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("vault_files_storage_key_idx").on(t.storageKey),
    index("vault_files_document_id_idx").on(t.documentId),
  ],
)
