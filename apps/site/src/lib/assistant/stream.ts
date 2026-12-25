/**
 * NDJSON response for one assistant turn: progress events while it runs, then
 * one `result` or `error` event. Same wire pattern as `lib/ai/streamResponse.ts`
 * (immediate first byte, keep-alive pings, no proxy buffering), with the
 * assistant's own events (`AssistantStreamEvent`).
 */
import type { AssistantStreamEvent } from "./types"

const HEARTBEAT_MS = 5_000

export function assistantStreamResponse(
  request: Request,
  run: (helpers: {
    send: (event: AssistantStreamEvent) => void
    signal: AbortSignal
  }) => Promise<void>,
): Response {
  const encoder = new TextEncoder()
  const abort = new AbortController()
  const onRequestAbort = () => abort.abort(request.signal.reason)
  if (request.signal.aborted) abort.abort(request.signal.reason)
  else request.signal.addEventListener("abort", onRequestAbort, { once: true })

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false
      let heartbeat: ReturnType<typeof setInterval> | null = null
      const cleanup = () => {
        if (heartbeat) clearInterval(heartbeat)
        heartbeat = null
        request.signal.removeEventListener("abort", onRequestAbort)
      }
      const send = (event: AssistantStreamEvent) => {
        if (closed) return
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`))
        } catch {
          closed = true
          cleanup()
        }
      }

      send({ type: "stage", stage: "starting" })
      heartbeat = setInterval(() => send({ type: "ping" }), HEARTBEAT_MS)
      try {
        await run({ send, signal: abort.signal })
      } catch (error) {
        console.error("[Assistant] stream task failed:", error)
        send({
          type: "error",
          ok: false,
          code: "failed",
          error: "The assistant could not finish.",
        })
      } finally {
        if (!closed) {
          closed = true
          cleanup()
          try {
            controller.close()
          } catch {
            // Already closed by the client.
          }
        }
      }
    },
    cancel() {
      // The owner pressed stop or left: the turn ends at its next checkpoint.
      abort.abort()
      request.signal.removeEventListener("abort", onRequestAbort)
    },
  })

  return new Response(stream, {
    status: 200,
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "private, no-store, no-transform",
      "X-Accel-Buffering": "no",
    },
  })
}
