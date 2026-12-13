ALTER TABLE "memos"
  ADD COLUMN IF NOT EXISTS "stream_scope" text NOT NULL DEFAULT 'main';

CREATE INDEX IF NOT EXISTS "memos_stream_scope_idx" ON "memos" ("stream_scope");

ALTER TABLE "people"
  ADD COLUMN IF NOT EXISTS "avatar_media_asset_id" uuid REFERENCES "media_assets"("id") ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS "person_assets" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "person_id" uuid NOT NULL REFERENCES "people"("id") ON DELETE CASCADE,
  "media_asset_id" uuid NOT NULL REFERENCES "media_assets"("id") ON DELETE CASCADE,
  "category" text NOT NULL DEFAULT 'other',
  "title" text NOT NULL DEFAULT '',
  "note" text NOT NULL DEFAULT '',
  "created_at" timestamp with time zone NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "person_assets_person_created_idx" ON "person_assets" ("person_id", "created_at");
CREATE INDEX IF NOT EXISTS "person_assets_media_asset_idx" ON "person_assets" ("media_asset_id");

CREATE TABLE IF NOT EXISTS "person_memos" (
  "person_id" uuid NOT NULL REFERENCES "people"("id") ON DELETE CASCADE,
  "memo_id" uuid NOT NULL REFERENCES "memos"("id") ON DELETE CASCADE,
  "source" text NOT NULL DEFAULT 'manual',
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  PRIMARY KEY ("person_id", "memo_id")
);

CREATE INDEX IF NOT EXISTS "person_memos_person_idx" ON "person_memos" ("person_id");
CREATE INDEX IF NOT EXISTS "person_memos_memo_idx" ON "person_memos" ("memo_id");

CREATE TABLE IF NOT EXISTS "journal_entry_people" (
  "journal_entry_id" uuid NOT NULL REFERENCES "journal_entries"("id") ON DELETE CASCADE,
  "person_id" uuid NOT NULL REFERENCES "people"("id") ON DELETE CASCADE,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  PRIMARY KEY ("journal_entry_id", "person_id")
);

CREATE INDEX IF NOT EXISTS "journal_entry_people_entry_idx" ON "journal_entry_people" ("journal_entry_id");
CREATE INDEX IF NOT EXISTS "journal_entry_people_person_idx" ON "journal_entry_people" ("person_id");
