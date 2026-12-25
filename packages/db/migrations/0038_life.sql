-- Habits and the document vault (workstream D: money, vault, habits).
--
-- Idempotent: safe to run again. Additive only: no existing column changes.
-- The Money view needs no table: it reads the typed properties of notes.

-- ─── Habits ──────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS "habits" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "name" text NOT NULL,
  -- Key of a built-in icon ('' = the default mark). Never markup.
  "icon" text NOT NULL DEFAULT '',
  -- Index into the shared calendar palette; NULL = derived from the name.
  "color" integer,
  "cadence" text NOT NULL DEFAULT 'daily'
    CHECK ("cadence" IN ('daily', 'weekdays', 'weekly')),
  -- ISO weekdays (1 = Monday … 7 = Sunday) for the 'weekdays' cadence.
  "weekdays" jsonb NOT NULL DEFAULT '[]'::jsonb,
  -- Days per ISO week for the 'weekly' cadence.
  "weekly_target" integer NOT NULL DEFAULT 3
    CHECK ("weekly_target" BETWEEN 1 AND 7),
  -- Check-ins a day needs before it counts.
  "daily_target" integer NOT NULL DEFAULT 1
    CHECK ("daily_target" BETWEEN 1 AND 99),
  "goal_id" uuid REFERENCES "goals" ("id") ON DELETE SET NULL,
  -- First day the habit counts, in the notes timezone.
  "start_date_str" text NOT NULL
    CHECK ("start_date_str" ~ '^\d{4}-\d{2}-\d{2}$'),
  "sort_order" integer NOT NULL DEFAULT 0,
  "archived_at" timestamp with time zone,
  -- The day it was archived, in the notes timezone: streaks freeze here.
  "archived_date_str" text
    CHECK ("archived_date_str" IS NULL OR "archived_date_str" ~ '^\d{4}-\d{2}-\d{2}$'),
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at" timestamp with time zone NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "habits_archived_sort_idx"
  ON "habits" ("archived_at", "sort_order", "created_at");
CREATE INDEX IF NOT EXISTS "habits_goal_id_idx" ON "habits" ("goal_id");

-- One row per habit and day. No row means no check-in.
CREATE TABLE IF NOT EXISTS "habit_checkins" (
  "habit_id" uuid NOT NULL REFERENCES "habits" ("id") ON DELETE CASCADE,
  "date_str" text NOT NULL CHECK ("date_str" ~ '^\d{4}-\d{2}-\d{2}$'),
  "count" integer NOT NULL DEFAULT 1 CHECK ("count" BETWEEN 1 AND 99),
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at" timestamp with time zone NOT NULL DEFAULT now(),
  PRIMARY KEY ("habit_id", "date_str")
);

CREATE INDEX IF NOT EXISTS "habit_checkins_date_idx" ON "habit_checkins" ("date_str");

-- ─── Document vault ──────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS "vault_documents" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "title" text NOT NULL,
  "doc_type" text NOT NULL DEFAULT 'other'
    CHECK ("doc_type" IN ('passport', 'id', 'insurance', 'warranty', 'contract', 'certificate', 'other')),
  -- Free-text holder; "person_id" optionally links the holder to a person.
  "holder_name" text NOT NULL DEFAULT '',
  "person_id" uuid REFERENCES "people" ("id") ON DELETE SET NULL,
  "issue_date_str" text
    CHECK ("issue_date_str" IS NULL OR "issue_date_str" ~ '^\d{4}-\d{2}-\d{2}$'),
  "expiry_date_str" text
    CHECK ("expiry_date_str" IS NULL OR "expiry_date_str" ~ '^\d{4}-\d{2}-\d{2}$'),
  -- Days before expiry to remind on, largest first, e.g. [30, 7].
  "reminder_days" jsonb NOT NULL DEFAULT '[30, 7]'::jsonb,
  "notes" text NOT NULL DEFAULT '',
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at" timestamp with time zone NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "vault_documents_expiry_idx" ON "vault_documents" ("expiry_date_str");
CREATE INDEX IF NOT EXISTS "vault_documents_person_id_idx" ON "vault_documents" ("person_id");

-- Metadata of an encrypted file. The bytes live on disk under VAULT_DIR, named
-- by "storage_key"; the original filename exists only in this table.
CREATE TABLE IF NOT EXISTS "vault_files" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "document_id" uuid NOT NULL REFERENCES "vault_documents" ("id") ON DELETE CASCADE,
  "original_name" text NOT NULL,
  "mime" text NOT NULL
    CHECK ("mime" IN ('application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/gif')),
  -- Size of the original file, before encryption.
  "size_bytes" integer NOT NULL CHECK ("size_bytes" > 0),
  "storage_key" text NOT NULL CHECK ("storage_key" ~ '^[a-f0-9]{32}$'),
  "created_at" timestamp with time zone NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS "vault_files_storage_key_idx" ON "vault_files" ("storage_key");
CREATE INDEX IF NOT EXISTS "vault_files_document_id_idx" ON "vault_files" ("document_id");
