import type { APIRoute } from "astro"
import { jsonData, jsonError } from "../../../../lib/api/jsonResponse"
import {
  asObject,
  createOwnerRateLimiter,
  rateLimitResponse,
  readJsonBody,
  unauthorized,
} from "../../../../lib/api/ownerApi"
import { isHabitUuid, sanitizeHabitInput } from "../../../../lib/habits/habits"
import { deleteHabit, setHabitArchived, updateHabit } from "../../../../lib/habits/model"

const writeLimiter = createOwnerRateLimiter(60)

/**
 * Body: either the whole habit (same fields as creating one), or
 * `{ "archived": true | false }` to archive or restore it.
 */
export const PUT: APIRoute = async ({ params, request, locals }) => {
  if (!locals.isAdmin) return unauthorized()
  const limited = rateLimitResponse(writeLimiter)
  if (limited) return limited
  const id = params.id ?? ""
  if (!isHabitUuid(id)) return jsonError("Habit not found.", { status: 404 })
  const body = await readJsonBody(request, 4096)
  if (!body.ok) return body.response
  const source = asObject(body.value)

  try {
    if (typeof source.archived === "boolean" && !("name" in source)) {
      const result = await setHabitArchived(id, source.archived)
      if (!result.ok) return jsonError("Habit not found.", { status: 404 })
      return jsonData({ ok: true, habit: result.habit })
    }
    const input = sanitizeHabitInput(source)
    if (!input.ok) return jsonError(`Invalid habit: ${input.code}.`, { status: 400 })
    const result = await updateHabit(id, input.value)
    if (!result.ok) {
      return result.code === "goal"
        ? jsonError("A habit can only link to a rhythm goal.", { status: 400 })
        : jsonError("Habit not found.", { status: 404 })
    }
    return jsonData({ ok: true, habit: result.habit })
  } catch (error) {
    console.error("[PUT /api/notes/habits/:id] failed:", (error as Error).message)
    return jsonError("Could not save the habit.", { status: 500 })
  }
}

/** Deletes the habit and all its check-ins. Archive instead to keep the history. */
export const DELETE: APIRoute = async ({ params, locals }) => {
  if (!locals.isAdmin) return unauthorized()
  const limited = rateLimitResponse(writeLimiter)
  if (limited) return limited
  try {
    const deleted = await deleteHabit(params.id ?? "")
    if (!deleted) return jsonError("Habit not found.", { status: 404 })
    return jsonData({ ok: true })
  } catch (error) {
    console.error("[DELETE /api/notes/habits/:id] failed:", (error as Error).message)
    return jsonError("Could not delete the habit.", { status: 500 })
  }
}
