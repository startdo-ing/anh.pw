/**
 * Persistence for the assistant: conversations, their messages and the write
 * proposals that wait for the owner's confirmation. Server only.
 */
import { db } from "@anh-pw/db"
import {
  type AssistantMessageMeta,
  type AssistantMessageRole,
  type AssistantProposalPreview,
  type AssistantProposalStatus,
  type AssistantStoredToolCall,
  assistantActions,
  assistantConversations,
  assistantMessages,
  assistantProposals,
} from "@anh-pw/db/schema"
import { and, asc, count, desc, eq, inArray, sql } from "drizzle-orm"
import { singleLine } from "./text"
import {
  ASSISTANT_LIMITS,
  type ConversationDto,
  type ProposalDto,
  type SourceRef,
  type ThreadActionDto,
  type ThreadTurnDto,
} from "./types"

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_RE.test(value)
}

// ─── Conversations ───────────────────────────────────────────────────────────

function serializeConversation(row: typeof assistantConversations.$inferSelect): ConversationDto {
  return {
    id: row.id,
    title: row.title,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

/** One line, no control characters, capped. */
export function cleanTitle(raw: unknown): string {
  return typeof raw === "string" ? singleLine(raw, ASSISTANT_LIMITS.maxTitleChars) : ""
}

/** A title made from the first question: its first sentence, shortened. */
export function titleFromQuestion(question: string): string {
  const line = cleanTitle(question)
  if (line.length <= 60) return line
  const cut = line.slice(0, 60)
  const lastSpace = cut.lastIndexOf(" ")
  return `${(lastSpace > 30 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`
}

export async function createConversation(title = ""): Promise<ConversationDto> {
  const [row] = await db
    .insert(assistantConversations)
    .values({ title: cleanTitle(title) })
    .returning()
  return serializeConversation(row)
}

export async function getConversation(id: string): Promise<ConversationDto | null> {
  if (!isUuid(id)) return null
  const rows = await db
    .select()
    .from(assistantConversations)
    .where(eq(assistantConversations.id, id))
    .limit(1)
  return rows[0] ? serializeConversation(rows[0]) : null
}

/** Most recently used first. */
export async function listConversations(options: {
  limit: number
  offset: number
}): Promise<{ items: ConversationDto[]; total: number }> {
  const limit = Math.min(100, Math.max(1, Math.round(options.limit)))
  const offset = Math.max(0, Math.round(options.offset))
  const [rows, totals] = await Promise.all([
    db
      .select()
      .from(assistantConversations)
      .orderBy(desc(assistantConversations.updatedAt), desc(assistantConversations.id))
      .limit(limit)
      .offset(offset),
    db.select({ value: count() }).from(assistantConversations),
  ])
  return { items: rows.map(serializeConversation), total: Number(totals[0]?.value ?? 0) }
}

export async function renameConversation(
  id: string,
  title: string,
): Promise<ConversationDto | null> {
  if (!isUuid(id)) return null
  const [row] = await db
    .update(assistantConversations)
    .set({ title: cleanTitle(title) })
    .where(eq(assistantConversations.id, id))
    .returning()
  return row ? serializeConversation(row) : null
}

/** Deletes a conversation with its messages and proposals. The action log is kept. */
export async function deleteConversation(id: string): Promise<boolean> {
  if (!isUuid(id)) return false
  const rows = await db
    .delete(assistantConversations)
    .where(eq(assistantConversations.id, id))
    .returning({ id: assistantConversations.id })
  return rows.length > 0
}

export async function deleteAllConversations(): Promise<number> {
  const rows = await db.delete(assistantConversations).returning({ id: assistantConversations.id })
  return rows.length
}

// ─── Messages ────────────────────────────────────────────────────────────────

export interface StoredMessage {
  id: string
  conversationId: string
  seq: number
  role: AssistantMessageRole
  content: string
  toolCalls: AssistantStoredToolCall[] | null
  toolCallId: string | null
  toolName: string | null
  meta: AssistantMessageMeta
  createdAt: string
}

export interface NewMessage {
  role: AssistantMessageRole
  content: string
  toolCalls?: AssistantStoredToolCall[] | null
  toolCallId?: string | null
  toolName?: string | null
  meta?: AssistantMessageMeta
}

function serializeMessage(row: typeof assistantMessages.$inferSelect): StoredMessage {
  return {
    id: row.id,
    conversationId: row.conversationId,
    seq: Number(row.seq),
    role: row.role,
    content: row.content,
    toolCalls: Array.isArray(row.toolCalls) ? row.toolCalls : null,
    toolCallId: row.toolCallId ?? null,
    toolName: row.toolName ?? null,
    meta: row.meta ?? {},
    createdAt: row.createdAt.toISOString(),
  }
}

/**
 * Appends rows in order, in one transaction: an assistant message that asked for
 * tools is never stored without the results that answer it.
 */
export async function appendMessages(
  conversationId: string,
  rows: readonly NewMessage[],
): Promise<StoredMessage[]> {
  if (rows.length === 0) return []
  return db.transaction(async (tx) => {
    const inserted: StoredMessage[] = []
    for (const row of rows) {
      const [saved] = await tx
        .insert(assistantMessages)
        .values({
          conversationId,
          role: row.role,
          content: row.content,
          toolCalls: row.toolCalls ?? null,
          toolCallId: row.toolCallId ?? null,
          toolName: row.toolName ?? null,
          meta: row.meta ?? {},
        })
        .returning()
      inserted.push(serializeMessage(saved))
    }
    await tx
      .update(assistantConversations)
      .set({ updatedAt: new Date() })
      .where(eq(assistantConversations.id, conversationId))
    return inserted
  })
}

/** Oldest first. Capped: a conversation that long is past what the model is shown anyway. */
export async function listMessages(conversationId: string, limit = 2000): Promise<StoredMessage[]> {
  if (!isUuid(conversationId)) return []
  const rows = await db
    .select()
    .from(assistantMessages)
    .where(eq(assistantMessages.conversationId, conversationId))
    .orderBy(desc(assistantMessages.seq))
    .limit(limit)
  return rows.reverse().map(serializeMessage)
}

/**
 * Every note the stored rows of a conversation mention, with the first row that
 * does. Reads the whole conversation, also what `listMessages` leaves out.
 */
export async function listNoteMentions(conversationId: string): Promise<Map<string, number>> {
  if (!isUuid(conversationId)) return new Map()
  const rows = await db.execute<{ id: string; seq: string }>(sql`
    select entry.source->>'id' as id, min(${assistantMessages.seq}) as seq
    from ${assistantMessages}, jsonb_array_elements(
      case when jsonb_typeof(${assistantMessages.meta}->'sources') = 'array'
        then ${assistantMessages.meta}->'sources' else '[]'::jsonb end
    ) as entry(source)
    where ${assistantMessages.conversationId} = ${conversationId}
      and entry.source->>'type' = 'note'
    group by 1`)
  return new Map(rows.map((row) => [row.id, Number(row.seq)]))
}

/** Replaces the stored result of one tool call (a proposal was confirmed or declined). */
export async function updateToolResult(
  conversationId: string,
  toolCallId: string,
  content: string,
  metaPatch: AssistantMessageMeta = {},
): Promise<void> {
  const rows = await db
    .select({ id: assistantMessages.id, meta: assistantMessages.meta })
    .from(assistantMessages)
    .where(
      and(
        eq(assistantMessages.conversationId, conversationId),
        eq(assistantMessages.role, "tool"),
        eq(assistantMessages.toolCallId, toolCallId),
      ),
    )
    .orderBy(asc(assistantMessages.seq))
  for (const row of rows) {
    await db
      .update(assistantMessages)
      .set({ content, meta: { ...(row.meta ?? {}), ...metaPatch } })
      .where(eq(assistantMessages.id, row.id))
  }
}

// ─── Proposals ───────────────────────────────────────────────────────────────

export interface ProposalRecord extends ProposalDto {
  toolCallId: string
  args: Record<string, unknown>
}

function serializeProposal(row: typeof assistantProposals.$inferSelect): ProposalRecord {
  return {
    id: row.id,
    conversationId: row.conversationId,
    toolCallId: row.toolCallId,
    tool: row.tool,
    args: row.args ?? {},
    preview: row.preview,
    status: row.status,
    actionId: row.actionId ?? null,
    error: row.error ?? null,
    createdAt: row.createdAt.toISOString(),
    resolvedAt: row.resolvedAt ? row.resolvedAt.toISOString() : null,
  }
}

export function toProposalDto(record: ProposalRecord): ProposalDto {
  const { toolCallId: _toolCallId, args: _args, ...dto } = record
  return dto
}

export async function createProposal(input: {
  conversationId: string
  toolCallId: string
  tool: string
  args: Record<string, unknown>
  preview: AssistantProposalPreview
}): Promise<ProposalRecord> {
  const [row] = await db
    .insert(assistantProposals)
    .values({
      conversationId: input.conversationId,
      toolCallId: input.toolCallId.slice(0, 200),
      tool: input.tool.slice(0, 80),
      args: input.args,
      preview: input.preview,
    })
    .returning()
  return serializeProposal(row)
}

export async function getProposal(id: string): Promise<ProposalRecord | null> {
  if (!isUuid(id)) return null
  const rows = await db
    .select()
    .from(assistantProposals)
    .where(eq(assistantProposals.id, id))
    .limit(1)
  return rows[0] ? serializeProposal(rows[0]) : null
}

export async function listProposals(conversationId: string): Promise<ProposalRecord[]> {
  if (!isUuid(conversationId)) return []
  const rows = await db
    .select()
    .from(assistantProposals)
    .where(eq(assistantProposals.conversationId, conversationId))
    .orderBy(asc(assistantProposals.createdAt), asc(assistantProposals.id))
  return rows.map(serializeProposal)
}

export type ProposalResolution = {
  status: Exclude<AssistantProposalStatus, "pending">
  actionId?: string | null
  error?: string
} | null

/**
 * Resolves a pending proposal exactly once. The row is locked while `decide`
 * runs, so two confirmations of the same card cannot both execute the write.
 * Returns the proposal as it is afterwards and whether this call resolved it.
 */
export async function resolveProposal(
  id: string,
  decide: (proposal: ProposalRecord) => Promise<ProposalResolution>,
): Promise<{ proposal: ProposalRecord; resolvedNow: boolean } | null> {
  if (!isUuid(id)) return null
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select()
      .from(assistantProposals)
      .where(eq(assistantProposals.id, id))
      .for("update")
    if (!row) return null
    const current = serializeProposal(row)
    if (current.status !== "pending") return { proposal: current, resolvedNow: false }
    const resolution = await decide(current)
    if (!resolution) return { proposal: current, resolvedNow: false }
    const [updated] = await tx
      .update(assistantProposals)
      .set({
        status: resolution.status,
        actionId: resolution.actionId ?? null,
        error: resolution.error ? resolution.error.slice(0, 500) : null,
        resolvedAt: new Date(),
      })
      .where(eq(assistantProposals.id, id))
      .returning()
    return { proposal: serializeProposal(updated), resolvedNow: true }
  })
}

