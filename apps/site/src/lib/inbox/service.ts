/**
 * Server side of the Inbox: capture into it, list it with suggestions, ask the
 * AI about one item. Reads go through the private-scope helpers, so notes in
 * locked Spaces never reach triage; writes go through the logged operations.
 */
import { callAiMessages, extractJsonFromResponse } from "../ai/client"
import { assertAiRateLimit, assertPrivateAiAllowed } from "../ai/guard"
import { getLoopbackTestEndpoint } from "../ai/testEndpoint"
import { type ActionContext, createNoteLogged, type OperationResult } from "../assistant/operations"
import { getRegisteredSpaces, type MemoItem, type MemoMetadata } from "../models/memos"
import { listPeople } from "../models/relationships"
import { getMemoForAutomation, listMemosForAutomation } from "../notes/privateScope"
import { todayKeyInNotesZone } from "../notes/pulse"
import { getNotesSettingsOrDefaults } from "../notes/settings"
import { buildTriagePrompt, parseTriageSuggestion } from "./aiTriage"
import {
  buildInboxSource,
  cleanText,
  INBOX_MAX_TEXT,
  INBOX_SOURCE_KINDS,
  type InboxSource,
  type InboxSourceKind,
  inboxMetadata,
  isInboxMemo,
  readInboxSource,
} from "./model"
import { describeInboxContent, type InboxItemPreview } from "./preview"
import {
  buildSpaceKeywords,
  type InboxSuggestion,
  mergeSuggestions,
  suggestByRules,
  type TriageContext,
} from "./triage"

// ─── Capture ─────────────────────────────────────────────────────────────────

export interface CaptureToInboxInput {
  /** See `createMemo`: set for notes written offline. */
  id?: string
  createdAt?: Date
  kind: InboxSourceKind
  /** The note text (markdown). */
  content: string
  url?: string | null
  title?: string | null
  from?: string | null
  /** Extra metadata for the note (never `inbox` or `source`: those are set here). */
  metadata?: MemoMetadata
  now?: Date
  /** Overrides the one-line summary in the action log. */
  summary?: string
}

export type CaptureResult = OperationResult<{ memo: MemoItem; inInbox: boolean }>

const SOURCE_LABEL: Record<InboxSourceKind, string> = {
  share: "a shared page",
  clipper: "the web clipper",
  email: "email",
  telegram: "Telegram",
  voice: "a voice note",
  photo: "a photo",
  api: "the API",
  manual: "the Inbox",
}

/**
 * Saves a capture as a private note. It goes to the Inbox while the Inbox is
 * switched on; otherwise it lands in the timeline, still stamped with its source.
 * Logged, so it shows in "Assistant activity" and can be undone.
 */
export async function captureToInbox(input: CaptureToInboxInput): Promise<CaptureResult> {
  const content = cleanText(input.content, INBOX_MAX_TEXT)
  if (!content) return { ok: false, code: "invalid", error: "There is nothing to save." }

  const settings = await getNotesSettingsOrDefaults()
  const inInbox = settings.inbox.enabled
  const source = buildInboxSource(
    input.kind,
    { url: input.url, title: input.title, from: input.from },
    input.now,
  )
  const {
    inbox: _inbox,
    source: _source,
    ...extra
  } = (input.metadata ?? {}) as Record<string, unknown>
  const metadata: MemoMetadata = {
    ...extra,
    ...(inInbox ? inboxMetadata(source) : { source }),
  }

  const ctx: ActionContext = {
    source: "capture",
    summary: input.summary ?? `Captured a note from ${SOURCE_LABEL[input.kind]}`,
  }
  const result = await createNoteLogged(ctx, {
    id: input.id,
    createdAt: input.createdAt,
    content,
    metadata,
  })
  if (!result.ok) return result
  invalidateInboxCaches()
  return { ...result, inInbox }
}

// ─── Triage context ──────────────────────────────────────────────────────────

const CONTEXT_TTL_MS = 60_000
const CONTEXT_SAMPLE = 500
const MAX_KNOWN_TAGS = 80
let cachedContext: { value: Omit<TriageContext, "todayKey">; at: number } | null = null

export function invalidateInboxCaches(): void {
  cachedContext = null
}

