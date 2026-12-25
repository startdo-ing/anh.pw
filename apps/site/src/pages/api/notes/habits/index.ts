import type { APIRoute } from "astro"
import { jsonData, jsonError } from "../../../../lib/api/jsonResponse"
import {
  createOwnerRateLimiter,
  rateLimitResponse,
  readJsonBody,
  unauthorized,
} from "../../../../lib/api/ownerApi"
import { sanitizeHabitInput } from "../../../../lib/habits/habits"
import { createHabit, listHabitSummaries } from "../../../../lib/habits/model"
import { todayKeyInNotesZone } from "../../../../lib/notes/pulse"

const writeLimiter = createOwnerRateLimiter(30)

/** `?archived=1` also returns archived habits (after the active ones). */
export const GET: APIRoute = async ({ url, locals }) => {
  if (!locals.isAdmin) return unauthorized()
  try {
    const todayKey = todayKeyInNotesZone()
    const habits = await listHabitSummaries({
      includeArchived: url.searchParams.get("archived") === "1",
      todayKey,
    })
    return jsonData({ ok: true, todayKey, habits })
  } catch (error) {
    console.error("[GET /api/notes/habits] failed:", (error as Error).message)
    return jsonError("Could not load habits.", { status: 500 })
  }
}

export const POST: APIRoute = async ({ request, locals }) => {
  if (!locals.isAdmin) return unauthorized()
  const limited = rateLimitResponse(writeLimiter)
  if (limited) return limited
  const body = await readJsonBody(request, 4096)
  if (!body.ok) return body.response
  const input = sanitizeHabitInput(body.value)
  if (!input.ok) return jsonError(`Invalid habit: ${input.code}.`, { status: 400 })
  try {
    const result = await createHabit(input.value)
    if (!result.ok) {
      return jsonError(
        result.code === "limit"
          ? "Too many active habits. Archive one first."
          : "A habit can only link to a rhythm goal.",
        { status: result.code === "limit" ? 409 : 400 },
      )
    }
    return jsonData({ ok: true, habit: result.habit }, 201)
  } catch (error) {
    console.error("[POST /api/notes/habits] failed:", (error as Error).message)
    return jsonError("Could not save the habit.", { status: 500 })
  }
}
