import type { APIRoute } from "astro"
import { jsonData, jsonError } from "../../../../lib/api/jsonResponse"
import {
  asObject,
  createOwnerRateLimiter,
  rateLimitResponse,
  readJsonBody,
  unauthorized,
} from "../../../../lib/api/ownerApi"
import {
  deletePushSubscriptionByEndpoint,
  listPushSubscriptions,
  savePushSubscription,
  validatePushSubscription,
} from "../../../../lib/notify/store"
import { getVapidConfig } from "../../../../lib/notify/webPush"

const limiter = createOwnerRateLimiter(20)

/** Devices that receive web push (push service host only, never the endpoint). */
export const GET: APIRoute = async ({ locals }) => {
  if (!locals.isAdmin) return unauthorized()
  return jsonData({ ok: true, subscriptions: await listPushSubscriptions() })
}

/** Body: a `PushSubscription.toJSON()` (`{ endpoint, keys: { p256dh, auth } }`) plus an optional `label`. */
export const POST: APIRoute = async ({ request, locals }) => {
  if (!locals.isAdmin) return unauthorized()
  const limited = rateLimitResponse(limiter)
  if (limited) return limited
  if (!getVapidConfig()) {
    return jsonError("Web push is not configured on the server.", { status: 409 })
  }

  const body = await readJsonBody(request, 8_192)
  if (!body.ok) return body.response
  const subscription = validatePushSubscription(body.value)
  if (!subscription) {
    return jsonError("That is not a push subscription from a supported browser push service.")
  }
  const id = await savePushSubscription(subscription)
  return jsonData({ ok: true, id })
}

/** Body: `{ "endpoint": "…" }`. */
export const DELETE: APIRoute = async ({ request, locals }) => {
  if (!locals.isAdmin) return unauthorized()
  const limited = rateLimitResponse(limiter)
  if (limited) return limited
  const body = await readJsonBody(request, 8_192)
  if (!body.ok) return body.response
  const endpoint = asObject(body.value).endpoint
  if (typeof endpoint !== "string" || !endpoint.trim()) {
    return jsonError("The subscription endpoint is required.")
  }
  const removed = await deletePushSubscriptionByEndpoint(endpoint.trim())
  return jsonData({ ok: true, removed })
}
