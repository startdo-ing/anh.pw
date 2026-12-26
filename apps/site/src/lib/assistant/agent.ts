/**
 * The assistant's agent loop: one turn of a conversation.
 *
 *   owner's message → model → tool calls → results → model → … → answer
 *
 * This file holds the rules that must not bend, in one place:
 *
 * - **Caps.** At most `maxRounds` provider requests per turn (the last one may
 *   not call tools), `maxToolCallsPerRound` tool calls per response, bounded
 *   history, bounded tool results, bounded output.
 * - **The confirm gate.** A write tool is executed here only when the owner
 *   switched "ask before changing" off AND nothing read in this conversation
 *   came from outside AND the tool itself does not insist on a confirmation.
 *   In every other case the write becomes a pending proposal and nothing
 *   changes until the owner confirms it (`./proposals.ts`).
 * - **Tool results are data.** They are passed to the model as tool messages
 *   and never interpreted here; a result flagged `untrusted` taints the rest
 *   of the conversation for the confirm gate.
 *
 * Everything it touches is injected (`callModel`, `tools`, `store`), so the
 * loop is tested with a scripted provider and no database. The server entry
 * that adds consent, rate limiting and persistence is `./service.ts`.
 */
import type { AssistantProposalPreview, AssistantStoredToolCall } from "@anh-pw/db/schema"
import {
  type AiMessage,
  type AiMessagesResult,
  AiProviderError,
  type AiToolCall,
  type CallAiMessagesOptions,
} from "../ai/client"
import type { AiConfig } from "../ai/config"
import { AiRateLimitError } from "../ai/guard"
import type { Locale } from "../i18n"
import { DEFAULT_NOTES_TIMEZONE } from "../notes/metadata"
import { zonedNow } from "../notes/zonedTime"
import { buildSystemPrompt, type PromptMemory } from "./prompt"
import type { NewMessage, StoredMessage } from "./store"
import {
  type AssistantTool,
  type ReadTool,
  type ToolContext,
  ToolInputError,
  type ToolRegistry,
  toAiTool,
  type WriteTool,
} from "./tools/shared"
import { ASSISTANT_LIMITS, type AssistantErrorCode, type SourceRef } from "./types"

export type ModelCaller = (options: CallAiMessagesOptions) => Promise<AiMessagesResult>

export interface AgentStore {
  appendMessages(conversationId: string, rows: readonly NewMessage[]): Promise<unknown>
  createProposal(input: {
    conversationId: string
    toolCallId: string
    tool: string
    args: Record<string, unknown>
    preview: AssistantProposalPreview
  }): Promise<{ id: string }>
}

export type AgentEvent =
  | { type: "stage"; stage: "thinking" }
  /** A tool is about to run. */
  | { type: "tool"; tool: string }

export interface RunTurnInput {
  conversationId: string
  /** The owner's message, already trimmed and capped. */
  userText: string
  /** Everything stored for this conversation before this turn, oldest first. */
  history: readonly StoredMessage[]
  memories: readonly PromptMemory[]
  /** `settings.ai.confirmWrites`. */
  confirmWrites: boolean
  locale: Locale
  now?: Date
  signal?: AbortSignal
  onEvent?: (event: AgentEvent) => void
  callModel: ModelCaller
  tools: ToolRegistry
  store: AgentStore
  configOverride?: Partial<AiConfig>
  limits?: Partial<typeof ASSISTANT_LIMITS>
}

export type TurnOutcome =
  | { status: "done"; rounds: number }
  | { status: "stopped"; rounds: number }
  | {
      status: "error"
      rounds: number
      code: AssistantErrorCode
      error: string
      retryAfterSeconds?: number
    }

/** Characters of tool output one turn may put in front of the model. */
const TURN_TOOL_OUTPUT_BUDGET = 40_000
const MAX_PROPOSALS_PER_TURN = 6
const MAX_SOURCES_PER_RESULT = 60
const MAX_ANSWER_CHARS = 12_000

// ─── History ─────────────────────────────────────────────────────────────────

function messageChars(message: AiMessage): number {
  const content = typeof message.content === "string" ? message.content.length : 0
  const calls =
    message.role === "assistant" && message.toolCalls
      ? message.toolCalls.reduce((sum, call) => sum + call.arguments.length + call.name.length, 0)
      : 0
  return content + calls + 12
}

