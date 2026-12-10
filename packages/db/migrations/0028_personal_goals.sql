DO $$ BEGIN
  CREATE TYPE "public"."goal_pillar" AS ENUM('health', 'craft', 'relationships', 'finance', 'mind', 'play');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "public"."goal_kind" AS ENUM('outcome', 'rhythm');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "public"."goal_horizon" AS ENUM('month', 'quarter', 'year');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "public"."goal_status" AS ENUM('on_track', 'at_risk', 'paused', 'achieved', 'dropped');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "goals" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "title" text NOT NULL,
  "slug_key" text NOT NULL,
  "why" text NOT NULL DEFAULT '',
  "pillar" "goal_pillar" NOT NULL DEFAULT 'craft',
  "kind" "goal_kind" NOT NULL DEFAULT 'outcome',
  "horizon" "goal_horizon" NOT NULL DEFAULT 'quarter',
  "period_key" text NOT NULL,
  "start_date_str" text NOT NULL,
  "end_date_str" text NOT NULL,
  "parent_goal_id" uuid REFERENCES "goals"("id") ON DELETE SET NULL,
  "status" "goal_status" NOT NULL DEFAULT 'on_track',
  "current_value" integer NOT NULL DEFAULT 0,
  "target_value" integer NOT NULL DEFAULT 100,
  "unit" text NOT NULL DEFAULT '%',
  "rhythm_target" text,
  "milestones" jsonb NOT NULL DEFAULT '[]'::jsonb,
  "notes" text NOT NULL DEFAULT '',
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at" timestamp with time zone NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "goals_horizon_period_idx" ON "goals" ("horizon", "period_key");
CREATE INDEX IF NOT EXISTS "goals_date_range_idx" ON "goals" ("start_date_str", "end_date_str");
CREATE INDEX IF NOT EXISTS "goals_pillar_status_idx" ON "goals" ("pillar", "status");
CREATE INDEX IF NOT EXISTS "goals_slug_key_idx" ON "goals" ("slug_key");

CREATE TABLE IF NOT EXISTS "goal_checkins" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "goal_id" uuid NOT NULL REFERENCES "goals"("id") ON DELETE CASCADE,
  "period_key" text NOT NULL,
  "status" "goal_status" NOT NULL,
  "value_snapshot" integer NOT NULL,
  "note" text NOT NULL DEFAULT '',
  "created_at" timestamp with time zone NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "goal_checkins_goal_created_idx" ON "goal_checkins" ("goal_id", "created_at");
