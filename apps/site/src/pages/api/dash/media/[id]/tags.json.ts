import type { APIRoute } from "astro"
import { findMediaAsset } from "../../../../../lib/media/storage"
import { addMediaTag, removeMediaTag, syncMediaTags } from "../../../../../lib/models/mediaTags"

export const POST: APIRoute = async ({ locals, params, request }) => {
  if (!locals.session) {
    return Response.json({ ok: false, error: "Unauthorized" }, { status: 401 })
  }

  const id = params.id
  if (!id) {
    return Response.json({ ok: false, error: "Not found" }, { status: 404 })
  }

  const asset = await findMediaAsset(id)
  if (!asset) {
    return Response.json({ ok: false, error: "Not found" }, { status: 404 })
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return Response.json({ ok: false, error: "Invalid JSON." }, { status: 400 })
  }

  const data = body as {
    action?: string
    tag?: string
    tagNames?: string[]
  }

  try {
    let tagNames: string[]
    if (data.action === "add" && typeof data.tag === "string") {
      tagNames = await addMediaTag(id, data.tag)
    } else if (data.action === "remove" && typeof data.tag === "string") {
      tagNames = await removeMediaTag(id, data.tag)
    } else if (Array.isArray(data.tagNames)) {
      tagNames = await syncMediaTags(
        id,
        data.tagNames.filter((n): n is string => typeof n === "string"),
      )
    } else {
      return Response.json({ ok: false, error: "Provide action+tag or tagNames." }, { status: 400 })
    }

    return Response.json({ ok: true, tagNames })
  } catch (error) {
    const message = error instanceof Error ? error.message : "Tag update failed"
    return Response.json({ ok: false, error: message }, { status: 400 })
  }
}
