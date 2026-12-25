import type { APIRoute } from "astro"
import { jsonData, jsonError } from "../../../../lib/api/jsonResponse"
import { unauthorized } from "../../../../lib/api/ownerApi"
import { listHabitsForDay } from "../../../../lib/habits/model"
import { todayKeyInNotesZone } from "../../../../lib/notes/pulse"
import { getNotesSettingsOrDefaults } from "../../../../lib/notes/settings"

/**
 * Today's habits for the Quick board: what is due, what is done, the streaks.
 * `enabled` is false (and the list empty) when Habits is switched off in settings.
 */
export const GET: APIRoute = async ({ locals }) => {
  if (!locals.isAdmin) return unauthorized()
  try {
    const todayKey = todayKeyInNotesZone()
    const { habits } = await getNotesSettingsOrDefaults()
    if (!habits.enabled) return jsonData({ ok: true, todayKey, enabled: false, habits: [] })
    return jsonData({ ok: true, todayKey, enabled: true, habits: await listHabitsForDay(todayKey) })
  } catch (error) {
    console.error("[GET /api/notes/habits/today] failed:", (error as Error).message)
    return jsonError("Could not load today's habits.", { status: 500 })
  }
}
