-- Incremental diff on top of 0001_initial.sql: adds the "quote" content type
-- and drops the unused canvas-layout columns (spatial canvas feature removed).
ALTER TYPE "public"."content_type" ADD VALUE 'quote';--> statement-breakpoint
ALTER TABLE "content_items" DROP COLUMN "canvas_offset_x";--> statement-breakpoint
ALTER TABLE "content_items" DROP COLUMN "canvas_offset_y";--> statement-breakpoint
ALTER TABLE "content_items" DROP COLUMN "layout_x";--> statement-breakpoint
ALTER TABLE "content_items" DROP COLUMN "layout_y";