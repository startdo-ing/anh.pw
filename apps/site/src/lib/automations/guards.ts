/**
 * The engine's safety rails.
 *
 * 1. Loop guard. Everything the engine writes runs inside `runAsAutomation`.
 *    The hook in `lib/models/memos.ts` asks `isAutomationWrite()` and stays
 *    silent for those writes, so a rule can never trigger itself or another
 *    rule. `AsyncLocalStorage` carries the mark through every `await`.
 * 2. Rate caps. A rule may act on a limited number of notes per hour, and so
 *    may all rules together. Counted in memory: a restart resets the window,
 *    which only ever allows one more window's worth.
 */
import { AsyncLocalStorage } from "node:async_hooks"
import { createRateLimiter, type RateLimiter } from "../http/rateLimit"

const automationWrite = new AsyncLocalStorage<{ ruleId: string }>()

export function runAsAutomation<T>(ruleId: string, run: () => Promise<T>): Promise<T> {
  return automationWrite.run({ ruleId }, run)
}

/** True while the current call chain is an automation writing. */
export function isAutomationWrite(): boolean {
  return automationWrite.getStore() !== undefined
}

export const RULE_RUNS_PER_HOUR = 30
export const GLOBAL_RUNS_PER_HOUR = 120
const HOUR_MS = 3_600_000
const GLOBAL_KEY = "all"

export interface RunCaps {
  /** `null` when a run is allowed, else which cap is full. */
  blockedBy(ruleId: string, now?: number): "rule" | "global" | null
  /** Counts one run against both caps. */
  count(ruleId: string, now?: number): void
  reset(): void
}

export function createRunCaps(
  options: { perRule?: number; global?: number; windowMs?: number } = {},
): RunCaps {
  const windowMs = options.windowMs ?? HOUR_MS
  const build = (): [RateLimiter, RateLimiter] => [
    createRateLimiter({ max: options.perRule ?? RULE_RUNS_PER_HOUR, windowMs, maxBuckets: 200 }),
    createRateLimiter({ max: options.global ?? GLOBAL_RUNS_PER_HOUR, windowMs, maxBuckets: 4 }),
  ]
  let [perRule, global] = build()
  return {
    blockedBy(ruleId, now) {
      if (!global.peek(GLOBAL_KEY, now).allowed) return "global"
      if (!perRule.peek(ruleId, now).allowed) return "rule"
      return null
    },
    count(ruleId, now) {
      perRule.hit(ruleId, now)
      global.hit(GLOBAL_KEY, now)
    },
    reset() {
      ;[perRule, global] = build()
    },
  }
}

/** The caps of the running server. */
export const runCaps = createRunCaps()

/** Failures in a row after which a rule is switched off. */
export const RULE_FAILURE_LIMIT = 3
