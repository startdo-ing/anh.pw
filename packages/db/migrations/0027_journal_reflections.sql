DO $$ BEGIN
  CREATE TYPE "public"."journal_horizon" AS ENUM('day', 'week', 'month', 'quarter', 'year');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "journal_entries" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "horizon" "journal_horizon" NOT NULL,
  "period_key" text NOT NULL,
  "start_date_str" text NOT NULL,
  "end_date_str" text NOT NULL,
  "headline" text NOT NULL DEFAULT '',
  "mood" smallint,
  "body" text NOT NULL DEFAULT '',
  "tags" jsonb NOT NULL DEFAULT '[]'::jsonb,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at" timestamp with time zone NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS "journal_entries_horizon_period_idx"
  ON "journal_entries" ("horizon", "period_key");

CREATE INDEX IF NOT EXISTS "journal_entries_date_range_idx"
  ON "journal_entries" ("horizon", "start_date_str", "end_date_str");
