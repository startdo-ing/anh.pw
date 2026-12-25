import { CACHE_NO_STORE } from "../http/cacheControl"

/** True when the client asked for a JSON body (e.g. toast.promise fetch). */
export function wantsJson(request: Request): boolean {
  const accept = request.headers.get("Accept") ?? ""
  return accept.includes("application/json")
}

export function jsonData<T extends Record<string, unknown>>(payload: T, status = 200): Response {
  return Response.json(payload, {
    status,
    headers: { "Cache-Control": CACHE_NO_STORE },
  })
}

export function jsonOk(
  data: { message: string; redirectTo?: string; id?: string },
  status = 200,
): Response {
  return Response.json(
    { ok: true, ...data },
    { status, headers: { "Cache-Control": CACHE_NO_STORE } },
  )
}

export function jsonError(
  message: string,
  options?: {
    status?: number
    slugConflict?: unknown
    redirectTo?: string
    /** Extra response headers (e.g. `Retry-After`); never echoed into the body. */
    headers?: Record<string, string>
  },
): Response {
  const { status = 400, headers, ...extra } = options ?? {}
  return Response.json(
    { ok: false, message, ...extra },
    { status, headers: { ...headers, "Cache-Control": CACHE_NO_STORE } },
  )
}
