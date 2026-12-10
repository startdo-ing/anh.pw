import type { APIRoute } from "astro"
import { jsonData, jsonError } from "../../../../lib/api/jsonResponse"
import { addDaysIso } from "../../../../lib/lunar/vietnameseLunar"
import {
  createPerson,
  listPeople,
  listScheduleItemsWithPeople,
  type UpsertPersonInput,
} from "../../../../lib/models/relationships"
import { toSaigonDateKey } from "../../../../lib/relationships/peopleHelpers"
import { projectScheduleOccurrences } from "../../../../lib/relationships/scheduleResolver"

export const GET: APIRoute = async ({ url, locals }) => {
  if (!locals.isAdmin) {
    return jsonError("Unauthorized", { status: 401 })
  }

  try {
    const includeArchived = url.searchParams.get("archived") === "1"
    const [peopleList, scheduleItems] = await Promise.all([
      listPeople({ includeArchived }),
      listScheduleItemsWithPeople(),
    ])
    const todayStr = toSaigonDateKey(new Date()) ?? new Date().toISOString().slice(0, 10)
    const endStr = addDaysIso(todayStr, 14) ?? todayStr
    const upcomingOccurrences = projectScheduleOccurrences({
      items: scheduleItems,
      people: peopleList,
      startDateStr: todayStr,
      endDateStr: endStr,
    })

    return jsonData({
      ok: true,
      people: peopleList,
      scheduleItems,
      upcomingOccurrences,
      todayDateStr: todayStr,
    })
  } catch (err: unknown) {
    console.error("[GET /api/notes/people] failed:", err)
    return jsonError("Failed to load people.", { status: 500 })
  }
}

export const POST: APIRoute = async ({ request, locals }) => {
  if (!locals.isAdmin) {
    return jsonError("Unauthorized", { status: 401 })
  }

  try {
    const body = (await request.json()) as Partial<UpsertPersonInput>
    if (typeof body.name !== "string" || !body.name.trim()) {
      return jsonError("Person name is required.")
    }
    const person = await createPerson(body as UpsertPersonInput)
    return jsonData({ ok: true, person }, 201)
  } catch (err: unknown) {
    console.error("[POST /api/notes/people] failed:", err)
    if (err instanceof SyntaxError) return jsonError("Invalid JSON body.", { status: 400 })
    const msg = err instanceof Error ? err.message : "Failed to create person."
    return jsonError(msg, { status: 400 })
  }
}
