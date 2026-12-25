import type { APIRoute } from "astro"
import { jsonData } from "../../../../lib/api/jsonResponse"
import { intParam, unauthorized } from "../../../../lib/api/ownerApi"
import { countUnreadNotifications, listNotifications } from "../../../../lib/notify/store"

/** `?unread=1` lists only unread items; `limit` (1–100) and `offset` page through the rest. */
export const GET: APIRoute = async ({ url, locals }) => {
  if (!locals.isAdmin) return unauthorized()
  const unreadOnly = url.searchParams.get("unread") === "1"
  const limit = intParam(url.searchParams.get("limit"), { min: 1, max: 100, fallback: 20 })
  const offset = intParam(url.searchParams.get("offset"), { min: 0, max: 100_000, fallback: 0 })
  const [notifications, unreadCount] = await Promise.all([
    listNotifications({ unreadOnly, limit, offset }),
    countUnreadNotifications(),
  ])
  return jsonData({ ok: true, notifications, unreadCount })
}
