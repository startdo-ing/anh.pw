ALTER TABLE "content_items" ADD COLUMN IF NOT EXISTS "seo_title" text;
--> statement-breakpoint
ALTER TABLE "content_items" ADD COLUMN IF NOT EXISTS "seo_description" text;
