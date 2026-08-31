import type { APIRoute } from "astro"
import { deleteMediaAsset } from "../../../../lib/media/storage"

export const POST: APIRoute = async ({ locals, request }) => {
  if (!locals.session) {
    return Response.json({ ok: false, error: "Unauthorized" }, { status: 401 })
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return Response.json({ ok: false, error: "Invalid JSON." }, { status: 400 })
  }

  const ids = Array.isArray((body as { ids?: unknown }).ids)
    ? [
        ...new Set(
          (body as { ids: unknown[] }).ids.filter(
            (id): id is string => typeof id === "string" && id.length > 0,
          ),
        ),
      ]
    : []

  if (ids.length === 0) {
    return Response.json({ ok: false, error: "No media ids provided." }, { status: 400 })
  }
  if (ids.length > 100) {
    return Response.json({ ok: false, error: "Too many ids (max 100)." }, { status: 400 })
  }

  let deleted = 0
  const failed: string[] = []
  for (const id of ids) {
    try {
      const ok = await deleteMediaAsset(id)
      if (ok) deleted++
      else failed.push(id)
    } catch {
      failed.push(id)
    }
  }

  return Response.json({ ok: failed.length === 0, deleted, failed })
}
