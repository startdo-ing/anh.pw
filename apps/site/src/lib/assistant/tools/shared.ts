/**
 * What a tool of the assistant looks like, and the small helpers the tools share.
 *
 * - A read tool returns compact data plus the sources it mentioned. It reads
 *   notes only through `lib/notes/privateScope.ts`.
 * - A write tool has two halves: `prepare` validates the arguments and
 *   describes the change in plain words without changing anything; `execute`
 *   runs it through a logged operation. The agent decides between them
 *   (see the confirm gate in `../agent.ts`).
 */
import type { AssistantProposalPreview } from "@anh-pw/db/schema"
import type { AiTool } from "../../ai/client"
import type { MemoItem } from "../../models/memos"
import { DEFAULT_NOTES_TIMEZONE } from "../../notes/metadata"
import { shiftDateKey, zonedNow } from "../../notes/zonedTime"
import type { SourceRef } from "../types"

export interface ToolContext {
  now: Date
  /** Today in the notes timezone, YYYY-MM-DD. */
  todayKey: string
  conversationId: string
  /** The owner's message that started this turn. */
  userText: string
}

export interface ReadToolResult {
  data: unknown
  sources?: SourceRef[]
  /** The result contains text that came from outside (a capture, a fetched page). */
  untrusted?: boolean
}

export interface ReadTool {
  kind: "read"
  name: string
  description: string
  parameters: Record<string, unknown>
  run(args: Record<string, unknown>, ctx: ToolContext): Promise<ReadToolResult>
}

export interface WritePlan {
  /** Validated arguments: exactly what `execute` will receive, now or after a confirmation. */
  args: Record<string, unknown>
  preview: AssistantProposalPreview
  /** Ask the owner even when "ask before changing" is off. */
  alwaysConfirm?: boolean
}

export type WritePrepareResult = { ok: true; plan: WritePlan } | { ok: false; error: string }

export type WriteExecuteResult =
  | { ok: true; actionId: string; data: Record<string, unknown>; source?: SourceRef }
  | { ok: false; error: string }

export interface WriteExecuteContext {
  conversationId: string
  /** The plain sentence shown on the confirm card; stored as the action-log summary. */
  summary: string
  /** The conversation had read text from outside when this write was proposed. */
  untrusted?: boolean
}

export interface WriteTool {
  kind: "write"
  name: string
  description: string
  parameters: Record<string, unknown>
  prepare(args: Record<string, unknown>, ctx: ToolContext): Promise<WritePrepareResult>
  execute(args: Record<string, unknown>, ctx: WriteExecuteContext): Promise<WriteExecuteResult>
}

export type AssistantTool = ReadTool | WriteTool
export type ToolRegistry = ReadonlyMap<string, AssistantTool>

export function toAiTool(tool: AssistantTool): AiTool {
  return { name: tool.name, description: tool.description, parameters: tool.parameters }
}

/** Thrown by a tool for a problem the model should be told about in plain words. */
export class ToolInputError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "ToolInputError"
  }
}

// ─── Arguments ───────────────────────────────────────────────────────────────

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/

export function objectSchema(
  properties: Record<string, unknown>,
  required: string[] = [],
): Record<string, unknown> {
  return { type: "object", properties, required, additionalProperties: false }
}

export function strArg(args: Record<string, unknown>, key: string, max: number): string {
  const value = args[key]
  if (typeof value !== "string") return ""
  return value.trim().slice(0, max)
}

export function uuidArg(args: Record<string, unknown>, key: string, what: string): string {
  const value = strArg(args, key, 60)
  if (!UUID_RE.test(value)) {
    throw new ToolInputError(`"${key}" must be the id of ${what}, copied from a tool result.`)
  }
  return value.toLowerCase()
}

export function isDateKey(value: unknown): value is string {
  if (typeof value !== "string" || !DATE_RE.test(value)) return false
  const [year, month, day] = value.split("-").map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  )
}

