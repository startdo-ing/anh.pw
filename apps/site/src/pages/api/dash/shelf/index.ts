import type { APIRoute } from "astro"
import { jsonError } from "../../../../lib/api/jsonResponse"
import { CACHE_NO_STORE } from "../../../../lib/http/cacheControl"
import {
  createShelfItem,
  isShelfKind,
  isShelfStatus,
  listShelfItems,
  sanitizeLinkedRefs,
} from "../../../../lib/models/shelf"
import { sanitizeHttpUrl, sanitizeLinkImageUrl } from "../../../../lib/notes/linkDetails"

export const GET: APIRoute = async ({ locals }) => {
  if (!locals.isAdmin) {
    return jsonError("Unauthorized", { status: 401 })
  }
  const items = await listShelfItems()
  return Response.json({ ok: true, items }, { headers: { "Cache-Control": CACHE_NO_STORE } })
}

export const POST: APIRoute = async ({ request, locals }) => {
  if (!locals.isAdmin) {
    return jsonError("Unauthorized", { status: 401 })
  }

  try {
    const body = (await request.json()) as Record<string, unknown>
    const title = typeof body.title === "string" ? body.title.trim() : ""
    if (!title) return jsonError("Title is required.", { status: 400 })

    if (body.kind !== undefined && !isShelfKind(body.kind)) {
      return jsonError("Invalid shelf item kind.", { status: 400 })
    }
    if (body.status !== undefined && !isShelfStatus(body.status)) {
      return jsonError("Invalid shelf item status.", { status: 400 })
    }

    const rawUrl = typeof body.url === "string" ? body.url.trim() : ""
    if (rawUrl && !sanitizeHttpUrl(rawUrl)) {
      return jsonError("URL must start with http:// or https://.", { status: 400 })
    }

    const rawCoverUrl = typeof body.coverUrl === "string" ? body.coverUrl.trim() : ""
    if (rawCoverUrl && !sanitizeLinkImageUrl(rawCoverUrl)) {
      return jsonError("Cover URL must be an http(s) URL or relative path.", { status: 400 })
    }

    const kind = isShelfKind(body.kind) ? body.kind : "book"
    const status = isShelfStatus(body.status) ? body.status : "consuming"
    const rating =
      typeof body.rating === "number" && Number.isFinite(body.rating) ? body.rating : null

    const item = await createShelfItem({
      kind,
      status,
      title,
      creator: typeof body.creator === "string" ? body.creator : null,
      url: rawUrl || null,
      coverUrl: rawCoverUrl || null,
      rating,
      takeaway: typeof body.takeaway === "string" ? body.takeaway : "",
      linkedRefs: sanitizeLinkedRefs(body.linkedRefs),
    })

    return Response.json(
      { ok: true, item },
      { status: 201, headers: { "Cache-Control": CACHE_NO_STORE } },
    )
  } catch (err) {
    console.error("[POST /api/dash/shelf] failed:", err)
    return jsonError("Failed to create shelf item.", { status: 500 })
  }
}
