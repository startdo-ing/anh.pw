ALTER TABLE "memos" ADD COLUMN IF NOT EXISTS "deleted_at" timestamp with time zone;
CREATE INDEX IF NOT EXISTS "memos_deleted_at_idx" ON "memos" ("deleted_at");
