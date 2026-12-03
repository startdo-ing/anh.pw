import type { APIRoute } from "astro"
import { jsonError } from "../../../../../lib/api/jsonResponse"
import { revokeApiToken } from "../../../../../lib/models/apiTokens"

export const POST: APIRoute = async ({ locals, params }) => {
  if (!locals.isAdmin) {
    return jsonError("Unauthorized", { status: 401 })
  }

  const id = params.id?.trim() ?? ""
  if (!id) {
    return jsonError("Token ID is required.", { status: 400 })
  }

  try {
    const token = await revokeApiToken(id)
    if (!token) {
      return jsonError("API token not found.", { status: 404 })
    }
    return Response.json({ ok: true, token })
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to revoke API token."
    return jsonError(msg, { status: 500 })
  }
}
