-- Assistant (workstream A): conversations, their messages, write proposals
-- waiting for the owner's confirmation, and approved memories.
--
-- Idempotent: safe to run again. Single-owner app: no user_id columns.
-- `assistant_actions.conversation_id` (0034) deliberately has no foreign key:
-- the action log outlives a deleted conversation.

CREATE TABLE IF NOT EXISTS "assistant_conversations" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "title" text NOT NULL DEFAULT '',
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at" timestamp with time zone NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "assistant_conversations_updated_at_idx"
  ON "assistant_conversations" ("updated_at" DESC);

-- One row per chat message. `seq` gives a stable order inside a conversation
-- even when several rows are written in the same transaction.
CREATE TABLE IF NOT EXISTS "assistant_messages" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "conversation_id" uuid NOT NULL
    REFERENCES "assistant_conversations" ("id") ON DELETE CASCADE,
  "seq" bigserial NOT NULL,
  "role" text NOT NULL CHECK ("role" IN ('user', 'assistant', 'tool')),
  "content" text NOT NULL DEFAULT '',
  -- assistant rows: the tool calls the model asked for, [{ id, name, arguments }]
  "tool_calls" jsonb,
  -- tool rows: which call this result answers
  "tool_call_id" text,
  "tool_name" text,
  -- sources, action ids, flags ("untrusted", "stopped", "error")
  "meta" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "created_at" timestamp with time zone NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "assistant_messages_conversation_seq_idx"
  ON "assistant_messages" ("conversation_id", "seq");

-- A write the assistant asked for that has not run yet. It runs only when the
-- owner confirms it; `args` are the validated arguments that will be used.
CREATE TABLE IF NOT EXISTS "assistant_proposals" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "conversation_id" uuid NOT NULL
    REFERENCES "assistant_conversations" ("id") ON DELETE CASCADE,
  "tool_call_id" text NOT NULL,
  "tool" text NOT NULL,
  "args" jsonb NOT NULL DEFAULT '{}'::jsonb,
  -- what will change, for the confirm card: { summary, fields: [{ key, value, from? }] }
  "preview" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "status" text NOT NULL DEFAULT 'pending'
    CHECK ("status" IN ('pending', 'confirmed', 'declined', 'failed')),
  "action_id" uuid,
  "error" text,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "resolved_at" timestamp with time zone
);

CREATE INDEX IF NOT EXISTS "assistant_proposals_conversation_idx"
  ON "assistant_proposals" ("conversation_id", "created_at");

-- Facts and preferences the owner approved. Nothing is written here silently.
CREATE TABLE IF NOT EXISTS "assistant_memories" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "text" text NOT NULL,
  "source_conversation_id" uuid
    REFERENCES "assistant_conversations" ("id") ON DELETE SET NULL,
  "enabled" boolean NOT NULL DEFAULT true,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at" timestamp with time zone NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "assistant_memories_created_at_idx"
  ON "assistant_memories" ("created_at" DESC);
