export type AiStreamStage = "starting" | "researching" | "generating"

export type AiStreamEvent<T extends Record<string, unknown> = Record<string, unknown>> =
  | { type: "stage"; stage: AiStreamStage }
  | { type: "ping" }
  | ({ type: "result"; ok: true } & T)
  | { type: "error"; ok: false; error: string }

const DEFAULT_HEARTBEAT_MS = 5_000

/** Check whether the caller opted into NDJSON streaming progress + keepalives. */
export function wantsAiStream(request: Request, body?: { stream?: unknown }): boolean {
  if (body?.stream === true) return true
  const accept = request.headers.get("accept") || ""
  return accept.includes("application/x-ndjson")
}

/**
 * Execute an AI endpoint task, returning either an immediate NDJSON keepalive stream
 * (preventing reverse-proxy 504 response_header_timeout) or a standard JSON response.
 */
export async function runAiEndpoint<T extends Record<string, unknown>>(params: {
  request: Request
  stream?: boolean
  heartbeatMs?: number
  task: (helpers: { signal: AbortSignal; onStage: (stage: AiStreamStage) => void }) => Promise<T>
}): Promise<Response> {
  const { request, task } = params
  const useStream = wantsAiStream(request, { stream: params.stream })

  if (!useStream) {
    try {
      const result = await task({
        signal: request.signal,
        onStage: () => {},
      })
      return Response.json({ ok: true, ...result })
    } catch (err: unknown) {
      const error = err instanceof Error ? err.message : String(err)
      return Response.json({ ok: false, error }, { status: 500 })
    }
  }

  const encoder = new TextEncoder()
  const heartbeatMs = Math.max(50, params.heartbeatMs ?? DEFAULT_HEARTBEAT_MS)
  const controllerAbort = new AbortController()

  const onRequestAbort = () => {
    controllerAbort.abort(request.signal.reason)
  }
  if (request.signal.aborted) {
    controllerAbort.abort(request.signal.reason)
  } else {
    request.signal.addEventListener("abort", onRequestAbort, { once: true })
  }

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false
      let heartbeatTimer: ReturnType<typeof setInterval> | null = null

      const cleanup = () => {
        if (heartbeatTimer) {
          clearInterval(heartbeatTimer)
          heartbeatTimer = null
        }
        request.signal.removeEventListener("abort", onRequestAbort)
      }

      const send = (event: AiStreamEvent<T>) => {
        if (closed) return
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`))
        } catch {
          closed = true
          cleanup()
        }
      }

      const close = () => {
        if (closed) return
        closed = true
        cleanup()
        try {
          controller.close()
        } catch {
          // Ignore double close
        }
      }

      send({ type: "stage", stage: "starting" })
      heartbeatTimer = setInterval(() => {
        send({ type: "ping" })
      }, heartbeatMs)

      try {
        const result = await task({
          signal: controllerAbort.signal,
          onStage: (stage) => send({ type: "stage", stage }),
        })
        if (!controllerAbort.signal.aborted) {
          send({ type: "result", ok: true, ...result })
        }
      } catch (err: unknown) {
        if (!controllerAbort.signal.aborted) {
          const error = err instanceof Error ? err.message : String(err)
          send({ type: "error", ok: false, error })
        }
      } finally {
        close()
      }
    },
    cancel() {
      controllerAbort.abort()
      request.signal.removeEventListener("abort", onRequestAbort)
    },
  })

  return new Response(stream, {
    status: 200,
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
    },
  })
}