/**
 * What triage may offer: unlocked Spaces, their keywords learned from filed
 * notes, known people and tags. Cached for a minute; locked Spaces are filtered
 * out again on every call, so locking a Space takes effect at once.
 */
export async function loadTriageContext(now: Date = new Date()): Promise<TriageContext> {
  const registered = await getRegisteredSpaces()
  const locked = new Set(
    registered.filter((space) => space.locked).map((space) => space.name.trim().toLowerCase()),
  )

  if (!cachedContext || Date.now() - cachedContext.at > CONTEXT_TTL_MS) {
    const [notes, people] = await Promise.all([
      listMemosForAutomation({ limit: CONTEXT_SAMPLE }),
      listPeople({ includeArchived: false }).catch(() => []),
    ])
    const tagCounts = new Map<string, number>()
    const spaces = new Set<string>()
    for (const note of notes) {
      if (note.space?.trim()) spaces.add(note.space.trim())
      for (const tag of note.metadata?.tags ?? []) {
        if (typeof tag === "string" && tag.trim()) {
          tagCounts.set(tag.trim(), (tagCounts.get(tag.trim()) ?? 0) + 1)
        }
      }
    }
    for (const space of registered) spaces.add(space.name)
    cachedContext = {
      at: Date.now(),
      value: {
        spaces: [...spaces].sort((a, b) => a.localeCompare(b)),
        spaceKeywords: buildSpaceKeywords(
          notes.map((note) => ({
            space: note.space,
            content: note.content,
            tags: (note.metadata?.tags ?? []) as string[],
          })),
        ),
        people: people.map((person) => ({
          id: person.id,
          name: person.name,
          nickname: person.nickname,
        })),
        tags: [...tagCounts.entries()]
          .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
          .slice(0, MAX_KNOWN_TAGS)
          .map(([tag]) => tag),
      },
    }
  }

  const base = cachedContext.value
  const spaces = base.spaces.filter((space) => !locked.has(space.trim().toLowerCase()))
  const spaceKeywords: Record<string, readonly string[]> = {}
  for (const space of spaces) {
    if (base.spaceKeywords[space]) spaceKeywords[space] = base.spaceKeywords[space]
  }
  return { ...base, spaces, spaceKeywords, todayKey: todayKeyInNotesZone(now) }
}

// ─── Listing ─────────────────────────────────────────────────────────────────

export interface InboxItemDto extends InboxItemPreview {
  id: string
  createdAt: string
  updatedAt: string
  /** The note text, capped for display and editing hints. */
  content: string
  source: InboxSource | null
  tags: string[]
  suggestion: InboxSuggestion
}

export type InboxSourceFilter = InboxSourceKind | "all"

export interface InboxListing {
  items: InboxItemDto[]
  /** Items that match the filters. */
  total: number
  /** Everything waiting in the Inbox, whatever the filters. */
  waiting: number
  counts: Partial<Record<InboxSourceKind, number>>
  /** What the pickers may offer. */
  spaces: string[]
  people: { id: string; name: string }[]
  tags: string[]
}

const INBOX_FETCH_CAP = 500
export const INBOX_PAGE_SIZE = 50
export const INBOX_MAX_PAGE_SIZE = 200
const DTO_CONTENT_CAP = 6_000

export function parseSourceFilter(raw: string | null | undefined): InboxSourceFilter {
  return (INBOX_SOURCE_KINDS as readonly string[]).includes(raw ?? "")
    ? (raw as InboxSourceKind)
    : "all"
}

export function toInboxItemDto(memo: MemoItem, ctx: TriageContext): InboxItemDto {
  const source = readInboxSource(memo.metadata)
  return {
    id: memo.id,
    createdAt: memo.createdAt.toISOString(),
    updatedAt: memo.updatedAt.toISOString(),
    content: memo.content.slice(0, DTO_CONTENT_CAP),
    source,
    tags: ((memo.metadata?.tags ?? []) as unknown[]).filter(
      (tag): tag is string => typeof tag === "string",
    ),
    ...describeInboxContent(memo.content, memo.metadata, source),
    suggestion: suggestByRules({ content: memo.content, source }, ctx),
  }
}

