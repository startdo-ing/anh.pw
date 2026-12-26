/** One calendar subscription: rename, recolour, pause, show or hide, remove. Owner only. */
import type { APIRoute } from "astro"
import { jsonData, jsonError } from "../../../../../lib/api/jsonResponse"
import { asObject, readJsonBody, unauthorized } from "../../../../../lib/api/ownerApi"
import {
  deleteSubscription,
  SubscriptionError,
  updateSubscription,
} from "../../../../../lib/sync/subscriptions"

export const PATCH: APIRoute = async ({ params, request, locals }) => {
  if (!locals.isAdmin) return unauthorized()
  const body = await readJsonBody(request, 4_096)
  if (!body.ok) return body.response
  const input = asObject(body.value)
  try {
    const subscription = await updateSubscription(params.id ?? "", {
      name: input.name,
      color: input.color,
      enabled: input.enabled,
      showInCalendar: input.showInCalendar,
      refreshMinutes: input.refreshMinutes,
    })
    if (!subscription) return jsonError("That calendar no longer exists.", { status: 404 })
    return jsonData({ ok: true, subscription })
  } catch (error) {
    if (error instanceof SubscriptionError) return jsonError(error.message, { status: 400 })
    console.error("[PATCH /api/notes/sync/subscriptions/[id]] failed")
    return jsonError("Could not save that calendar.", { status: 500 })
  }
}

export const DELETE: APIRoute = async ({ params, locals }) => {
  if (!locals.isAdmin) return unauthorized()
  try {
    const removed = await deleteSubscription(params.id ?? "")
    if (!removed) return jsonError("That calendar no longer exists.", { status: 404 })
    return jsonData({ ok: true })
  } catch {
    console.error("[DELETE /api/notes/sync/subscriptions/[id]] failed")
    return jsonError("Could not remove that calendar.", { status: 500 })
  }
}
