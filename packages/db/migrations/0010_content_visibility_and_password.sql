ALTER TYPE "public"."content_status" ADD VALUE IF NOT EXISTS 'unlisted';
--> statement-breakpoint
ALTER TYPE "public"."content_status" ADD VALUE IF NOT EXISTS 'protected';
--> statement-breakpoint
ALTER TYPE "public"."content_status" ADD VALUE IF NOT EXISTS 'public';
--> statement-breakpoint
ALTER TABLE "content_items" ADD COLUMN IF NOT EXISTS "password_hash" text;
