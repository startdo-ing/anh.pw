import type { APIRoute } from "astro"
import { jsonError } from "../../../lib/api/jsonResponse"
import { emptyTrash } from "../../../lib/models/memos"

export const DELETE: APIRoute = async ({ locals }) => {
  if (!locals.isAdmin) {
    return jsonError("Unauthorized", { status: 401 })
  }

  try {
    const count = await emptyTrash()
    return Response.json({ ok: true, count })
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to empty Recycle Bin."
    return jsonError(msg, { status: 500 })
  }
}
