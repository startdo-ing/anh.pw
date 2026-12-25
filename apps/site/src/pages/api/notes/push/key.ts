import type { APIRoute } from "astro"
import { jsonData } from "../../../../lib/api/jsonResponse"
import { unauthorized } from "../../../../lib/api/ownerApi"
import { getVapidConfig } from "../../../../lib/notify/webPush"

/** The VAPID public key for `pushManager.subscribe`, or `configured: false`. */
export const GET: APIRoute = async ({ locals }) => {
  if (!locals.isAdmin) return unauthorized()
  const config = getVapidConfig()
  return jsonData({ ok: true, configured: config !== null, publicKey: config?.publicKey ?? null })
}
