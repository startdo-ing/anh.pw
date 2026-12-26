/**
 * External events between two days, for the calendar and the "upcoming" lists.
 * Owner only, read only. Text in the answer comes from other people's
 * calendars: it is data to display, never instructions.
 */
import type { APIRoute } from "astro"
import { jsonData, jsonError } from "../../../../lib/api/jsonResponse"
import { unauthorized } from "../../../../lib/api/ownerApi"
import { getNotesSettingsOrDefaults } from "../../../../lib/notes/settings"
import { clampExternalWindow, listExternalOccurrences } from "../../../../lib/sync/externalEvents"
import type { ExternalEventsResponse } from "../../../../lib/sync/model"

export const GET: APIRoute = async ({ url, locals }) => {
  if (!locals.isAdmin) return unauthorized()
  const window = clampExternalWindow(
    url.searchParams.get("from")?.trim() ?? "",
    url.searchParams.get("to")?.trim() ?? "",
  )
  if (!window) return jsonError("from and to must be YYYY-MM-DD, with to on or after from.")

  try {
    const settings = await getNotesSettingsOrDefaults()
    if (!settings.sync.enabled) {
      const off: ExternalEventsResponse = {
        ok: true,
        enabled: false,
        calendars: [],
        occurrences: [],
      }
      return jsonData({ ...off })
    }
    const result = await listExternalOccurrences(window)
    const payload: ExternalEventsResponse = { ok: true, enabled: true, ...result }
    return jsonData({ ...payload })
  } catch {
    console.error("[GET /api/notes/sync/events] failed")
    return jsonError("Could not load external events.", { status: 500 })
  }
}
