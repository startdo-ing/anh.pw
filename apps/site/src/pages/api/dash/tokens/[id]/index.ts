import type { APIRoute } from "astro"
import { jsonError } from "../../../../../lib/api/jsonResponse"
import { deleteApiToken } from "../../../../../lib/models/apiTokens"

export const DELETE: APIRoute = async ({ locals, params }) => {
  if (!locals.isAdmin) {
    return jsonError("Unauthorized", { status: 401 })
  }

  const id = params.id?.trim() ?? ""
  if (!id) {
    return jsonError("Token ID is required.", { status: 400 })
  }

  try {
    const deleted = await deleteApiToken(id)
    if (!deleted) {
      return jsonError("API token not found.", { status: 404 })
    }
    return Response.json({ ok: true, deleted: true, id })
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to delete API token."
    return jsonError(msg, { status: 500 })
  }
}
