DO $$ BEGIN
  CREATE TYPE "public"."shelf_kind" AS ENUM('book', 'paper', 'video', 'podcast', 'course');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "public"."shelf_status" AS ENUM('consuming', 'finished', 'queued', 'dropped');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "shelf_items" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "kind" "shelf_kind" NOT NULL DEFAULT 'book',
  "status" "shelf_status" NOT NULL DEFAULT 'consuming',
  "title" text NOT NULL,
  "creator" text,
  "url" text,
  "cover_url" text,
  "rating" smallint,
  "takeaway" text NOT NULL DEFAULT '',
  "linked_refs" jsonb NOT NULL DEFAULT '[]'::jsonb,
  "started_at" timestamp with time zone,
  "finished_at" timestamp with time zone,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at" timestamp with time zone NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "shelf_items_status_idx" ON "shelf_items" ("status");
CREATE INDEX IF NOT EXISTS "shelf_items_kind_idx" ON "shelf_items" ("kind");
CREATE INDEX IF NOT EXISTS "shelf_items_updated_at_idx" ON "shelf_items" ("updated_at");

INSERT INTO "reserved_paths" ("path", "note")
VALUES
  ('now', 'Personal OS /now page'),
  ('shelf', 'Personal OS /shelf page'),
  ('ask', 'Semantic Knowledge Q&A page')
ON CONFLICT ("path") DO NOTHING;
