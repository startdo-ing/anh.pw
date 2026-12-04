export const TASK_COMPLETE_GRACE_SECONDS = 10
export const TASK_COMPLETE_GRACE_MS = TASK_COMPLETE_GRACE_SECONDS * 1000
export const TASK_COMPLETE_ZERO_HOLD_MS = 220

export interface PendingDoneTimings {
  startedAt: number
  expiresAt: number
  hideAt: number
}

export interface PendingDoneState extends PendingDoneTimings {
  memoId: string
  remainingSeconds: number
  isHiding: boolean
  isCommitting: boolean
}

/**
 * Create timestamps for a pending task-completion grace period.
 */
export function createPendingDoneTimings(
  now: number,
  graceMs: number = TASK_COMPLETE_GRACE_MS,
  zeroHoldMs: number = TASK_COMPLETE_ZERO_HOLD_MS,
): PendingDoneTimings {
  const expiresAt = now + graceMs
  return {
    startedAt: now,
    expiresAt,
    hideAt: expiresAt + zeroHoldMs,
  }
}

/**
 * Compute remaining whole seconds (clamped to 0..maxSeconds) for a pending completion countdown.
 */
export function getPendingDoneRemainingSeconds(
  expiresAt: number,
  now: number,
  maxSeconds: number = TASK_COMPLETE_GRACE_SECONDS,
): number {
  const remainingMs = expiresAt - now
  if (remainingMs <= 0) return 0
  return Math.min(maxSeconds, Math.ceil(remainingMs / 1000))
}