/**
 * One stored turn as provider messages. A tool round is kept only when every
 * call in it has its result, so the provider never sees a dangling tool call.
 * Markers without text (a stopped or failed turn) are dropped.
 */
function turnToMessages(rows: readonly StoredMessage[]): AiMessage[] {
  const out: AiMessage[] = []
  for (let index = 0; index < rows.length; index += 1) {
    const row = rows[index]
    if (row.role === "user") {
      out.push({ role: "user", content: row.content })
    } else if (row.role === "assistant") {
      const calls = row.toolCalls ?? []
      if (calls.length === 0) {
        if (row.content.trim()) out.push({ role: "assistant", content: row.content })
        continue
      }
      const results: AiMessage[] = []
      let cursor = index + 1
      while (cursor < rows.length && rows[cursor].role === "tool") {
        const tool = rows[cursor]
        if (tool.toolCallId) {
          results.push({ role: "tool", toolCallId: tool.toolCallId, content: tool.content })
        }
        cursor += 1
      }
      const answered = new Set(
        results.map((result) => (result.role === "tool" ? result.toolCallId : "")),
      )
      if (calls.every((call) => answered.has(call.id)) && results.length === calls.length) {
        out.push({ role: "assistant", content: row.content || null, toolCalls: calls }, ...results)
      }
      index = cursor - 1
    }
  }
  return out
}

/**
 * The part of the stored conversation the model is shown: whole turns, newest
 * first, while they fit. A turn that does not fit is reduced to its question
 * and its answer.
 */
export function buildHistoryMessages(
  history: readonly StoredMessage[],
  limits: { maxHistoryMessages: number; maxHistoryChars: number },
): AiMessage[] {
  const turns: StoredMessage[][] = []
  for (const row of history) {
    if (row.role === "user") turns.push([row])
    else if (turns.length > 0) turns[turns.length - 1].push(row)
  }

  const kept: AiMessage[][] = []
  let chars = 0
  let count = 0
  for (let index = turns.length - 1; index >= 0; index -= 1) {
    const full = turnToMessages(turns[index])
    const fullChars = full.reduce((sum, message) => sum + messageChars(message), 0)
    if (
      chars + fullChars <= limits.maxHistoryChars &&
      count + full.length <= limits.maxHistoryMessages
    ) {
      kept.unshift(full)
      chars += fullChars
      count += full.length
      continue
    }
    const compact = full.filter(
      (message, position) =>
        message.role === "user" ||
        (message.role === "assistant" && !message.toolCalls && position === full.length - 1),
    )
    const compactChars = compact.reduce((sum, message) => sum + messageChars(message), 0)
    if (
      compact.length > 0 &&
      chars + compactChars <= limits.maxHistoryChars &&
      count + compact.length <= limits.maxHistoryMessages
    ) {
      kept.unshift(compact)
      chars += compactChars
      count += compact.length
      continue
    }
    break
  }
  return kept.flat()
}

const GONE_ANSWER =
  "(This part of the conversation used a note that has since been deleted or moved to a locked Space. It is not available any more; look things up again if they are needed.)"

/** Every note the stored tool results and answers of a conversation mention. */
export function mentionedNoteIds(history: readonly StoredMessage[]): string[] {
  const ids = new Set<string>()
  for (const row of history) {
    for (const source of row.meta.sources ?? []) if (source.type === "note") ids.add(source.id)
  }
  return [...ids]
}

/**
 * The history without what came from notes the assistant may no longer read. A
 * turn that touched one keeps only the owner's question: its tool results, the
 * arguments the model wrote and its answer may all repeat the note.
 */
export function withoutUnavailableNotes(
  history: readonly StoredMessage[],
  unavailable: ReadonlySet<string>,
): StoredMessage[] {
  if (unavailable.size === 0) return [...history]
  const turns: StoredMessage[][] = []
  for (const row of history) {
    if (row.role === "user" || turns.length === 0) turns.push([row])
    else turns[turns.length - 1].push(row)
  }
  return turns.flatMap((rows) => {
    const touched = rows.some((row) =>
      row.meta.sources?.some((source) => source.type === "note" && unavailable.has(source.id)),
    )
    if (!touched) return rows
    const last = rows[rows.length - 1]
    const untrusted = rows.some((row) => row.meta.untrusted === true)
    return [
      ...rows.filter((row) => row.role === "user"),
      {
        ...last,
        role: "assistant" as const,
        content: GONE_ANSWER,
        toolCalls: null,
        toolCallId: null,
        toolName: null,
        meta: untrusted ? { untrusted: true } : {},
      },
    ]
  })
}

