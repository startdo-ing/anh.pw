import type { APIRoute } from "astro"
import { jsonData, jsonError } from "../../../../lib/api/jsonResponse"
import { addDaysIso, parseIsoDateParts } from "../../../../lib/lunar/vietnameseLunar"
import {
  createScheduleItem,
  listPeople,
  listScheduleItemsWithPeople,
  type UpsertScheduleItemInput,
} from "../../../../lib/models/relationships"
import { toSaigonDateKey } from "../../../../lib/relationships/peopleHelpers"
import { projectScheduleOccurrences } from "../../../../lib/relationships/scheduleResolver"

export const GET: APIRoute = async ({ url, locals }) => {
  if (!locals.isAdmin) {
    return jsonError("Unauthorized", { status: 401 })
  }

  try {
    const todayStr = toSaigonDateKey(new Date()) ?? new Date().toISOString().slice(0, 10)
    const rawFrom = url.searchParams.get("from")?.trim() ?? ""
    const rawTo = url.searchParams.get("to")?.trim() ?? ""
    const startDateStr = parseIsoDateParts(rawFrom) ? rawFrom : todayStr
    const endDateStr = parseIsoDateParts(rawTo)
      ? rawTo
      : (addDaysIso(startDateStr, 30) ?? startDateStr)
    const includeCancelledMrs = url.searchParams.get("includeCancelled") === "1"

    const [items, peopleList] = await Promise.all([
      listScheduleItemsWithPeople(),
      listPeople({ includeArchived: false }),
    ])

    const occurrences = projectScheduleOccurrences({
      items,
      people: peopleList,
      startDateStr,
      endDateStr,
      includeCancelledMrs,
    })

    return jsonData({
      ok: true,
      from: startDateStr,
      to: endDateStr,
      items,
      occurrences,
    })
  } catch (err: unknown) {
    console.error("[GET /api/notes/schedule] failed:", err)
    return jsonError("Failed to load schedule.", { status: 500 })
  }
}

export const POST: APIRoute = async ({ request, locals }) => {
  if (!locals.isAdmin) {
    return jsonError("Unauthorized", { status: 401 })
  }

  try {
    const body = (await request.json()) as Partial<UpsertScheduleItemInput>
    if (typeof body.title !== "string" || !body.title.trim()) {
      return jsonError("Title is required.")
    }
    if (typeof body.dateStr !== "string" || !parseIsoDateParts(body.dateStr)) {
      return jsonError("A valid YYYY-MM-DD dateStr is required.")
    }

    const item = await createScheduleItem({
      kind: body.kind ?? "mr",
      title: body.title,
      color: body.color,
      mrStatus: body.mrStatus,
      dateStr: body.dateStr,
      endDateStr: body.endDateStr,
      startTime: body.startTime,
      endTime: body.endTime,
      recurrence: body.recurrence,
      lunarMonth: body.lunarMonth,
      lunarDay: body.lunarDay,
      originYear: body.originYear,
      location: body.location,
      agenda: body.agenda,
      outcome: body.outcome,
      outcomeMemoId: body.outcomeMemoId,
      reminderDays: body.reminderDays,
      personIds: body.personIds,
      followUpTaskMarkdown: body.followUpTaskMarkdown,
      followUpDueDate: body.followUpDueDate,
      touchAttendees: body.touchAttendees,
    })

    return jsonData({ ok: true, item }, 201)
  } catch (err: unknown) {
    console.error("[POST /api/notes/schedule] failed:", err)
    if (err instanceof SyntaxError) return jsonError("Invalid JSON body.", { status: 400 })
    const msg = err instanceof Error ? err.message : "Failed to create schedule item."
    return jsonError(msg, { status: 400 })
  }
}
