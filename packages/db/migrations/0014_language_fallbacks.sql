ALTER TABLE content_items
ADD COLUMN IF NOT EXISTS language_fallbacks jsonb NOT NULL DEFAULT '{}'::jsonb;