/** A YYYY-MM-DD argument, or `null` when it is absent. Throws when it is malformed. */
export function dateArg(args: Record<string, unknown>, key: string): string | null {
  const value = strArg(args, key, 20)
  if (!value) return null
  if (!isDateKey(value)) throw new ToolInputError(`"${key}" must be a date as YYYY-MM-DD.`)
  return value
}

/** An HH:mm argument (24 hours), or `null` when it is absent. */
export function timeArg(args: Record<string, unknown>, key: string): string | null {
  const value = strArg(args, key, 10)
  if (!value) return null
  if (!TIME_RE.test(value)) throw new ToolInputError(`"${key}" must be a time as HH:mm (24 hours).`)
  return value
}

export function intArg(
  args: Record<string, unknown>,
  key: string,
  options: { min: number; max: number; fallback: number },
): number {
  const raw = args[key]
  const value = typeof raw === "number" ? raw : typeof raw === "string" ? Number(raw) : Number.NaN
  if (!Number.isFinite(value)) return options.fallback
  return Math.min(options.max, Math.max(options.min, Math.round(value)))
}

export function boolArg(args: Record<string, unknown>, key: string, fallback: boolean): boolean {
  const value = args[key]
  if (typeof value === "boolean") return value
  if (value === "true") return true
  if (value === "false") return false
  return fallback
}

// ─── Dates ───────────────────────────────────────────────────────────────────

export function todayKeyOf(now: Date): string {
  return zonedNow(now, DEFAULT_NOTES_TIMEZONE).dateKey
}

export function daysBetween(fromKey: string, toKey: string): number {
  const parse = (key: string) => {
    const [year, month, day] = key.split("-").map(Number)
    return Date.UTC(year, month - 1, day)
  }
  return Math.round((parse(toKey) - parse(fromKey)) / 86_400_000)
}

/** A from/to pair with defaults, the right way round and no longer than `maxDays`. */
export function dateRange(
  args: Record<string, unknown>,
  ctx: ToolContext,
  options: { fromKey?: string; toKey?: string; defaultDays: number; maxDays: number },
): { from: string; to: string } {
  const from = dateArg(args, options.fromKey ?? "from") ?? ctx.todayKey
  let to = dateArg(args, options.toKey ?? "to") ?? shiftDateKey(from, options.defaultDays)
  if (to < from) throw new ToolInputError('"to" must not be before "from".')
  if (daysBetween(from, to) > options.maxDays) to = shiftDateKey(from, options.maxDays)
  return { from, to }
}

/** The instant a wall-clock date and time name in the notes timezone (UTC+7, no DST). */
export const NOTES_UTC_OFFSET = "+07:00"

// ─── Text ────────────────────────────────────────────────────────────────────

/** Lower-case, without Vietnamese diacritics, for forgiving matches on names. */
export function fold(text: string | null | undefined): string {
  return (text ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
}

export function clip(text: string | null | undefined, max: number): string {
  const clean = (text ?? "").replace(/\s+/g, " ").trim()
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean
}

export function quote(text: string): string {
  const clean = clip(text, 80)
  return clean ? `“${clean}”` : "an untitled item"
}

// ─── Notes ───────────────────────────────────────────────────────────────────

/**
 * True when a note's text came from outside: a capture (Telegram, email, share,
 * clipper), a note the assistant wrote after reading such text, or one that
 * carries fetched link details. Such text may try to give
 * instructions, so a turn that read it may not write without a confirmation.
 */
export function isCapturedMemo(memo: Pick<MemoItem, "metadata">): boolean {
  const metadata = (memo.metadata ?? {}) as Record<string, unknown>
  if (metadata.source) return true
  if (metadata.inbox) return true
  return Array.isArray(metadata.links) && metadata.links.length > 0
}

export function memoTags(memo: Pick<MemoItem, "metadata">): string[] {
  const tags = (memo.metadata as { tags?: unknown } | null)?.tags
  return Array.isArray(tags) ? tags.filter((tag): tag is string => typeof tag === "string") : []
}
