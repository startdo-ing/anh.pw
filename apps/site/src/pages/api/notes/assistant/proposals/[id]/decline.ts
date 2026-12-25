import type { APIRoute } from "astro"
import { jsonData, jsonError } from "../../../../../../lib/api/jsonResponse"
import {
  createOwnerRateLimiter,
  rateLimitResponse,
  unauthorized,
} from "../../../../../../lib/api/ownerApi"
import { declineProposal } from "../../../../../../lib/assistant/proposals"

const limiter = createOwnerRateLimiter(40)

/** The owner declines a proposed change: nothing is written, and the assistant is told. */
export const POST: APIRoute = async ({ params, locals }) => {
  if (!locals.isAdmin) return unauthorized()
  const limited = rateLimitResponse(limiter)
  if (limited) return limited
  const outcome = await declineProposal(params.id ?? "")
  if (outcome.ok) return jsonData({ ok: true, proposal: outcome.proposal })
  if (outcome.code === "not_found") return jsonError(outcome.error, { status: 404 })
  return Response.json(
    { ok: false, code: outcome.code, message: outcome.error, proposal: outcome.proposal ?? null },
    { status: 409, headers: { "Cache-Control": "private, no-store" } },
  )
}
