import type { APIRoute } from "astro"
import { jsonData, jsonError } from "../../../../../../lib/api/jsonResponse"
import {
  createOwnerRateLimiter,
  rateLimitResponse,
  unauthorized,
} from "../../../../../../lib/api/ownerApi"
import { confirmProposal } from "../../../../../../lib/assistant/proposals"

const limiter = createOwnerRateLimiter(40)

/**
 * The owner confirms a change the assistant proposed: the stored, validated
 * arguments are run through the logged operation. Resolves once; a second
 * request answers 409 with the proposal as it is.
 */
export const POST: APIRoute = async ({ params, locals }) => {
  if (!locals.isAdmin) return unauthorized()
  const limited = rateLimitResponse(limiter)
  if (limited) return limited
  const outcome = await confirmProposal(params.id ?? "")
  if (outcome.ok) return jsonData({ ok: true, proposal: outcome.proposal, action: outcome.action })
  if (outcome.code === "not_found") return jsonError(outcome.error, { status: 404 })
  return Response.json(
    { ok: false, code: outcome.code, message: outcome.error, proposal: outcome.proposal ?? null },
    { status: 409, headers: { "Cache-Control": "private, no-store" } },
  )
}
