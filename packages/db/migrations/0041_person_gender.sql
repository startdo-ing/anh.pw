-- Add optional gender column to people for profile metadata and card styling.

ALTER TABLE "people" ADD COLUMN IF NOT EXISTS "gender" text;
