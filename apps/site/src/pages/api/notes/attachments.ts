import type { APIRoute } from "astro"
import { jsonError } from "../../../lib/api/jsonResponse"
import { deleteMediaAsset } from "../../../lib/media/storage"
import { listMemoAttachments } from "../../../lib/models/memoAttachments"
import { parseNotesQueryParams } from "../../../lib/notes/listing"

export const GET: APIRoute = async ({ url, locals }) => {
  if (!locals.isAdmin) {
    return jsonError("Unauthorized", { status: 401 })
  }

  try {
    const { tag, space, date, onlyPinned, onlyTasks } = parseNotesQueryParams(url.searchParams)
    const result = await listMemoAttachments({ tag, space, date, onlyPinned, onlyTasks })
    return Response.json({
      ok: true,
      items: result.items,
      counts: result.counts,
      viewStats: result.viewStats,
    })
  } catch (err: unknown) {
    console.error("[GET /api/notes/attachments] failed:", err)
    const msg = err instanceof Error ? err.message : "Failed to load attachments."
    return jsonError(msg, { status: 500 })
  }
}

export const DELETE: APIRoute = async ({ request, locals }) => {
  if (!locals.isAdmin) {
    return jsonError("Unauthorized", { status: 401 })
  }

  try {
    const body = (await request.json().catch(() => null)) as { assetId?: unknown } | null
    const assetId = typeof body?.assetId === "string" ? body.assetId.trim() : ""
    if (!assetId) {
      return jsonError("Asset ID is required.", { status: 400 })
    }

    // Safety: ensure asset is actually unused before deleting from Notes Attachments
    const { items } = await listMemoAttachments()
    const target = items.find((i) => i.assetId === assetId && i.isUnused)
    if (!target) {
      return jsonError("Asset is still in use or could not be found.", { status: 409 })
    }

    const deleted = await deleteMediaAsset(assetId)
    if (!deleted) {
      return jsonError("Asset not found.", { status: 404 })
    }

    return Response.json({ ok: true })
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Failed to delete unused attachment."
    return jsonError(msg, { status: 500 })
  }
}