// ─── Citations ───────────────────────────────────────────────────────────────

const CITATION_RE = /\[(note|event|person|goal|journal):\s*([0-9a-f][0-9a-f-]{5,35})\]/gi

/**
 * Keeps the citations that point at something a tool really returned (written
 * with the full id) and removes the rest, so an invented id never becomes a link.
 */
export function resolveCitations(
  text: string,
  known: readonly SourceRef[],
): { text: string; sources: SourceRef[] } {
  const cited: SourceRef[] = []
  const resolved = text.replace(CITATION_RE, (_match, rawType: string, rawId: string) => {
    const type = rawType.toLowerCase()
    const id = rawId.toLowerCase()
    const source =
      known.find((entry) => entry.type === type && entry.id.toLowerCase() === id) ??
      (id.length >= 8
        ? known.find((entry) => entry.type === type && entry.id.toLowerCase().startsWith(id))
        : undefined)
    if (!source) return ""
    if (!cited.some((entry) => entry.type === source.type && entry.id === source.id)) {
      cited.push(source)
    }
    return `[${source.type}:${source.id}]`
  })
  return {
    text: resolved
      .replace(/[ \t]+([.,;:!?])/g, "$1")
      .replace(/[ \t]{2,}/g, " ")
      .trim(),
    sources: cited.slice(0, 30),
  }
}

// ─── The loop ────────────────────────────────────────────────────────────────

function parseArgs(raw: string): Record<string, unknown> | null {
  if (!raw.trim()) return {}
  try {
    const value = JSON.parse(raw) as unknown
    return value !== null && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null
  } catch {
    return null
  }
}

function toolFailure(call: AiToolCall, error: string): NewMessage {
  return {
    role: "tool",
    toolCallId: call.id,
    toolName: call.name,
    content: JSON.stringify({ ok: false, error }),
    meta: { failed: true },
  }
}

function errorOutcome(error: unknown, rounds: number): TurnOutcome {
  if (error instanceof AiRateLimitError) {
    return {
      status: "error",
      rounds,
      code: "rate_limited",
      error: "Too many requests to the AI provider. Try again shortly.",
      retryAfterSeconds: Math.max(1, Math.ceil(error.retryAfterMs / 1000)),
    }
  }
  if (error instanceof AiProviderError) {
    if (error.kind === "aborted") return { status: "stopped", rounds }
    if (error.kind === "not_configured") {
      return {
        status: "error",
        rounds,
        code: "not_configured",
        error: "No AI provider is configured.",
      }
    }
    if (error.kind === "timeout") {
      return { status: "error", rounds, code: "timeout", error: "The AI provider timed out." }
    }
    // The provider's own words stay in the server log.
    console.error("[Assistant] provider error:", error.message)
    return {
      status: "error",
      rounds,
      code: "provider_error",
      error: "The AI provider could not answer.",
    }
  }
  console.error("[Assistant] turn failed:", error)
  return { status: "error", rounds, code: "failed", error: "The assistant could not finish." }
}

/**
 * Runs one turn. The owner's message is stored first; every tool round is
 * stored as a whole after it ran; the answer (or a marker for a stopped or
 * failed turn) is stored last. Never throws.
 */
