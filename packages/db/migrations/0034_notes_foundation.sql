-- Foundation for the /notes personal OS: job runner, notifications, web push
-- subscriptions, AI usage log and the action log with undo.
--
-- Idempotent: safe to run again. Numbers 0035-0039 are reserved for the feature
-- workstreams (0035 assistant, 0036 proactive, 0037 capture, 0038 life, 0039 sync).

-- One row per (job, period). The primary key is the claim: two processes that
-- race on the same period cannot both insert it.
CREATE TABLE IF NOT EXISTS "job_runs" (
  "job_key" text NOT NULL,
  "period_key" text NOT NULL,
  "status" text NOT NULL DEFAULT 'running'
    CHECK ("status" IN ('running', 'done', 'failed', 'skipped')),
  "detail" text,
  "started_at" timestamp with time zone NOT NULL DEFAULT now(),
  "finished_at" timestamp with time zone,
  PRIMARY KEY ("job_key", "period_key")
);

CREATE INDEX IF NOT EXISTS "job_runs_started_at_idx" ON "job_runs" ("started_at");

CREATE TABLE IF NOT EXISTS "notifications" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "kind" text NOT NULL,
  "title" text NOT NULL,
  "body" text NOT NULL DEFAULT '',
  "url" text,
  "dedupe_key" text,
  "delivery" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "read_at" timestamp with time zone,
  "created_at" timestamp with time zone NOT NULL DEFAULT now()
);

-- NULLs are distinct, so only notifications that set a key are deduplicated.
CREATE UNIQUE INDEX IF NOT EXISTS "notifications_dedupe_key_idx"
  ON "notifications" ("dedupe_key");
CREATE INDEX IF NOT EXISTS "notifications_created_at_idx"
  ON "notifications" ("created_at" DESC);

CREATE TABLE IF NOT EXISTS "push_subscriptions" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "endpoint" text NOT NULL,
  "p256dh" text NOT NULL,
  "auth" text NOT NULL,
  "label" text NOT NULL DEFAULT '',
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "last_success_at" timestamp with time zone,
  "failure_count" integer NOT NULL DEFAULT 0
);

CREATE UNIQUE INDEX IF NOT EXISTS "push_subscriptions_endpoint_idx"
  ON "push_subscriptions" ("endpoint");

-- Counts only. No prompt, completion or any other content is ever stored here.
CREATE TABLE IF NOT EXISTS "ai_usage" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "feature" text NOT NULL,
  "model" text NOT NULL DEFAULT '',
  "prompt_tokens" integer NOT NULL DEFAULT 0,
  "completion_tokens" integer NOT NULL DEFAULT 0,
  "duration_ms" integer NOT NULL DEFAULT 0,
  "ok" boolean NOT NULL DEFAULT true,
  "created_at" timestamp with time zone NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "ai_usage_created_at_idx" ON "ai_usage" ("created_at" DESC);
CREATE INDEX IF NOT EXISTS "ai_usage_feature_created_idx"
  ON "ai_usage" ("feature", "created_at");

-- Everything an automated writer changed, with the inverse needed to undo it.
-- conversation_id has no foreign key: the conversations table arrives in 0035.
CREATE TABLE IF NOT EXISTS "assistant_actions" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "source" text NOT NULL,
  "conversation_id" uuid,
  "tool" text NOT NULL,
  "summary" text NOT NULL,
  "entity_type" text NOT NULL,
  "entity_id" text,
  "before" jsonb,
  "after" jsonb,
  "undo" jsonb NOT NULL,
  "status" text NOT NULL DEFAULT 'applied'
    CHECK ("status" IN ('applied', 'undone', 'undo_failed')),
  "undo_error" text,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "undone_at" timestamp with time zone
);

CREATE INDEX IF NOT EXISTS "assistant_actions_created_at_idx"
  ON "assistant_actions" ("created_at" DESC);
CREATE INDEX IF NOT EXISTS "assistant_actions_entity_idx"
  ON "assistant_actions" ("entity_type", "entity_id");
