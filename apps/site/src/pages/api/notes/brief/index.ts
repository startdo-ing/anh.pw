/**
 * Stored briefs and weekly reviews (owner only, read only).
 *
 * - `GET ?kind=daily|weekly&date=<period>` → one stored brief (`2026-12-25`, `2026-W52`), 404 when none.
 * - `GET ?kind=daily|weekly&limit=&offset=` → the history list, newest first, without the data.
 */
import type { APIRoute } from "astro"
import { jsonData, jsonError } from "../../../../lib/api/jsonResponse"
import { intParam, unauthorized } from "../../../../lib/api/ownerApi"
import {
  getBrief,
  isBriefKind,
  isBriefPeriodKey,
  listBriefHistory,
} from "../../../../lib/proactive/store"

export const GET: APIRoute = async ({ url, locals }) => {
  if (!locals.isAdmin) return unauthorized()
  const rawKind = url.searchParams.get("kind") ?? "daily"
  if (!isBriefKind(rawKind)) return jsonError("Unknown kind of brief.")

  const date = url.searchParams.get("date")
  if (date !== null) {
    if (!isBriefPeriodKey(rawKind, date)) return jsonError("That is not a valid date.")
    const brief = await getBrief(rawKind, date)
    if (!brief) return jsonError("No brief is stored for this date.", { status: 404 })
    return jsonData({ ok: true, brief })
  }

  const limit = intParam(url.searchParams.get("limit"), { min: 1, max: 100, fallback: 30 })
  const offset = intParam(url.searchParams.get("offset"), { min: 0, max: 100_000, fallback: 0 })
  const history = await listBriefHistory({ kind: rawKind, limit, offset })
  return jsonData({ ok: true, kind: rawKind, limit, offset, ...history })
}
