import { timingSafeEqual } from "node:crypto"
import { CACHE_NO_STORE } from "../http/cacheControl"

/** Fail closed: agent API is off unless MANAGEMENT_API_TOKEN is set. */
export function getManagementApiToken(): string | null {
  const token = process.env.MANAGEMENT_API_TOKEN?.trim()
  return token || null
}

export function requireManagementToken(request: Request): Response | null {
  const expected = getManagementApiToken()
  if (!expected) {
    return jsonError(503, "Management API is disabled (MANAGEMENT_API_TOKEN not set).")
  }

  const header = request.headers.get("authorization") ?? ""
  const match = /^Bearer\s+(.+)$/i.exec(header)
  const provided = match?.[1]?.trim() ?? ""

  if (!provided || !safeEqual(provided, expected)) {
    return jsonError(401, "Unauthorized")
  }

  return null
}

function safeEqual(a: string, b: string): boolean {
  const aBuf = Buffer.from(a)
  const bBuf = Buffer.from(b)
  if (aBuf.length !== bBuf.length) return false
  return timingSafeEqual(aBuf, bBuf)
}

export function jsonOk(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": CACHE_NO_STORE,
    },
  })
}

export function jsonError(
  status: number,
  error: string,
  extra?: Record<string, unknown>,
): Response {
  return new Response(JSON.stringify({ error, ...extra }), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": CACHE_NO_STORE,
    },
  })
}

export async function readJsonBody<T = Record<string, unknown>>(
  request: Request,
): Promise<{ ok: true; data: T } | { ok: false; response: Response }> {
  const text = await request.text()
  if (!text.trim()) {
    return { ok: true, data: {} as T }
  }
  try {
    return { ok: true, data: JSON.parse(text) as T }
  } catch {
    return { ok: false, response: jsonError(400, "Invalid JSON body") }
  }
}

export function requireConfirm(
  data: Record<string, unknown> | null | undefined,
  url?: URL,
): Response | null {
  const fromBody = data?.confirm === true
  const fromQuery = url?.searchParams.get("confirm") === "true"
  if (!fromBody && !fromQuery) {
    return jsonError(400, "Destructive action requires confirm: true")
  }
  return null
}
