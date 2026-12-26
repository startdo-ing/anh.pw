/**
 * The server entry of the assistant: what the API routes call. It adds what the
 * pure loop (`./agent.ts`) leaves out: the consent gate, the rate limit, the
 * stored history and memories, and one-turn-at-a-time per conversation.
 */
import { callAiMessages } from "../ai/client"
import {
  AiConsentError,
  AiRateLimitError,
  assertAiRateLimit,
  assertPrivateAiAllowed,
} from "../ai/guard"
import type { Locale } from "../i18n"
import { findUnavailableNotes } from "../notes/privateScope"
import { getNotesSettings } from "../notes/settings"
import {
  type AgentEvent,
  type ModelCaller,
  runTurn,
  type TurnOutcome,
  withoutUnavailableNotes,
} from "./agent"
import { assistantConfigOverride, isAssistantConfigured } from "./config"
import { listMemories } from "./memory"
import {
  appendMessages,
  buildThread,
  createProposal,
  getConversation,
  listMessages,
  listNoteMentions,
  renameConversation,
  titleFromQuestion,
} from "./store"
import { stripControlChars } from "./text"
import { ASSISTANT_TOOLS } from "./tools"
import type { ToolRegistry } from "./tools/shared"
import {
  ASSISTANT_LIMITS,
  type AssistantErrorCode,
  type ConversationDto,
  type ThreadTurnDto,
} from "./types"

const BUSY_KEY = Symbol.for("anh.pw.assistantBusyConversations")

function busySet(): Set<string> {
  const g = globalThis as Record<PropertyKey, unknown>
  let set = g[BUSY_KEY] as Set<string> | undefined
  if (!set) {
    set = new Set()
    g[BUSY_KEY] = set
  }
  return set
}

export type AssistantTurnResult =
  | { ok: true; stopped: boolean; turn: ThreadTurnDto | null; conversation: ConversationDto }
  | {
      ok: false
      code: AssistantErrorCode
      error: string
      retryAfterSeconds?: number
      /** Set when the question was stored before the turn failed. */
      turn?: ThreadTurnDto | null
      conversation?: ConversationDto
    }

export interface AssistantTurnOptions {
  conversationId: string
  text: string
  locale: Locale
  signal?: AbortSignal
  onEvent?: (event: AgentEvent) => void
  /** Tests only. */
  callModel?: ModelCaller
  tools?: ToolRegistry
  now?: Date
}

/** One line or paragraph block from the owner: no control characters, capped. */
export function cleanUserText(raw: unknown): string {
  if (typeof raw !== "string") return ""
  return stripControlChars(raw, true).trim().slice(0, ASSISTANT_LIMITS.maxUserMessageChars)
}

/**
 * Answers one message of the owner. Checks, in this order: the conversation
 * exists, the owner allowed private data to reach the AI provider, a provider
 * is configured, the rate limit. Nothing is stored and nothing is sent when a
 * check fails.
 */
export async function runAssistantTurn(
  options: AssistantTurnOptions,
): Promise<AssistantTurnResult> {
  const text = cleanUserText(options.text)
  if (!text) return { ok: false, code: "invalid", error: "Write a message first." }

  const conversation = await getConversation(options.conversationId)
  if (!conversation) {
    return { ok: false, code: "not_found", error: "That conversation does not exist." }
  }

  try {
    await assertPrivateAiAllowed()
  } catch (error) {
    if (error instanceof AiConsentError) {
      return { ok: false, code: "consent_required", error: error.message }
    }
    throw error
  }
  if (!options.callModel && !isAssistantConfigured()) {
    return { ok: false, code: "not_configured", error: "No AI provider is configured." }
  }

  const busy = busySet()
  if (busy.has(conversation.id)) {
    return {
      ok: false,
      code: "busy",
      error: "The assistant is still answering in this conversation.",
    }
  }
  try {
    assertAiRateLimit("assistant.chat")
  } catch (error) {
    if (error instanceof AiRateLimitError) {
      return {
        ok: false,
        code: "rate_limited",
        error: "Too many questions in a short time. Try again shortly.",
        retryAfterSeconds: Math.max(1, Math.ceil(error.retryAfterMs / 1000)),
      }
    }
    throw error
  }

  busy.add(conversation.id)
  let outcome: TurnOutcome
  try {
    const settings = await getNotesSettings()
    const [history, mentions, memories] = await Promise.all([
      listMessages(conversation.id),
      listNoteMentions(conversation.id),
      settings.ai.memoryEnabled ? listMemories({ enabledOnly: true }) : Promise.resolve([]),
    ])
    // Stored results are replayed to the model: a note locked or deleted since must not be.
    const unavailable = await findUnavailableNotes([...mentions.keys()])
    // `history` is capped: the turn that read the note may lie before its first row.
    const start = history[0]?.seq ?? 0
    const goneBefore = [...mentions].some(([id, seq]) => seq < start && unavailable.has(id))
    outcome = await runTurn({
      conversationId: conversation.id,
      userText: text,
      history: withoutUnavailableNotes(history, unavailable, goneBefore),
      memories: memories.slice(0, ASSISTANT_LIMITS.maxMemories),
      confirmWrites: settings.ai.confirmWrites,
      locale: options.locale,
      now: options.now,
      signal: options.signal,
      onEvent: options.onEvent,
      callModel: options.callModel ?? callAiMessages,
      tools: options.tools ?? ASSISTANT_TOOLS,
      store: { appendMessages, createProposal },
      configOverride: options.callModel ? undefined : assistantConfigOverride(),
    })
  } finally {
    busy.delete(conversation.id)
  }

  let current = conversation
  if (!conversation.title) {
    current = (await renameConversation(conversation.id, titleFromQuestion(text))) ?? conversation
  }
  const thread = await buildThread(conversation.id)
  const turn = thread[thread.length - 1] ?? null
  const latest = (await getConversation(conversation.id)) ?? current

  if (outcome.status === "error") {
    return {
      ok: false,
      code: outcome.code,
      error: outcome.error,
      retryAfterSeconds: outcome.retryAfterSeconds,
      turn,
      conversation: latest,
    }
  }
  return { ok: true, stopped: outcome.status === "stopped", turn, conversation: latest }
}
