DO $$ BEGIN
  CREATE TYPE "memo_visibility" AS ENUM('private', 'protected', 'public');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

CREATE TABLE IF NOT EXISTS "memos" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "content" text DEFAULT '' NOT NULL,
  "visibility" "memo_visibility" DEFAULT 'private' NOT NULL,
  "is_pinned" boolean DEFAULT false NOT NULL,
  "is_archived" boolean DEFAULT false NOT NULL,
  "space" text,
  "metadata" jsonb,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "memos_created_at_idx" ON "memos" ("created_at" DESC);
CREATE INDEX IF NOT EXISTS "memos_visibility_idx" ON "memos" ("visibility");
CREATE INDEX IF NOT EXISTS "memos_is_pinned_idx" ON "memos" ("is_pinned");
CREATE INDEX IF NOT EXISTS "memos_is_archived_idx" ON "memos" ("is_archived");
CREATE INDEX IF NOT EXISTS "memos_space_idx" ON "memos" ("space");
