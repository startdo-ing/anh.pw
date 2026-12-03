import type { APIRoute } from "astro"
import { jsonError } from "../../../../lib/api/jsonResponse"
import { AGENT_SCOPE_CATALOG } from "../../../../lib/auth/apiTokenScopes"
import { getManagementApiToken } from "../../../../lib/auth/managementToken"
import { createApiToken, listApiTokens } from "../../../../lib/models/apiTokens"

export const GET: APIRoute = async ({ locals }) => {
  if (!locals.isAdmin) {
    return jsonError("Unauthorized", { status: 401 })
  }

  try {
    const tokens = await listApiTokens()
    return Response.json({
      ok: true,
      tokens,
      envTokenConfigured: Boolean(getManagementApiToken()),
      scopesCatalog: AGENT_SCOPE_CATALOG,
    })
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to load API tokens."
    return jsonError(msg, { status: 500 })
  }
}

export const POST: APIRoute = async ({ locals, request }) => {
  if (!locals.isAdmin) {
    return jsonError("Unauthorized", { status: 401 })
  }

  let body: {
    name?: unknown
    scopes?: unknown
    expiresInDays?: unknown
  }
  try {
    body = (await request.json()) as typeof body
  } catch {
    return jsonError("Invalid JSON body.", { status: 400 })
  }

  const name = typeof body.name === "string" ? body.name.trim() : ""
  if (!name) {
    return jsonError("Token name is required.", { status: 400 })
  }

  let expiresInDays: number | null = null
  if (
    body.expiresInDays !== undefined &&
    body.expiresInDays !== null &&
    body.expiresInDays !== ""
  ) {
    const num = Number(body.expiresInDays)
    if (!Number.isFinite(num) || num <= 0 || num > 3650) {
      return jsonError("expiresInDays must be between 1 and 3650 days.", { status: 400 })
    }
    expiresInDays = Math.trunc(num)
  }

  try {
    const { token, plaintextToken } = await createApiToken({
      name,
      scopes: body.scopes,
      expiresInDays,
      createdByUserId: locals.viewer?.id ?? null,
    })

    return Response.json(
      {
        ok: true,
        token,
        plaintextToken,
      },
      { status: 201 },
    )
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to create API token."
    return jsonError(msg, { status: 400 })
  }
}
