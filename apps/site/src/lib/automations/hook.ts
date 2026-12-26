/**
 * The one call note writes make: "this note was created / updated / filed".
 *
 * It must never slow a write down or make it fail, so it does nothing but
 * queue the note's id. The engine is loaded lazily on the next tick (which also
 * keeps `lib/models/memos.ts` free of an import cycle), and every error stays
 * inside this file.
 */
import { isAutomationWrite } from "./guards"
import type { NoteTrigger } from "./model"

interface QueuedEvent {
  trigger: NoteTrigger
  memoId: string
}

const MAX_QUEUE = 500
const queue: QueuedEvent[] = []
let draining = false
let scheduled = false
let idle: Promise<void> = Promise.resolve()
let markIdle: (() => void) | null = null

async function drain(): Promise<void> {
  scheduled = false
  if (draining) return
  draining = true
  try {
    const { handleNoteEvent } = await import("./engine")
    while (queue.length > 0) {
      const event = queue.shift()
      if (!event) break
      try {
        await handleNoteEvent(event.trigger, event.memoId)
      } catch (error) {
        console.error(
          "[automations] a rule run failed:",
          error instanceof Error ? error.message : "unknown error",
        )
      }
    }
  } catch (error) {
    queue.length = 0
    console.error(
      "[automations] the engine could not start:",
      error instanceof Error ? error.message : "unknown error",
    )
  } finally {
    draining = false
    if (queue.length > 0) schedule()
    else {
      markIdle?.()
      markIdle = null
    }
  }
}

function schedule(): void {
  if (scheduled) return
  scheduled = true
  if (!markIdle) {
    idle = new Promise<void>((resolve) => {
      markIdle = resolve
    })
  }
  setTimeout(() => void drain(), 0)
}

/**
 * Tells the engine a note was written. Returns at once; never throws.
 * Writes made by the engine itself are ignored (see `guards.ts`).
 */
export function emitNoteEvent(
  trigger: NoteTrigger,
  memo: { id?: unknown } | null | undefined,
): void {
  try {
    const memoId = typeof memo?.id === "string" ? memo.id : ""
    if (!memoId || isAutomationWrite()) return
    // The same note written twice before the engine looks: one look is enough.
    if (queue.some((event) => event.memoId === memoId && event.trigger === trigger)) return
    if (queue.length >= MAX_QUEUE) queue.shift()
    queue.push({ trigger, memoId })
    schedule()
  } catch {
    // A note write must never fail because of an automation.
  }
}

/** Resolves when every queued event has been handled. For tests. */
export function whenAutomationsIdle(): Promise<void> {
  return scheduled || draining || queue.length > 0 ? idle : Promise.resolve()
}
