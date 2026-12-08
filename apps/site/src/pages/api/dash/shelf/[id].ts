import type { APIRoute } from "astro"
import { jsonError } from "../../../../lib/api/jsonResponse"
import { CACHE_NO_STORE } from "../../../../lib/http/cacheControl"
import {
  deleteShelfItem,
  isShelfKind,
  isShelfStatus,
  isValidUuid,
  sanitizeLinkedRefs,
  updateShelfItem,
} from "../../../../lib/models/shelf"
import { sanitizeHttpUrl, sanitizeLinkImageUrl } from "../../../../lib/notes/linkDetails"

export const PATCH: APIRoute = async ({ params, request, locals }) => {
  if (!locals.isAdmin) {
    return jsonError("Unauthorized", { status: 401 })
  }
  const { id } = params
  if (!isValidUuid(id)) return jsonError("Valid shelf item ID is required.", { status: 400 })

  try {
    const body = (await request.json()) as Record<string, unknown>
    const patch: Parameters<typeof updateShelfItem>[1] = {}

    if (body.kind !== undefined) {
      if (!isShelfKind(body.kind)) return jsonError("Invalid shelf item kind.", { status: 400 })
      patch.kind = body.kind
    }
    if (body.status !== undefined) {
      if (!isShelfStatus(body.status)) {
        return jsonError("Invalid shelf item status.", { status: 400 })
      }
      patch.status = body.status
    }
    if (body.title !== undefined) {
      if (typeof body.title !== "string" || !body.title.trim()) {
        return jsonError("Title cannot be empty.", { status: 400 })
      }
      patch.title = body.title
    }
    if (body.creator !== undefined) {
      patch.creator = typeof body.creator === "string" ? body.creator : null
    }
    if (body.url !== undefined) {
      const rawUrl = typeof body.url === "string" ? body.url.trim() : ""
      if (rawUrl && !sanitizeHttpUrl(rawUrl)) {
        return jsonError("URL must start with http:// or https://.", { status: 400 })
      }
      patch.url = rawUrl || null
    }
    if (body.coverUrl !== undefined) {
      const rawCover = typeof body.coverUrl === "string" ? body.coverUrl.trim() : ""
      if (rawCover && !sanitizeLinkImageUrl(rawCover)) {
        return jsonError("Cover URL must be an http(s) URL or relative path.", { status: 400 })
      }
      patch.coverUrl = rawCover || null
    }
    if (body.rating !== undefined) {
      patch.rating =
        typeof body.rating === "number" && Number.isFinite(body.rating) ? body.rating : null
    }
    if (typeof body.takeaway === "string") patch.takeaway = body.takeaway
    if (body.linkedRefs !== undefined) patch.linkedRefs = sanitizeLinkedRefs(body.linkedRefs)

    const updated = await updateShelfItem(id, patch)
    if (!updated) return jsonError("Shelf item not found.", { status: 404 })
    return Response.json(
      { ok: true, item: updated },
      { headers: { "Cache-Control": CACHE_NO_STORE } },
    )
  } catch (err) {
    console.error("[PATCH /api/dash/shelf/:id] failed:", err)
    return jsonError("Failed to update shelf item.", { status: 500 })
  }
}

export const DELETE: APIRoute = async ({ params, locals }) => {
  if (!locals.isAdmin) {
    return jsonError("Unauthorized", { status: 401 })
  }
  const { id } = params
  if (!isValidUuid(id)) return jsonError("Valid shelf item ID is required.", { status: 400 })

  try {
    const ok = await deleteShelfItem(id)
    if (!ok) return jsonError("Shelf item not found.", { status: 404 })
    return Response.json({ ok: true }, { headers: { "Cache-Control": CACHE_NO_STORE } })
  } catch (err) {
    console.error("[DELETE /api/dash/shelf/:id] failed:", err)
    return jsonError("Failed to delete shelf item.", { status: 500 })
  }
}
