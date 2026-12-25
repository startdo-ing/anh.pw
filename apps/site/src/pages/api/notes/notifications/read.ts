import type { APIRoute } from "astro"
import { jsonData, jsonError } from "../../../../lib/api/jsonResponse"
import { asObject, readJsonBody, unauthorized } from "../../../../lib/api/ownerApi"
import { countUnreadNotifications, markNotificationsRead } from "../../../../lib/notify/store"

/** Body: `{ "ids": ["…"] }` or `{ "all": true }`. */
export const POST: APIRoute = async ({ request, locals }) => {
  if (!locals.isAdmin) return unauthorized()
  const body = await readJsonBody(request)
  if (!body.ok) return body.response
  const payload = asObject(body.value)

  let changed: number
  if (payload.all === true) {
    changed = await markNotificationsRead({ all: true })
  } else if (Array.isArray(payload.ids)) {
    const ids = payload.ids.filter((id): id is string => typeof id === "string")
    changed = await markNotificationsRead({ ids })
  } else {
    return jsonError('Send { "ids": [...] } or { "all": true }.')
  }
  return jsonData({ ok: true, changed, unreadCount: await countUnreadNotifications() })
}
