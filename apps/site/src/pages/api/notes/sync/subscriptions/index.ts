/**
 * Calendar subscriptions: list and add. Owner only.
 * The address is accepted here and never sent back: the answer carries its
 * host and a masked tail.
 */
import type { APIRoute } from "astro"
import { jsonData, jsonError } from "../../../../../lib/api/jsonResponse"
import {
  asObject,
  createOwnerRateLimiter,
  rateLimitResponse,
  readJsonBody,
  unauthorized,
} from "../../../../../lib/api/ownerApi"
import {
  createSubscription,
  getSubscription,
  listSubscriptions,
  refreshSubscription,
  SubscriptionError,
} from "../../../../../lib/sync/subscriptions"

// Adding a subscription makes the server fetch an address the owner typed.
const addLimiter = createOwnerRateLimiter(10, 60_000)

export const GET: APIRoute = async ({ locals }) => {
  if (!locals.isAdmin) return unauthorized()
  try {
    return jsonData({ ok: true, subscriptions: await listSubscriptions() })
  } catch {
    console.error("[GET /api/notes/sync/subscriptions] failed")
    return jsonError("Could not load your calendars.", { status: 500 })
  }
}

export const POST: APIRoute = async ({ request, locals }) => {
  if (!locals.isAdmin) return unauthorized()
  const limited = rateLimitResponse(addLimiter)
  if (limited) return limited
  const body = await readJsonBody(request, 8_192)
  if (!body.ok) return body.response
  const input = asObject(body.value)

  try {
    const created = await createSubscription({
      name: input.name,
      url: input.url,
      color: input.color,
      refreshMinutes: input.refreshMinutes,
    })
    // First download right away, so the owner sees at once whether the address works.
    const refresh = await refreshSubscription(created.id, { force: true })
    const subscription = (await getSubscription(created.id)) ?? created
    return jsonData({ ok: true, subscription, refresh }, 201)
  } catch (error) {
    if (error instanceof SubscriptionError) {
      return jsonError(error.message, { status: error.code === "limit" ? 409 : 400 })
    }
    // Never log the error object: it may quote the address.
    console.error("[POST /api/notes/sync/subscriptions] failed")
    return jsonError("Could not add that calendar.", { status: 500 })
  }
}
