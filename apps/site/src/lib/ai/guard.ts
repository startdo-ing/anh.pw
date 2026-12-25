/**
 * Guard rails every AI feature goes through:
 *
 * - `assertPrivateAiAllowed()` — the consent gate. Call it before anything private
 *   (notes, tasks, people, calendar…) is put into a prompt.
 * - `aiRateLimit(feature)` — one hit per user action or job run.
 * - `recordAiUsage()` — counts only; `callAiMessages` calls it for every request.
 */
import { db } from "@anh-pw/db"
import { aiUsage } from "@anh-pw/db/schema"
import { createRateLimiter, type RateLimiter, type RateLimitResult } from "../http/rateLimit"
import { getNotesSettings } from "../notes/settings"

export class AiConsentError extends Error {
  readonly code = "ai_consent_required"
  constructor(
    message = 'Private notes may not be sent to the AI provider. Turn on "Allow AI to read my private notes" in Notes settings first.',
  ) {
    super(message)
    this.name = "AiConsentError"
  }
}

export class AiRateLimitError extends Error {
  readonly code = "ai_rate_limited"
  readonly retryAfterMs: number
  constructor(feature: string, retryAfterMs: number) {
    super(
      `Too many AI requests for "${feature}". Try again in ${Math.ceil(retryAfterMs / 1000)} s.`,
    )
    this.name = "AiRateLimitError"
    this.retryAfterMs = retryAfterMs
  }
}

/** Throws `AiConsentError` unless the owner switched on `settings.ai.allowPrivate`. */
export async function assertPrivateAiAllowed(): Promise<void> {
  const settings = await getNotesSettings()
  if (!settings.ai.allowPrivate) throw new AiConsentError()
}

/** Non-throwing form of the consent gate, for code that degrades to a rule-based path. */
export async function isPrivateAiAllowed(): Promise<boolean> {
  try {
    return (await getNotesSettings()).ai.allowPrivate
  } catch {
    return false
  }
}

// ─── Rate limiting ───────────────────────────────────────────────────────────

export interface AiRateLimitRule {
  max: number
  windowMs: number
}

/** Per-feature limits, counted per user action or job run. Unknown features use `default`. */
export const AI_RATE_LIMITS: Record<string, AiRateLimitRule> = {
  default: { max: 30, windowMs: 5 * 60_000 },
  assistant: { max: 40, windowMs: 5 * 60_000 },
  triage: { max: 60, windowMs: 10 * 60_000 },
  ocr: { max: 20, windowMs: 10 * 60_000 },
  voice: { max: 20, windowMs: 10 * 60_000 },
  brief: { max: 6, windowMs: 60 * 60_000 },
  weekly_review: { max: 4, windowMs: 60 * 60_000 },
  automation: { max: 30, windowMs: 10 * 60_000 },
}

/** Hard ceiling on provider requests from all features together (a runaway tool loop stops here). */
export const AI_GLOBAL_CEILING: AiRateLimitRule = { max: 240, windowMs: 10 * 60_000 }

const STATE_KEY = Symbol.for("anh.pw.aiRateLimiters")

interface LimiterState {
  features: Map<string, RateLimiter>
  ceiling: RateLimiter
}

function getState(): LimiterState {
  const g = globalThis as Record<PropertyKey, unknown>
  const existing = g[STATE_KEY] as LimiterState | undefined
  if (existing) return existing
  const created: LimiterState = {
    features: new Map(),
    ceiling: createRateLimiter({ ...AI_GLOBAL_CEILING, maxBuckets: 4 }),
  }
  g[STATE_KEY] = created
  return created
}

function featureRule(feature: string): AiRateLimitRule {
  return AI_RATE_LIMITS[feature] ?? AI_RATE_LIMITS[feature.split(".")[0]] ?? AI_RATE_LIMITS.default
}

/**
 * Counts one hit for a feature and reports whether it is within the limit.
 * `feature` may be namespaced ("assistant.chat"): the part before the dot picks the rule.
 */
export function aiRateLimit(feature: string): RateLimitResult {
  const state = getState()
  let limiter = state.features.get(feature)
  if (!limiter) {
    limiter = createRateLimiter({ ...featureRule(feature), maxBuckets: 4 })
    state.features.set(feature, limiter)
  }
  return limiter.hit("owner")
}

/** `aiRateLimit` that throws `AiRateLimitError` when the limit is exceeded. */
export function assertAiRateLimit(feature: string): void {
  const result = aiRateLimit(feature)
  if (!result.allowed) throw new AiRateLimitError(feature, result.retryAfterMs)
}

/** Used by `callAiMessages` for every provider request. */
export function hitAiGlobalCeiling(): RateLimitResult {
  return getState().ceiling.hit("all")
}

/** Forgets all counters (tests). */
export function resetAiRateLimits(): void {
  const g = globalThis as Record<PropertyKey, unknown>
  g[STATE_KEY] = undefined
}

// ─── Usage log ───────────────────────────────────────────────────────────────

export interface AiUsageRecord {
  feature: string
  model: string
  promptTokens?: number | null
  completionTokens?: number | null
  durationMs: number
  ok: boolean
}

function count(value: number | null | undefined): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? Math.min(Math.round(value), 2_000_000_000)
    : 0
}

/** Stores counts for one provider request. Never throws and never stores content. */
export async function recordAiUsage(record: AiUsageRecord): Promise<void> {
  try {
    await db.insert(aiUsage).values({
      feature: record.feature.slice(0, 80) || "unknown",
      model: record.model.slice(0, 120),
      promptTokens: count(record.promptTokens),
      completionTokens: count(record.completionTokens),
      durationMs: count(record.durationMs),
      ok: record.ok,
    })
  } catch (error) {
    console.error("[AI] could not record usage:", error instanceof Error ? error.message : error)
  }
}
