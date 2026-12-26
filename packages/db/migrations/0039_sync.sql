-- Calendar sync by ICS and automations (workstream E).
--
-- Idempotent: safe to run again. Additive only: no existing column changes.

-- ─── Calendar subscriptions (in) ─────────────────────────────────────────────

-- One private ICS address the owner subscribed to. The address is a secret:
-- it is never returned to the browser after saving and never logged.
CREATE TABLE IF NOT EXISTS "calendar_subscriptions" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "name" text NOT NULL,
  -- Index into the shared calendar palette.
  "color" integer NOT NULL DEFAULT 0 CHECK ("color" BETWEEN 0 AND 6),
  "url" text NOT NULL,
  -- What the settings page shows instead of the address: its host and a masked tail.
  "url_host" text NOT NULL DEFAULT '',
  "url_hint" text NOT NULL DEFAULT '',
  -- false = paused: kept, shown, not refreshed.
  "enabled" boolean NOT NULL DEFAULT true,
  "show_in_calendar" boolean NOT NULL DEFAULT true,
  "refresh_minutes" integer NOT NULL DEFAULT 30
    CHECK ("refresh_minutes" BETWEEN 5 AND 1440),
  -- Validators for the conditional GET.
  "etag" text,
  "last_modified" text,
  "last_attempt_at" timestamp with time zone,
  "last_success_at" timestamp with time zone,
  "last_status" text CHECK ("last_status" IN ('ok', 'not_modified', 'error')),
  -- A short reason code plus detail; never contains the address.
  "last_error" text,
  "event_count" integer NOT NULL DEFAULT 0,
  "failure_count" integer NOT NULL DEFAULT 0,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at" timestamp with time zone NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "calendar_subscriptions_created_at_idx"
  ON "calendar_subscriptions" ("created_at");

-- Events read from a subscription. Never mixed into schedule_items: these are
-- read-only and disappear when the feed drops them or the subscription goes.
-- One row per series or one-off (recurrence_key = '') and one per overridden
-- instance. Recurrences are expanded when a window is queried, from "data".
CREATE TABLE IF NOT EXISTS "external_events" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "subscription_id" uuid NOT NULL
    REFERENCES "calendar_subscriptions" ("id") ON DELETE CASCADE,
  "uid" text NOT NULL,
  "recurrence_key" text NOT NULL DEFAULT '',
  "status" text NOT NULL DEFAULT 'confirmed'
    CHECK ("status" IN ('confirmed', 'tentative', 'cancelled')),
  "is_all_day" boolean NOT NULL DEFAULT false,
  "is_recurring" boolean NOT NULL DEFAULT false,
  -- The span the row can touch: first start, and last end (NULL = repeats without end).
  "first_start" timestamp with time zone NOT NULL,
  "last_end" timestamp with time zone,
  "summary" text NOT NULL DEFAULT '',
  -- The parsed event (IcsEvent in apps/site/src/lib/sync/ics/types.ts).
  "data" jsonb NOT NULL,
  -- The refresh that last saw the row; older rows are removed by that refresh.
  "seen_at" timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at" timestamp with time zone NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS "external_events_identity_idx"
  ON "external_events" ("subscription_id", "uid", "recurrence_key");
CREATE INDEX IF NOT EXISTS "external_events_span_idx"
  ON "external_events" ("subscription_id", "first_start", "last_end");

-- ─── Calendar feed (out) ─────────────────────────────────────────────────────

-- The private feed of the owner's own calendar. Only a SHA-256 of the token is
-- stored; the address is shown once, when it is created or rotated.
CREATE TABLE IF NOT EXISTS "calendar_feed_tokens" (
  "id" text PRIMARY KEY DEFAULT 'default' NOT NULL CHECK ("id" = 'default'),
  "token_hash" text NOT NULL,
  -- Last characters of the token, to tell addresses apart in settings.
  "token_hint" text NOT NULL DEFAULT '',
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "last_used_at" timestamp with time zone,
  "use_count" integer NOT NULL DEFAULT 0
);

-- ─── Automations ─────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS "automation_rules" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "name" text NOT NULL,
  "enabled" boolean NOT NULL DEFAULT false,
  "trigger" text NOT NULL
    CHECK ("trigger" IN ('note.created', 'note.updated', 'note.filed', 'schedule.daily')),
  -- Validated lists (apps/site/src/lib/automations/model.ts). Never code.
  "conditions" jsonb NOT NULL DEFAULT '[]'::jsonb,
  "actions" jsonb NOT NULL DEFAULT '[]'::jsonb,
  -- Set on rules added from a starter, so a starter is offered once.
  "starter_key" text,
  -- Failures in a row; the rule is switched off when it reaches the limit.
  "failure_count" integer NOT NULL DEFAULT 0,
  -- Why the engine switched the rule off, when it did.
  "disabled_reason" text,
  "last_run_at" timestamp with time zone,
  "sort_order" integer NOT NULL DEFAULT 0,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at" timestamp with time zone NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS "automation_rules_starter_key_idx"
  ON "automation_rules" ("starter_key") WHERE "starter_key" IS NOT NULL;
CREATE INDEX IF NOT EXISTS "automation_rules_sort_idx"
  ON "automation_rules" ("sort_order", "created_at");

-- The run ledger and the run log in one: a rule handles one version of a note
-- once (the unique index is the claim), and each row says what it did.
CREATE TABLE IF NOT EXISTS "automation_runs" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "rule_id" uuid NOT NULL REFERENCES "automation_rules" ("id") ON DELETE CASCADE,
  "memo_id" uuid NOT NULL REFERENCES "memos" ("id") ON DELETE CASCADE,
  -- The note's updated_at when the rule looked at it (plus the day for daily rules).
  "version" text NOT NULL,
  "trigger" text NOT NULL,
  "status" text NOT NULL DEFAULT 'running'
    CHECK ("status" IN ('running', 'applied', 'no_change', 'failed', 'skipped')),
  -- One line: what the rule did. No note text beyond its title.
  "summary" text NOT NULL DEFAULT '',
  "note_title" text NOT NULL DEFAULT '',
  -- Ids in assistant_actions, for the Undo links.
  "action_ids" jsonb NOT NULL DEFAULT '[]'::jsonb,
  "error" text,
  "created_at" timestamp with time zone NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS "automation_runs_ledger_idx"
  ON "automation_runs" ("rule_id", "memo_id", "version");
CREATE INDEX IF NOT EXISTS "automation_runs_rule_created_idx"
  ON "automation_runs" ("rule_id", "created_at" DESC);
CREATE INDEX IF NOT EXISTS "automation_runs_created_idx"
  ON "automation_runs" ("created_at" DESC);

-- "Create a calendar event from a date property": which event a rule made for
-- a note, so it is made once and follows the date when it changes.
CREATE TABLE IF NOT EXISTS "automation_links" (
  "rule_id" uuid NOT NULL REFERENCES "automation_rules" ("id") ON DELETE CASCADE,
  "memo_id" uuid NOT NULL REFERENCES "memos" ("id") ON DELETE CASCADE,
  -- The property the event was made from.
  "link_key" text NOT NULL,
  -- No foreign key on purpose: when the owner deletes or undoes the event the
  -- row stays, so the same date does not bring it back.
  "schedule_item_id" uuid,
  "date_str" text NOT NULL CHECK ("date_str" ~ '^\d{4}-\d{2}-\d{2}$'),
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at" timestamp with time zone NOT NULL DEFAULT now(),
  PRIMARY KEY ("rule_id", "memo_id", "link_key")
);
