import { timingSafeEqual } from "node:crypto"
import { CACHE_NO_STORE } from "../http/cacheControl"
import { countActiveApiTokens, verifyDatabaseApiToken } from "../models/apiTokens"
import { extractAgentBearerToken } from "./apiTokenCrypto"
import { type AgentScope, hasTokenScope } from "./apiTokenScopes"

export type { AgentScope }
export { extractAgentBearerToken }

export interface AgentAuthContext {
  source: "env" | "db"
  tokenId?: string
  tokenName?: string
  scopes: AgentScope[]
}

/** Env-configured static fallback token (optional if DB API tokens exist). */
export function getManagementApiToken(): string | null {
  const token = process.env.MANAGEMENT_API_TOKEN?.trim()
  return token || null
}

function isMissingApiTokensTableError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false
  const rec = err as { code?: unknown; cause?: unknown }
  if (rec.code === "42P01") return true
  if (rec.cause && typeof rec.cause === "object") {
    return (rec.cause as { code?: unknown }).code === "42P01"
  }
  return false
}

async function safeVerifyDatabaseToken(rawToken: string) {
  try {
    return await verifyDatabaseApiToken(rawToken)
  } catch (err) {
    if (isMissingApiTokensTableError(err)) {
      return { status: "invalid" as const }
    }
    throw err
  }
}

async function safeCountActiveDbTokens(): Promise<number> {
  try {
    return await countActiveApiTokens()
  } catch (err) {
    if (isMissingApiTokensTableError(err)) {
      return 0
    }
    throw err
  }
}

export async function authenticateManagementToken(
  request: Request,
  requiredScope?: AgentScope,
): Promise<{ ok: true; auth: AgentAuthContext } | { ok: false; response: Response }> {
  const envToken = getManagementApiToken()
  const provided = extractAgentBearerToken(request)

  if (envToken && provided && safeEqual(provided, envToken)) {
    return {
      ok: true,
      auth: {
        source: "env",
        scopes: ["*"],
      },
    }
  }

  let expiredToken = false
  if (provided) {
    const dbCheck = await safeVerifyDatabaseToken(provided)
    if (dbCheck.status === "valid") {
      if (requiredScope && !hasTokenScope(dbCheck.token.scopes, requiredScope)) {
        return {
          ok: false,
          response: jsonError(
            403,
            `Forbidden: API token lacks required scope "${requiredScope}".`,
            {
              requiredScope,
            },
          ),
        }
      }
      return {
        ok: true,
        auth: {
          source: "db",
          tokenId: dbCheck.token.id,
          tokenName: dbCheck.token.name,
          scopes: dbCheck.token.scopes,
        },
      }
    }
    if (dbCheck.status === "expired") {
      expiredToken = true
    }
  }

  if (expiredToken) {
    return { ok: false, response: jsonError(401, "API token has expired.") }
  }

  if (!envToken) {
    const activeCount = await safeCountActiveDbTokens()
    if (activeCount === 0) {
      return {
        ok: false,
        response: jsonError(
          503,
          "Management API is disabled (create an API token in /dash/tokens or set MANAGEMENT_API_TOKEN).",
        ),
      }
    }
  }

  return { ok: false, response: jsonError(401, "Unauthorized") }
}

export async function requireManagementToken(
  request: Request,
  requiredScope?: AgentScope,
): Promise<Response | null> {
  const result = await authenticateManagementToken(request, requiredScope)
  return result.ok ? null : result.response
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
