import type { APIRoute } from "astro"
import { jsonData } from "../../../../lib/api/jsonResponse"
import {
  asObject,
  createOwnerRateLimiter,
  rateLimitResponse,
  readJsonBody,
  unauthorized,
} from "../../../../lib/api/ownerApi"
import { readIdList } from "../../../../lib/inbox/api"
import { undoInboxActions } from "../../../../lib/inbox/filing"

const limiter = createOwnerRateLimiter(30)

/**
 * Undoes one filing or delete: `{ actionIds: [...] }` as returned by the file
 * and trash routes. Runs the same undo as "Assistant activity"; 409 with the
 * reason when an undo is refused.
 */
export const POST: APIRoute = async ({ request, locals }) => {
  if (!locals.isAdmin) return unauthorized()
  const limited = rateLimitResponse(limiter)
  if (limited) return limited

  const body = await readJsonBody(request)
  if (!body.ok) return body.response
  const actionIds = readIdList(asObject(body.value).actionIds, 100)
  if (actionIds.length === 0) {
    return Response.json({ ok: false, message: "Nothing to undo." }, { status: 400 })
  }
  const outcome = await undoInboxActions(actionIds)
  if (!outcome.ok) {
    return Response.json(
      { ok: false, message: outcome.error },
      { status: 409, headers: { "Cache-Control": "private, no-store" } },
    )
  }
  return jsonData({ ok: true })
}
