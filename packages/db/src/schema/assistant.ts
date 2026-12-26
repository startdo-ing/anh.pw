/**
 * Assistant (workstream A): conversations, messages, write proposals, memory.
 * Mirrors migration `0035_assistant.sql` by hand.
 *
 * Rules:
 * - Import only from `drizzle-orm` / `drizzle-orm/pg-core`. Never import from
 *   `../schema`: this file is re-exported from it, and that would be a cycle.
 * - Foreign keys live in the SQL migration only.
 * - Personal tables have no `user_id`: the app has a single owner.
 */
import {
  bigserial,
  boolean,
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core"

export const assistantConversations = pgTable(
  "assistant_conversations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    title: text("title").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("assistant_conversations_updated_at_idx").on(t.updatedAt.desc())],
)

export type AssistantMessageRole = "user" | "assistant" | "tool"

/** A tool call exactly as the model asked for it. `arguments` is the raw JSON text. */
export interface AssistantStoredToolCall {
  id: string
  name: string
  arguments: string
}

/** Something a tool result mentioned that an answer can cite and link to. */
export interface AssistantSourceRef {
  type: "note" | "event" | "person" | "goal" | "journal"
  id: string
  title: string
  /** YYYY-MM-DD of an event occurrence, or the period key of a journal entry. */
  date?: string
  /** Extra routing detail: the horizon ("day", "week"…) of a journal entry. */
  hint?: string
}

export interface AssistantMessageMeta {
  /** tool rows: what the result mentioned; assistant rows: what the answer cites. */
  sources?: AssistantSourceRef[]
  /** tool rows: the result contained text that came from outside (captures, fetched pages). */
  untrusted?: boolean
  /** tool rows: the tool failed or refused. */
  failed?: boolean
  /** tool rows: the action-log entry of a write that ran. */
  actionId?: string
  /** tool rows: the proposal waiting for (or resolved by) the owner. */
  proposalId?: string
  /** assistant rows: the owner pressed stop. */
  stopped?: boolean
  /** assistant rows: the turn ended with this error code. */
  error?: string
}

export const assistantMessages = pgTable(
  "assistant_messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    conversationId: uuid("conversation_id").notNull(),
    seq: bigserial("seq", { mode: "number" }).notNull(),
    role: text("role").$type<AssistantMessageRole>().notNull(),
    content: text("content").notNull().default(""),
    toolCalls: jsonb("tool_calls").$type<AssistantStoredToolCall[] | null>(),
    toolCallId: text("tool_call_id"),
    toolName: text("tool_name"),
    meta: jsonb("meta").$type<AssistantMessageMeta>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("assistant_messages_conversation_seq_idx").on(t.conversationId, t.seq)],
)

export type AssistantProposalStatus = "pending" | "confirmed" | "declined" | "failed"

/** One line of a confirm card: `from` is set when an existing value changes. */
export interface AssistantProposalField {
  key: string
  value: string
  from?: string
}

export interface AssistantProposalPreview {
  /** One plain sentence in English, also used for the action log. */
  summary: string
  /** The note, event, person or goal the change applies to. */
  target?: AssistantSourceRef
  fields: AssistantProposalField[]
  /**
   * Why the owner is asked: their "ask before changing" setting, text from
   * outside was read in this conversation, or the assistant is suggesting a memory.
   */
  reason?: "setting" | "untrusted" | "suggestion"
  /** Text from outside had been read when this was proposed, whatever the reason above is. */
  untrusted?: boolean
}

export const assistantProposals = pgTable(
  "assistant_proposals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    conversationId: uuid("conversation_id").notNull(),
    toolCallId: text("tool_call_id").notNull(),
    tool: text("tool").notNull(),
    args: jsonb("args").$type<Record<string, unknown>>().notNull().default({}),
    preview: jsonb("preview").$type<AssistantProposalPreview>().notNull(),
    status: text("status").$type<AssistantProposalStatus>().notNull().default("pending"),
    actionId: uuid("action_id"),
    error: text("error"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  },
  (t) => [index("assistant_proposals_conversation_idx").on(t.conversationId, t.createdAt)],
)

export const assistantMemories = pgTable(
  "assistant_memories",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    text: text("text").notNull(),
    sourceConversationId: uuid("source_conversation_id"),
    enabled: boolean("enabled").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("assistant_memories_created_at_idx").on(t.createdAt.desc())],
)
