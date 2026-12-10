import type { APIRoute } from "astro"
import { jsonError } from "../../../../../lib/api/jsonResponse"
import { parseIsoDateParts } from "../../../../../lib/lunar/vietnameseLunar"
import { getScheduleItemById } from "../../../../../lib/models/relationships"
import { buildScheduleIcs } from "../../../../../lib/relationships/scheduleResolver"
import { slugify } from "../../../../../lib/slug"

export const GET: APIRoute = async ({ params, url, locals }) => {
  if (!locals.isAdmin) {
    return jsonError("Unauthorized", { status: 401 })
  }

  try {
    const item = await getScheduleItemById(params.id ?? "")
    if (!item) {
      return jsonError("Schedule item not found.", { status: 404 })
    }
    const rawDate = url.searchParams.get("date")?.trim() ?? ""
    const occurrenceDateStr = parseIsoDateParts(rawDate) ? rawDate : item.dateStr
    const ics = buildScheduleIcs(item, occurrenceDateStr)
    const fileSlug = slugify(item.title).slice(0, 48) || item.kind

    return new Response(ics, {
      status: 200,
      headers: {
        "Content-Type": "text/calendar; charset=utf-8",
        "Content-Disposition": `attachment; filename="${item.kind}-${fileSlug}-${occurrenceDateStr}.ics"`,
        "Cache-Control": "no-store",
      },
    })
  } catch (err: unknown) {
    console.error("[GET /api/notes/schedule/[id]/ics] failed:", err)
    return jsonError("Failed to export .ics file.", { status: 500 })
  }
}
