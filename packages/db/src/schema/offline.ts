/**
 * Offline writes (workstream F), migration `0040_offline.sql`.
 * Import only from `drizzle-orm` / `drizzle-orm/pg-core` (see `./sync.ts`).
 */
import { index, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core"

export type OfflineWriteStatus = "running" | "done"

/** One row per write that carried an `Idempotency-Key`. Never holds note content. */
export const offlineWriteKeys = pgTable(
  "offline_write_keys",
  {
    key: uuid("key").primaryKey(),
    scope: text("scope").notNull(),
    status: text("status").$type<OfflineWriteStatus>().notNull().default("running"),
    entityId: text("entity_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
  },
  (t) => [index("offline_write_keys_created_at_idx").on(t.createdAt)],
)
