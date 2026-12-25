-- Proactive: stored daily briefs and weekly reviews, nudge history, and the
-- fixes to the renewal reminder history. Idempotent: safe to run again.

-- One brief per kind and period ("2026-12-25" daily, "2026-W52" weekly).
CREATE TABLE IF NOT EXISTS "briefs" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "kind" text NOT NULL CHECK ("kind" IN ('daily', 'weekly')),
  "period_key" text NOT NULL,
  "data" jsonb NOT NULL,
  "summary" text NOT NULL DEFAULT '',
  "delivered" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at" timestamp with time zone NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS "briefs_kind_period_idx"
  ON "briefs" ("kind", "period_key");
CREATE INDEX IF NOT EXISTS "briefs_created_at_idx" ON "briefs" ("created_at" DESC);

-- One row per nudge that reached the owner. The primary key is the claim: two
-- processes that race on the same item and day cannot both insert it.
CREATE TABLE IF NOT EXISTS "proactive_nudges" (
  "kind" text NOT NULL,
  "item_key" text NOT NULL,
  "date_key" text NOT NULL,
  "sent_at" timestamp with time zone NOT NULL DEFAULT now(),
  PRIMARY KEY ("kind", "item_key", "date_key")
);

CREATE INDEX IF NOT EXISTS "proactive_nudges_sent_at_idx" ON "proactive_nudges" ("sent_at");

-- Renewal reminders: "expired" used to be stored as days_before = 0, the same
-- value as "due today". It is now its own reminder, stored as days_before = -1.
-- A days_before = 0 row that was sent after its date was an "expired" reminder:
-- relabel it, so it is not sent a second time. Everything else stays as it is.
UPDATE "note_lifecycle_reminders" AS r
SET "days_before" = -1
WHERE r."days_before" = 0
  AND to_char(r."sent_at" AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD') > r."date_key"
  AND NOT EXISTS (
    SELECT 1 FROM "note_lifecycle_reminders" AS x
    WHERE x."memo_id" = r."memo_id"
      AND x."property_key" = r."property_key"
      AND x."date_key" = r."date_key"
      AND x."days_before" = -1
  );

-- The old reminder worker had no switch: it sent to Telegram whenever Telegram
-- was configured. It now follows Settings > Nudges, which is off by default.
-- Where the old worker was really in use (it has sent at least one reminder)
-- and no /notes settings have been saved yet, keep it on, so the reminders the
-- owner already relies on do not stop silently. Never overwrites saved settings.
INSERT INTO "site_settings" ("key", "value")
SELECT
  'notes_settings',
  '{"nudges":{"renewals":{"enabled":true}},"notifications":{"channels":{"telegram":true}}}'
WHERE EXISTS (SELECT 1 FROM "note_lifecycle_reminders")
ON CONFLICT ("key") DO NOTHING;
