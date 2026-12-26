-- Add optional salutation (xưng hô) and is_pinned flag to people for richer PersonCard display and pinning.

ALTER TABLE "people" ADD COLUMN IF NOT EXISTS "salutation" text;
ALTER TABLE "people" ADD COLUMN IF NOT EXISTS "is_pinned" boolean NOT NULL DEFAULT false;
