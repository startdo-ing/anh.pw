import type { APIRoute } from "astro"
import { jsonData, jsonError } from "../../../../../lib/api/jsonResponse"
import {
  createOwnerRateLimiter,
  rateLimitResponse,
  readJsonBody,
  unauthorized,
} from "../../../../../lib/api/ownerApi"
import { isHabitUuid, sanitizeCheckinInput } from "../../../../../lib/habits/habits"
import { setHabitCheckin } from "../../../../../lib/habits/model"
import { todayKeyInNotesZone } from "../../../../../lib/notes/pulse"

const writeLimiter = createOwnerRateLimiter(120)

/**
 * Body: `{ "dateKey": "YYYY-MM-DD", "count": n }`. Sets the day's count (0
 * removes the check-in), so undo is the same call with the previous count and a
 * repeated request changes nothing. Only today and the seven days before it.
 */
export const PUT: APIRoute = async ({ params, request, locals }) => {
  if (!locals.isAdmin) return unauthorized()
  const limited = rateLimitResponse(writeLimiter)
  if (limited) return limited
  const id = params.id ?? ""
  if (!isHabitUuid(id)) return jsonError("Habit not found.", { status: 404 })
  const body = await readJsonBody(request, 1024)
  if (!body.ok) return body.response

  const todayKey = todayKeyInNotesZone()
  const input = sanitizeCheckinInput(body.value, todayKey)
  if (!input.ok) {
    return jsonError(
      input.code === "out_of_range"
        ? "Check-ins can be set for today and the last seven days."
        : "Send a dateKey (YYYY-MM-DD) and a count from 0 to 99.",
      { status: 400 },
    )
  }
  try {
    const result = await setHabitCheckin(id, input.dateKey, input.count, todayKey)
    if (!result.ok) {
      return result.code === "archived"
        ? jsonError("This habit is archived. Restore it to check in.", { status: 409 })
        : jsonError("Habit not found.", { status: 404 })
    }
    return jsonData({ ok: true, todayKey, habit: result.habit })
  } catch (error) {
    console.error("[PUT /api/notes/habits/:id/checkins] failed:", (error as Error).message)
    return jsonError("Could not save the check-in.", { status: 500 })
  }
}