export async function runTurn(input: RunTurnInput): Promise<TurnOutcome> {
  const limits = { ...ASSISTANT_LIMITS, ...(input.limits ?? {}) }
  const now = input.now ?? new Date()
  const zoned = zonedNow(now, DEFAULT_NOTES_TIMEZONE)
  const { conversationId, store, tools } = input
  const emit = (event: AgentEvent) => {
    try {
      input.onEvent?.(event)
    } catch {
      // A listener that went away must not break the turn.
    }
  }
  const toolContext: ToolContext = {
    now,
    todayKey: zoned.dateKey,
    conversationId,
    userText: input.userText,
  }

  let rounds = 0
  const finish = async (
    outcome: TurnOutcome,
    row: Pick<NewMessage, "content" | "meta">,
  ): Promise<TurnOutcome> => {
    try {
      await store.appendMessages(conversationId, [{ role: "assistant", ...row }])
    } catch (error) {
      console.error("[Assistant] could not store the end of a turn:", error)
    }
    return outcome
  }

  try {
    await store.appendMessages(conversationId, [{ role: "user", content: input.userText }])
  } catch (error) {
    return errorOutcome(error, 0)
  }

  const messages: AiMessage[] = [
    {
      role: "system",
      content: buildSystemPrompt({
        todayKey: zoned.dateKey,
        isoWeekday: zoned.isoWeekday,
        minutes: zoned.minutes,
        timeZone: DEFAULT_NOTES_TIMEZONE,
        locale: input.locale,
        confirmWrites: input.confirmWrites,
        memories: input.memories,
      }),
    },
    ...buildHistoryMessages(input.history, limits),
    { role: "user", content: input.userText },
  ]
  const aiTools = [...tools.values()].map(toAiTool)

  // Text from outside that this conversation has read: once true, every write asks first.
  // Read from every row: `withoutUnavailableNotes` keeps the mark on what it leaves of a turn.
  let tainted = input.history.some((row) => row.meta.untrusted === true)
  const knownSources: SourceRef[] = []
  for (const row of input.history) {
    if (row.role === "tool" && row.meta.sources) knownSources.push(...row.meta.sources)
  }
  let toolOutputChars = 0
  let proposalCount = 0
  const proposedKeys = new Set<string>()

  const runRead = async (tool: ReadTool, call: AiToolCall): Promise<NewMessage> => {
    const args = parseArgs(call.arguments)
    if (!args) return toolFailure(call, "The arguments were not a JSON object.")
    if (toolOutputChars >= TURN_TOOL_OUTPUT_BUDGET) {
      return toolFailure(
        call,
        "Enough has been looked up for one answer. Answer with what you have, or ask the owner to narrow the question.",
      )
    }
    try {
      const result = await tool.run(args, toolContext)
      let content = JSON.stringify(result.data ?? null)
      if (content.length > limits.maxToolResultChars) {
        content = `${content.slice(0, limits.maxToolResultChars)}…(cut: ask for less at a time)`
      }
      toolOutputChars += content.length
      const sources = (result.sources ?? []).slice(0, MAX_SOURCES_PER_RESULT)
      knownSources.push(...sources)
      if (result.untrusted) tainted = true
      return {
        role: "tool",
        toolCallId: call.id,
        toolName: call.name,
        content,
        meta: {
          ...(sources.length > 0 ? { sources } : {}),
          ...(result.untrusted ? { untrusted: true } : {}),
        },
      }
    } catch (error) {
      if (error instanceof ToolInputError) return toolFailure(call, error.message)
      console.error(`[Assistant] tool ${call.name} failed:`, error)
      return toolFailure(call, "That lookup failed. Try once more or answer without it.")
    }
  }

  const runWrite = async (tool: WriteTool, call: AiToolCall): Promise<NewMessage> => {
    const args = parseArgs(call.arguments)
    if (!args) return toolFailure(call, "The arguments were not a JSON object.")
    let prepared: Awaited<ReturnType<WriteTool["prepare"]>>
    try {
      prepared = await tool.prepare(args, toolContext)
    } catch (error) {
      if (error instanceof ToolInputError) return toolFailure(call, error.message)
      console.error(`[Assistant] tool ${call.name} could not be prepared:`, error)
      return toolFailure(call, "That change could not be prepared.")
    }
    if (!prepared.ok) return toolFailure(call, prepared.error)
    const plan = prepared.plan

    // ── The confirm gate ──
    const reason: AssistantProposalPreview["reason"] | null = input.confirmWrites
      ? "setting"
      : tainted
        ? "untrusted"
        : plan.alwaysConfirm
          ? "suggestion"
          : null

    if (reason) {
      const key = `${tool.name}:${JSON.stringify(plan.args)}`
      if (proposedKeys.has(key)) {
        return {
          role: "tool",
          toolCallId: call.id,
          toolName: call.name,
          content: JSON.stringify({
            status: "awaiting_confirmation",
            message: "This exact change is already waiting for the owner's confirmation.",
          }),
        }
      }
      if (proposalCount >= MAX_PROPOSALS_PER_TURN) {
        return toolFailure(
          call,
          "Too many changes for one message. Let the owner confirm these first.",
        )
      }
      const proposal = await store.createProposal({
        conversationId,
        toolCallId: call.id,
        tool: tool.name,
        args: plan.args,
        preview: { ...plan.preview, reason, untrusted: tainted },
      })
      proposedKeys.add(key)
      proposalCount += 1
      return {
        role: "tool",
        toolCallId: call.id,
        toolName: call.name,
        content: JSON.stringify({
          status: "awaiting_confirmation",
          message:
            "Nothing has changed yet. The owner sees a confirm card and decides. Do not say it is done.",
        }),
        meta: { proposalId: proposal.id },
      }
    }

    const result = await tool.execute(plan.args, {
      conversationId,
      summary: plan.preview.summary,
    })
    if (!result.ok) return toolFailure(call, result.error)
    if (result.source) knownSources.push(result.source)
    return {
      role: "tool",
      toolCallId: call.id,
      toolName: call.name,
      content: JSON.stringify({ ok: true, done: true, ...result.data }),
      meta: {
        actionId: result.actionId,
        ...(result.source ? { sources: [result.source] } : {}),
      },
    }
  }

  try {
    for (let round = 0; round < limits.maxRounds; round += 1) {
      if (input.signal?.aborted) {
        return await finish({ status: "stopped", rounds }, { content: "", meta: { stopped: true } })
      }
      emit({ type: "stage", stage: "thinking" })
      const lastRound = round === limits.maxRounds - 1
      rounds += 1
      const response = await input.callModel({
        feature: "assistant.chat",
        messages,
        tools: aiTools,
        toolChoice: lastRound ? "none" : "auto",
        temperature: 0.2,
        maxTokens: limits.maxOutputTokens,
        signal: input.signal,
        timeoutMs: 60_000,
        configOverride: input.configOverride,
      })

      const calls = lastRound ? [] : response.toolCalls.slice(0, limits.maxToolCallsPerRound)
      if (calls.length === 0) {
        const { text, sources } = resolveCitations(
          response.content.slice(0, MAX_ANSWER_CHARS),
          knownSources,
        )
        if (!text && proposalCount === 0) {
          return await finish(
            {
              status: "error",
              rounds,
              code: "provider_error",
              error: "The AI provider returned an empty answer.",
            },
            { content: "", meta: { error: "provider_error" } },
          )
        }
        return await finish(
          { status: "done", rounds },
          { content: text, meta: sources.length > 0 ? { sources } : {} },
        )
      }

      // Unique ids, so every stored result answers exactly one call.
      const seenIds = new Set<string>()
      const stored: AssistantStoredToolCall[] = calls.map((call, index) => {
        let id = call.id || `call_${round}_${index}`
        while (seenIds.has(id)) id = `${id}_${index}`
        seenIds.add(id)
        return { id, name: call.name, arguments: call.arguments }
      })

      // Reads first, then writes: a write is always judged against everything
      // this round read, whatever order the model listed the calls in.
      const results = new Map<string, NewMessage>()
      const order: Array<{ call: AiToolCall; tool: AssistantTool | undefined }> = stored.map(
        (call) => ({ call, tool: tools.get(call.name) }),
      )
      for (const kind of ["read", "write"] as const) {
        for (const { call, tool } of order) {
          if (results.has(call.id)) continue
          if (!tool) {
            results.set(call.id, toolFailure(call, `There is no tool called "${call.name}".`))
            continue
          }
          if (tool.kind !== kind) continue
          if (input.signal?.aborted) {
            results.set(call.id, toolFailure(call, "The owner stopped this turn."))
            continue
          }
          emit({ type: "tool", tool: tool.name })
          results.set(
            call.id,
            tool.kind === "read" ? await runRead(tool, call) : await runWrite(tool, call),
          )
        }
      }

      const rows: NewMessage[] = [
        { role: "assistant", content: response.content, toolCalls: stored },
        ...stored.map((call) => results.get(call.id) ?? toolFailure(call, "The tool did not run.")),
      ]
      await store.appendMessages(conversationId, rows)
      messages.push(
        { role: "assistant", content: response.content || null, toolCalls: stored },
        ...rows.slice(1).map(
          (row): AiMessage => ({
            role: "tool",
            toolCallId: row.toolCallId ?? "",
            content: row.content,
          }),
        ),
      )
    }
    // Unreachable: the last round cannot call tools. Kept so the function always returns.
    return await finish({ status: "done", rounds }, { content: "", meta: {} })
  } catch (error) {
    const outcome = errorOutcome(error, rounds)
    return await finish(
      outcome,
      outcome.status === "stopped"
        ? { content: "", meta: { stopped: true } }
        : { content: "", meta: { error: outcome.status === "error" ? outcome.code : "failed" } },
    )
  }
}
