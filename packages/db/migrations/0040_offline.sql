-- Offline writes for /notes (workstream F).
--
-- Idempotent: safe to run again. Additive only.

-- One row per write that carried an `Idempotency-Key`. A repeated key (the
-- answer was lost, so the device sent the write again) finds its row and gets
-- the earlier outcome instead of a second write. Never holds note content.
CREATE TABLE IF NOT EXISTS "offline_write_keys" (
  "key" uuid PRIMARY KEY NOT NULL,
  -- Which kind of write used the key; the same key for another kind is refused.
  "scope" text NOT NULL,
  "status" text NOT NULL DEFAULT 'running' CHECK ("status" IN ('running', 'done')),
  -- Id of the note or habit the write touched.
  "entity_id" text,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "completed_at" timestamp with time zone
);

CREATE INDEX IF NOT EXISTS "offline_write_keys_created_at_idx"
  ON "offline_write_keys" ("created_at");
