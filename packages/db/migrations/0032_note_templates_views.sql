CREATE TABLE IF NOT EXISTS "note_templates" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "name" text NOT NULL,
  "description" text NOT NULL DEFAULT '',
  "properties" jsonb NOT NULL DEFAULT '[]'::jsonb,
  "starter_body" text NOT NULL DEFAULT '',
  "tags" jsonb NOT NULL DEFAULT '[]'::jsonb,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at" timestamp with time zone NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS "note_templates_name_idx" ON "note_templates" ("name");

CREATE TABLE IF NOT EXISTS "note_space_views" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "space" text NOT NULL,
  "name" text NOT NULL,
  "layout" text NOT NULL DEFAULT 'list',
  "filter" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "sort" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "columns" jsonb NOT NULL DEFAULT '[]'::jsonb,
  "totals" jsonb NOT NULL DEFAULT '[]'::jsonb,
  "sort_order" integer NOT NULL DEFAULT 0,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at" timestamp with time zone NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "note_space_views_space_idx" ON "note_space_views" ("space", "sort_order");

CREATE TABLE IF NOT EXISTS "note_lifecycle_reminders" (
  "memo_id" uuid NOT NULL REFERENCES "memos"("id") ON DELETE CASCADE,
  "property_key" text NOT NULL,
  "date_key" text NOT NULL,
  "days_before" integer NOT NULL,
  "sent_at" timestamp with time zone NOT NULL DEFAULT now(),
  PRIMARY KEY ("memo_id", "property_key", "date_key", "days_before")
);
