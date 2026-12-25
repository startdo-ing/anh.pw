/**
 * `GET` → when the daily brief and the weekly review fire next, the result of
 * the last delivery per channel, and whether the AI opening can be used.
 */
import type { APIRoute } from "astro"
import { jsonData } from "../../../../lib/api/jsonResponse"
import { unauthorized } from "../../../../lib/api/ownerApi"
import { getNotesSettingsStatus } from "../../../../lib/notes/settings/status"
import { getProactiveStatus } from "../../../../lib/proactive/deliver"

export const GET: APIRoute = async ({ locals }) => {
  if (!locals.isAdmin) return unauthorized()
  const server = getNotesSettingsStatus()
  const status = await getProactiveStatus({
    timezone: server.timezone,
    aiConfigured: server.aiConfigured,
  })
  return jsonData({ ok: true, status })
}
