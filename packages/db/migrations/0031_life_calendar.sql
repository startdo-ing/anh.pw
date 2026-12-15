CREATE TABLE IF NOT EXISTS "life_calendar_profile" (
  "id" text PRIMARY KEY DEFAULT 'default' NOT NULL,
  "birth_date_str" text NOT NULL,
  "expected_lifespan_years" smallint NOT NULL DEFAULT 80,
  "default_zoom" text NOT NULL DEFAULT 'weeks',
  "motto" text NOT NULL DEFAULT '',
  "updated_at" timestamp with time zone NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS "life_chapters" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "title" text NOT NULL,
  "start_date_str" text NOT NULL,
  "end_date_str" text,
  "color" text NOT NULL DEFAULT 'indigo',
  "description" text NOT NULL DEFAULT '',
  "sort_order" integer NOT NULL DEFAULT 0,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at" timestamp with time zone NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "life_chapters_start_date_idx" ON "life_chapters" ("start_date_str");

CREATE TABLE IF NOT EXISTS "life_milestones" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "title" text NOT NULL,
  "kind" text NOT NULL DEFAULT 'milestone',
  "date_str" text,
  "category" text NOT NULL DEFAULT 'personal',
  "icon" text NOT NULL DEFAULT '★',
  "note" text NOT NULL DEFAULT '',
  "is_done" boolean NOT NULL DEFAULT false,
  "completed_date_str" text,
  "linked_memo_id" uuid REFERENCES "memos"("id") ON DELETE SET NULL,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at" timestamp with time zone NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "life_milestones_kind_date_idx" ON "life_milestones" ("kind", "date_str");
CREATE INDEX IF NOT EXISTS "life_milestones_linked_memo_idx" ON "life_milestones" ("linked_memo_id");
