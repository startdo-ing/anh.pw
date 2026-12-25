import type { APIRoute } from "astro"
import { jsonData, jsonError } from "../../../../lib/api/jsonResponse"
import {
  asObject,
  createOwnerRateLimiter,
  rateLimitResponse,
  readJsonBody,
  unauthorized,
} from "../../../../lib/api/ownerApi"
import { aiErrorResponse, UUID_RE } from "../../../../lib/inbox/api"
import { getInboxMemo, suggestWithAi } from "../../../../lib/inbox/service"

// On top of the shared AI limits: stops a stuck client from looping.
const limiter = createOwnerRateLimiter(40, 5 * 60_000)

/**
 * AI suggestion for one Inbox item: `{ id }`. Needs "Allow AI to read my
 * private notes". Only suggests: nothing is written here.
 */
export const POST: APIRoute = async ({ request, locals }) => {
  if (!locals.isAdmin) return unauthorized()
  const limited = rateLimitResponse(limiter)
  if (limited) return limited

  const body = await readJsonBody(request)
  if (!body.ok) return body.response
  const id = asObject(body.value).id
  if (typeof id !== "string" || !UUID_RE.test(id)) return jsonError("An item id is required.")

  const memo = await getInboxMemo(id)
  if (!memo) return jsonError("That item is no longer in the Inbox.", { status: 404 })
  try {
    return jsonData({ ok: true, id: memo.id, suggestion: await suggestWithAi(memo) })
  } catch (error) {
    return aiErrorResponse(error)
  }
}
