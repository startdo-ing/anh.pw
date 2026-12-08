DO $$ BEGIN
  CREATE TYPE "public"."knowledge_entity_type" AS ENUM('content', 'memo');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "public"."memo_maturity" AS ENUM('seedling', 'budding', 'evergreen');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE "memos"
  ADD COLUMN IF NOT EXISTS "maturity" "memo_maturity" NOT NULL DEFAULT 'seedling';

CREATE INDEX IF NOT EXISTS "memos_maturity_idx" ON "memos" ("maturity");

CREATE TABLE IF NOT EXISTS "knowledge_links" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "source_type" "knowledge_entity_type" NOT NULL,
  "source_id" uuid NOT NULL,
  "target_type" "knowledge_entity_type" NOT NULL,
  "target_id" uuid NOT NULL,
  "target_snapshot_title" text NOT NULL DEFAULT '',
  "target_snapshot_description" text NOT NULL DEFAULT '',
  "target_slug" text,
  "is_target_removed" boolean NOT NULL DEFAULT false,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at" timestamp with time zone NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS "knowledge_links_pair_idx"
  ON "knowledge_links" ("source_type", "source_id", "target_type", "target_id");

CREATE INDEX IF NOT EXISTS "knowledge_links_source_idx"
  ON "knowledge_links" ("source_type", "source_id");

CREATE INDEX IF NOT EXISTS "knowledge_links_target_idx"
  ON "knowledge_links" ("target_type", "target_id");
