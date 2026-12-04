import { describe, expect, test } from "bun:test"
import {
  createPendingDoneTimings,
  getPendingDoneRemainingSeconds,
  TASK_COMPLETE_GRACE_MS,
  TASK_COMPLETE_GRACE_SECONDS,
  TASK_COMPLETE_ZERO_HOLD_MS,
} from "./taskCompletion"

describe("taskCompletion countdown helpers", () => {
  test("creates 10s grace period timestamps and brief zero-hold window", () => {
    const start = 1_700_000_000_000
    const timings = createPendingDoneTimings(start)

    expect(timings.startedAt).toBe(start)
    expect(timings.expiresAt).toBe(start + TASK_COMPLETE_GRACE_MS)
    expect(timings.hideAt).toBe(start + TASK_COMPLETE_GRACE_MS + TASK_COMPLETE_ZERO_HOLD_MS)
  })

  test("counts down smoothly from 10 to 0 without negative values", () => {
    const start = 1_000_000
    const { expiresAt } = createPendingDoneTimings(start)

    expect(getPendingDoneRemainingSeconds(expiresAt, start)).toBe(TASK_COMPLETE_GRACE_SECONDS)
    expect(getPendingDoneRemainingSeconds(expiresAt, start + 1)).toBe(10)
    expect(getPendingDoneRemainingSeconds(expiresAt, start + 999)).toBe(10)
    expect(getPendingDoneRemainingSeconds(expiresAt, start + 1_000)).toBe(9)
    expect(getPendingDoneRemainingSeconds(expiresAt, start + 5_500)).toBe(5)
    expect(getPendingDoneRemainingSeconds(expiresAt, start + 9_001)).toBe(1)
    expect(getPendingDoneRemainingSeconds(expiresAt, start + 10_000)).toBe(0)
    expect(getPendingDoneRemainingSeconds(expiresAt, start + 12_000)).toBe(0)
  })
})