// ─── Thread (what the UI shows) ──────────────────────────────────────────────

async function loadActions(ids: readonly string[]): Promise<Map<string, ThreadActionDto>> {
  const valid = [...new Set(ids.filter(isUuid))]
  if (valid.length === 0) return new Map()
  const rows = await db
    .select({
      id: assistantActions.id,
      tool: assistantActions.tool,
      summary: assistantActions.summary,
      status: assistantActions.status,
      undoError: assistantActions.undoError,
    })
    .from(assistantActions)
    .where(inArray(assistantActions.id, valid))
  return new Map(rows.map((row) => [row.id, { ...row, undoError: row.undoError ?? null }]))
}

/**
 * Groups stored rows into turns: the owner's message, the tools that ran, the
 * proposals and changes they produced, and the answer.
 */
export function groupTurns(
  messages: readonly StoredMessage[],
  proposals: readonly ProposalRecord[],
  actions: ReadonlyMap<string, ThreadActionDto>,
): ThreadTurnDto[] {
  const proposalById = new Map(proposals.map((proposal) => [proposal.id, proposal]))
  const turns: ThreadTurnDto[] = []
  let current: ThreadTurnDto | null = null

  for (const message of messages) {
    if (message.role === "user") {
      current = {
        id: message.id,
        question: message.content,
        createdAt: message.createdAt,
        steps: [],
        proposals: [],
        actions: [],
        answer: null,
      }
      turns.push(current)
      continue
    }
    if (!current) continue

    if (message.role === "tool") {
      current.steps.push({
        tool: message.toolName ?? "",
        failed: Boolean(message.meta.failed),
      })
      const proposal = message.meta.proposalId ? proposalById.get(message.meta.proposalId) : null
      if (proposal) {
        current.proposals.push(toProposalDto(proposal))
        const action = proposal.actionId ? actions.get(proposal.actionId) : null
        if (action) current.actions.push(action)
      } else if (message.meta.actionId) {
        const action = actions.get(message.meta.actionId)
        if (action) current.actions.push(action)
      }
      continue
    }

    // An assistant row that only asks for tools is not shown; the last one with
    // text (or a stop / error marker) is the answer.
    const isFinal = !message.toolCalls || message.toolCalls.length === 0
    if (isFinal) {
      current.answer = {
        id: message.id,
        content: message.content,
        sources: message.meta.sources ?? [],
        stopped: Boolean(message.meta.stopped),
        error: message.meta.error ?? null,
        createdAt: message.createdAt,
      }
    }
  }
  return turns
}

export async function buildThread(conversationId: string): Promise<ThreadTurnDto[]> {
  const [messages, proposals] = await Promise.all([
    listMessages(conversationId),
    listProposals(conversationId),
  ])
  const actionIds: string[] = []
  for (const proposal of proposals) if (proposal.actionId) actionIds.push(proposal.actionId)
  for (const message of messages) if (message.meta.actionId) actionIds.push(message.meta.actionId)
  return groupTurns(messages, proposals, await loadActions(actionIds))
}

/** Every source a tool result of this conversation mentioned (for resolving citations). */
export function collectKnownSources(messages: readonly StoredMessage[]): SourceRef[] {
  const out: SourceRef[] = []
  for (const message of messages) {
    if (message.role === "tool" && message.meta.sources) out.push(...message.meta.sources)
  }
  return out
}
