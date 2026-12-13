import type { APIRoute } from "astro"
import { jsonData, jsonError } from "../../../../lib/api/jsonResponse"
import {
  isJournalHorizon,
  type JournalHorizon,
  periodKeyForDate,
} from "../../../../lib/journal/periods"
import {
  deleteJournalEntry,
  getJournalPeriodWorkspace,
  listDailyJournalPeriodKeys,
  listRecentJournalEntries,
  upsertJournalEntry,
} from "../../../../lib/models/journal"
import { toSaigonDateKey } from "../../../../lib/relationships/peopleHelpers"

function resolveHorizonAndPeriod(
  rawHorizon: unknown,
  rawPeriod: unknown,
): { horizon: JournalHorizon; periodKey: string } {
  const horizon: JournalHorizon = isJournalHorizon(rawHorizon) ? rawHorizon : "day"
  const todayStr = toSaigonDateKey(new Date()) ?? new Date().toISOString().slice(0, 10)
  const fallbackKey = periodKeyForDate(horizon, todayStr) ?? todayStr
  const periodKey =
    typeof rawPeriod === "string" && rawPeriod.trim() ? rawPeriod.trim() : fallbackKey
  return { horizon, periodKey }
}

export const GET: APIRoute = async ({ url, locals }) => {
  if (!locals.isAdmin) {
    return jsonError("Unauthorized", { status: 401 })
  }

  try {
    const { horizon, periodKey } = resolveHorizonAndPeriod(
      url.searchParams.get("horizon"),
      url.searchParams.get("period"),
    )
    const [workspace, recentEntries, dailyEntryDates] = await Promise.all([
      getJournalPeriodWorkspace(horizon, periodKey),
      listRecentJournalEntries(horizon, 14),
      listDailyJournalPeriodKeys(),
    ])

    return jsonData({
      ok: true,
      workspace,
      recentEntries,
      dailyEntryDates,
    })
  } catch (err: unknown) {
    console.error("[GET /api/notes/journal] failed:", err)
    const isValidation = err instanceof Error && err.message.startsWith("Invalid journal period")
    return jsonError(isValidation ? err.message : "Failed to load journal workspace.", {
      status: isValidation ? 400 : 500,
    })
  }
}

async function handleUpsert(request: Request, isAdmin: boolean): Promise<Response> {
  if (!isAdmin) {
    return jsonError("Unauthorized", { status: 401 })
  }

  try {
    const body = (await request.json()) as {
      horizon?: unknown
      periodKey?: unknown
      headline?: unknown
      mood?: unknown
      body?: unknown
      tags?: unknown
      mentionedPersonIds?: unknown
    }
    if (!isJournalHorizon(body.horizon)) {
      return jsonError("Valid journal horizon is required.")
    }
    if (typeof body.periodKey !== "string" || !body.periodKey.trim()) {
      return jsonError("Valid periodKey is required.")
    }

    const entry = await upsertJournalEntry({
      horizon: body.horizon,
      periodKey: body.periodKey.trim(),
      headline: typeof body.headline === "string" ? body.headline : "",
      mood: typeof body.mood === "number" ? body.mood : null,
      body: typeof body.body === "string" ? body.body : "",
      tags: Array.isArray(body.tags) ? (body.tags as string[]) : [],
      mentionedPersonIds: Array.isArray(body.mentionedPersonIds)
        ? body.mentionedPersonIds.filter((id): id is string => typeof id === "string")
        : undefined,
    })

    return jsonData({ ok: true, entry })
  } catch (err: unknown) {
    console.error("[PUT /api/notes/journal] failed:", err)
    if (err instanceof SyntaxError) return jsonError("Invalid JSON body.", { status: 400 })
    const msg = err instanceof Error ? err.message : "Failed to save journal entry."
    return jsonError(msg, { status: 400 })
  }
}

export const PUT: APIRoute = async ({ request, locals }) =>
  handleUpsert(request, locals.isAdmin === true)

export const POST: APIRoute = async ({ request, locals }) =>
  handleUpsert(request, locals.isAdmin === true)

export const DELETE: APIRoute = async ({ url, locals }) => {
  if (!locals.isAdmin) {
    return jsonError("Unauthorized", { status: 401 })
  }

  try {
    const horizonParam = url.searchParams.get("horizon")
    const periodParam = url.searchParams.get("period")
    if (!isJournalHorizon(horizonParam) || !periodParam?.trim()) {
      return jsonError("Valid horizon and period are required.")
    }
    await deleteJournalEntry(horizonParam, periodParam.trim())
    return jsonData({ ok: true })
  } catch (err: unknown) {
    console.error("[DELETE /api/notes/journal] failed:", err)
    return jsonError("Failed to delete journal entry.", { status: 500 })
  }
}
