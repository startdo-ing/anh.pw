ALTER TYPE "public"."content_status" ADD VALUE IF NOT EXISTS 'scheduled';
--> statement-breakpoint
ALTER TABLE "content_items" ADD COLUMN IF NOT EXISTS "scheduled_at" timestamp with time zone;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "content_items_status_scheduled_idx" ON "content_items" ("status", "scheduled_at");