/** Inbox items, newest first, each with its rule-based suggestion. */
export async function listInboxItems(
  options: { source?: InboxSourceFilter; q?: string; limit?: number; offset?: number } = {},
): Promise<InboxListing> {
  const limit = Math.min(INBOX_MAX_PAGE_SIZE, Math.max(1, options.limit ?? INBOX_PAGE_SIZE))
  const offset = Math.max(0, options.offset ?? 0)
  const q = options.q?.trim().slice(0, 200) ?? ""

  const [all, ctx] = await Promise.all([
    listMemosForAutomation({ inbox: "only", limit: INBOX_FETCH_CAP }),
    loadTriageContext(),
  ])
  const newestFirst = [...all].sort(
    (a, b) => b.createdAt.getTime() - a.createdAt.getTime() || a.id.localeCompare(b.id),
  )

  const counts: Partial<Record<InboxSourceKind, number>> = {}
  for (const memo of newestFirst) {
    const kind = readInboxSource(memo.metadata)?.kind ?? "manual"
    counts[kind] = (counts[kind] ?? 0) + 1
  }

  const needle = q.toLowerCase()
  const filtered = newestFirst.filter((memo) => {
    const source = readInboxSource(memo.metadata)
    if (
      options.source &&
      options.source !== "all" &&
      (source?.kind ?? "manual") !== options.source
    ) {
      return false
    }
    if (!needle) return true
    return [memo.content, source?.title ?? "", source?.url ?? "", source?.from ?? ""].some(
      (field) => field.toLowerCase().includes(needle),
    )
  })

  return {
    items: filtered.slice(offset, offset + limit).map((memo) => toInboxItemDto(memo, ctx)),
    total: filtered.length,
    waiting: newestFirst.length,
    counts,
    spaces: [...ctx.spaces],
    people: ctx.people.map((person) => ({ id: person.id, name: person.name })),
    tags: [...ctx.tags],
  }
}

/** How many notes are waiting in the Inbox (locked Spaces excluded). */
export async function countInboxItems(): Promise<number> {
  return (await listMemosForAutomation({ inbox: "only", limit: INBOX_FETCH_CAP })).length
}

/** One Inbox item an automated reader may see, or `null`. */
export async function getInboxMemo(id: string): Promise<MemoItem | null> {
  const memo = await getMemoForAutomation(id)
  return memo && isInboxMemo(memo) ? memo : null
}

// ─── AI suggestion ───────────────────────────────────────────────────────────

/** Test hook (never in production): an OpenAI-compatible endpoint to use instead of the provider. */
function aiConfigOverride() {
  const endpoint = getLoopbackTestEndpoint("INBOX_AI_TEST_ENDPOINT")
  return endpoint ? { endpoint, apiKey: "test", model: "fake-triage" } : undefined
}

/**
 * Asks the AI about one item and lays its answer over the rules. Throws
 * `AiConsentError`, `AiRateLimitError` or `AiProviderError`; the caller turns
 * those into a clear message and keeps the rule-based suggestion.
 */
export async function suggestWithAi(memo: MemoItem): Promise<InboxSuggestion> {
  await assertPrivateAiAllowed()
  assertAiRateLimit("triage")

  const ctx = await loadTriageContext()
  const source = readInboxSource(memo.metadata)
  const rules = suggestByRules({ content: memo.content, source }, ctx)
  const options = {
    todayKey: ctx.todayKey,
    spaces: ctx.spaces,
    people: ctx.people,
    tags: ctx.tags,
  }
  const { systemPrompt, userPrompt } = buildTriagePrompt(
    {
      text: memo.content,
      sourceKind: source?.kind,
      sourceTitle: source?.title,
      sourceUrl: source?.url,
    },
    options,
  )
  const answer = await callAiMessages({
    feature: "triage",
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt },
    ],
    temperature: 0,
    jsonMode: true,
    maxTokens: 400,
    timeoutMs: 30_000,
    configOverride: aiConfigOverride(),
  })
  let parsed: unknown
  try {
    parsed = extractJsonFromResponse(answer.content)
  } catch {
    parsed = {}
  }
  return mergeSuggestions(rules, parseTriageSuggestion(parsed, options))
}
