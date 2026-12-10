DO $$ BEGIN
  CREATE TYPE "public"."person_circle" AS ENUM('inner', 'close', 'work', 'family', 'acquaintance');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "public"."schedule_item_kind" AS ENUM('mr', 'event');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "public"."mr_status" AS ENUM('draft', 'requested', 'confirmed', 'done', 'cancelled');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "public"."schedule_recurrence" AS ENUM('none', 'yearly_solar', 'yearly_lunar', 'monthly_lunar');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "people" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "name" text NOT NULL,
  "nickname" text,
  "avatar_url" text,
  "circle" "person_circle" NOT NULL DEFAULT 'acquaintance',
  "cadence_days" integer,
  "role" text,
  "organization" text,
  "location" text,
  "memory_cue" text NOT NULL DEFAULT '',
  "how_we_met" text NOT NULL DEFAULT '',
  "introduced_by_person_id" uuid REFERENCES "people"("id") ON DELETE SET NULL,
  "tags" jsonb NOT NULL DEFAULT '[]'::jsonb,
  "quick_facts" jsonb NOT NULL DEFAULT '[]'::jsonb,
  "birthday_month" smallint,
  "birthday_day" smallint,
  "birthday_year" smallint,
  "birthday_is_lunar" boolean NOT NULL DEFAULT false,
  "notes" text NOT NULL DEFAULT '',
  "last_contacted_at" timestamp with time zone,
  "is_archived" boolean NOT NULL DEFAULT false,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at" timestamp with time zone NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "people_name_idx" ON "people" ("name");
CREATE INDEX IF NOT EXISTS "people_circle_idx" ON "people" ("circle");
CREATE INDEX IF NOT EXISTS "people_last_contacted_idx" ON "people" ("last_contacted_at");
CREATE INDEX IF NOT EXISTS "people_is_archived_idx" ON "people" ("is_archived");

CREATE TABLE IF NOT EXISTS "schedule_items" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "kind" "schedule_item_kind" NOT NULL,
  "title" text NOT NULL,
  "mr_status" "mr_status" NOT NULL DEFAULT 'confirmed',
  "date_str" text NOT NULL,
  "end_date_str" text,
  "start_time" text,
  "end_time" text,
  "recurrence" "schedule_recurrence" NOT NULL DEFAULT 'none',
  "lunar_month" smallint,
  "lunar_day" smallint,
  "origin_year" smallint,
  "location" text,
  "agenda" text NOT NULL DEFAULT '',
  "outcome" text NOT NULL DEFAULT '',
  "outcome_memo_id" uuid REFERENCES "memos"("id") ON DELETE SET NULL,
  "reminder_days" jsonb NOT NULL DEFAULT '[7, 1, 0]'::jsonb,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at" timestamp with time zone NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "schedule_items_kind_date_idx" ON "schedule_items" ("kind", "date_str");
CREATE INDEX IF NOT EXISTS "schedule_items_recurrence_idx" ON "schedule_items" ("recurrence");
CREATE INDEX IF NOT EXISTS "schedule_items_mr_status_idx" ON "schedule_items" ("mr_status");

CREATE TABLE IF NOT EXISTS "schedule_item_people" (
  "schedule_item_id" uuid NOT NULL REFERENCES "schedule_items"("id") ON DELETE CASCADE,
  "person_id" uuid NOT NULL REFERENCES "people"("id") ON DELETE CASCADE,
  PRIMARY KEY ("schedule_item_id", "person_id")
);

CREATE INDEX IF NOT EXISTS "schedule_item_people_person_idx" ON "schedule_item_people" ("person_id");
