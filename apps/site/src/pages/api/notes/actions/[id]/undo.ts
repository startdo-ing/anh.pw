import type { APIRoute } from "astro"
import { jsonData, jsonError } from "../../../../../lib/api/jsonResponse"
import {
  createOwnerRateLimiter,
  rateLimitResponse,
  unauthorized,
} from "../../../../../lib/api/ownerApi"
import { getAction, toActionSummary, undoAction } from "../../../../../lib/assistant/actionLog"

const limiter = createOwnerRateLimiter(30)

/** Undoes one logged action. 409 with the reason when the undo is refused. */
export const POST: APIRoute = async ({ params, locals }) => {
  if (!locals.isAdmin) return unauthorized()
  const limited = rateLimitResponse(limiter)
  if (limited) return limited

  const id = params.id ?? ""
  const outcome = await undoAction(id)
  const action = await getAction(id)
  if (!action) return jsonError("That action does not exist.", { status: 404 })
  if (!outcome.ok) {
    return Response.json(
      { ok: false, message: outcome.error, action: toActionSummary(action) },
      { status: 409, headers: { "Cache-Control": "private, no-store" } },
    )
  }
  return jsonData({ ok: true, action: toActionSummary(action) })
}
