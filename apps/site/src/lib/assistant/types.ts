/**
 * Shapes shared by the assistant's server code, its API and its UI.
 * Types only, so the browser can import this file.
 */
import type {
  AssistantProposalField,
  AssistantProposalPreview,
  AssistantProposalStatus,
  AssistantSourceRef,
} from "@anh-pw/db/schema"

export type { AssistantProposalField, AssistantProposalPreview, AssistantProposalStatus }

export type SourceRef = AssistantSourceRef
export type SourceType = SourceRef["type"]

export interface ConversationDto {
  id: string
  title: string
  createdAt: string
  updatedAt: string
}

export interface ProposalDto {
  id: string
  conversationId: string
  tool: string
  preview: AssistantProposalPreview
  status: AssistantProposalStatus
  actionId: string | null
  error: string | null
  createdAt: string
  resolvedAt: string | null
}

/** A change the assistant made, as the thread shows it (with Undo). */
export interface ThreadActionDto {
  id: string
  tool: string
  summary: string
  status: "applied" | "undone" | "undo_failed"
  undoError: string | null
}

/** One tool call of a turn, for the quiet activity line. */
export interface ThreadStepDto {
  tool: string
  failed: boolean
}

export interface ThreadAnswerDto {
  id: string
  content: string
  /** The sources the answer cites, in the order they first appear. */
  sources: SourceRef[]
  stopped: boolean
  /** Error code when the turn failed: see `AssistantErrorCode`. */
  error: string | null
  createdAt: string
}

/** Everything between one message of the owner and the next. */
export interface ThreadTurnDto {
  id: string
  question: string
  createdAt: string
  steps: ThreadStepDto[]
  proposals: ProposalDto[]
  actions: ThreadActionDto[]
  answer: ThreadAnswerDto | null
}

export type AssistantErrorCode =
  | "consent_required"
  | "not_configured"
  | "rate_limited"
  | "provider_error"
  | "timeout"
  | "stopped"
  | "busy"
  | "not_found"
  | "invalid"
  | "failed"

/** Counts behind the starter questions. Never sent to the AI provider. */
export interface StarterCounts {
  tasksDueThisWeek: number
  tasksOverdue: number
  eventsThisWeek: number
  renewalsNext30Days: number
  peopleToContact: number
  activeGoals: number
}

export interface AssistantStatusDto {
  /** An AI provider key (or the local test endpoint) is present. */
  configured: boolean
  allowPrivate: boolean
  confirmWrites: boolean
  memoryEnabled: boolean
  memoryCount: number
  starters: StarterCounts
}

export interface MemoryDto {
  id: string
  text: string
  enabled: boolean
  sourceConversationId: string | null
  createdAt: string
  updatedAt: string
}

/** NDJSON events of `POST /api/notes/assistant/conversations/[id]/messages`. */
export type AssistantStreamEvent =
  | { type: "stage"; stage: "starting" | "thinking" }
  | { type: "tool"; tool: string }
  | { type: "ping" }
  | {
      type: "result"
      ok: true
      turn: ThreadTurnDto | null
      conversation: ConversationDto
      stopped: boolean
    }
  | {
      type: "error"
      ok: false
      code: AssistantErrorCode
      error: string
      retryAfterSeconds?: number
      /** What was stored before the turn failed, so the thread can show it. */
      turn?: ThreadTurnDto | null
      conversation?: ConversationDto
    }

export const ASSISTANT_LIMITS = {
  /** Provider requests per turn. */
  maxRounds: 8,
  /** Tool calls honoured per provider response. */
  maxToolCallsPerRound: 6,
  /** Characters of one message of the owner. */
  maxUserMessageChars: 4000,
  /** Characters of one tool result given back to the model. */
  maxToolResultChars: 6000,
  /** Stored messages given to the model as history. */
  maxHistoryMessages: 40,
  /** Characters of history given to the model. */
  maxHistoryChars: 28_000,
  /** Output tokens per provider request. */
  maxOutputTokens: 900,
  maxMemories: 60,
  maxMemoryChars: 400,
  maxTitleChars: 120,
} as const
