/** "Refresh now" for one calendar subscription. Owner only, rate-limited: it fetches a URL. */
import type { APIRoute } from "astro"
import { jsonData, jsonError } from "../../../../../../lib/api/jsonResponse"
import {
  createOwnerRateLimiter,
  rateLimitResponse,
  unauthorized,
} from "../../../../../../lib/api/ownerApi"
import { getSubscription, refreshSubscription } from "../../../../../../lib/sync/subscriptions"

const refreshLimiter = createOwnerRateLimiter(20, 60_000)

export const POST: APIRoute = async ({ params, locals }) => {
  if (!locals.isAdmin) return unauthorized()
  const limited = rateLimitResponse(refreshLimiter)
  if (limited) return limited
  const id = params.id ?? ""
  const refresh = await refreshSubscription(id, { force: true })
  if (!refresh.ok && refresh.code === "not_found") {
    return jsonError("That calendar no longer exists.", { status: 404 })
  }
  return jsonData({ ok: true, refresh, subscription: await getSubscription(id) })
}
