import type { APIRoute } from "astro"
import { jsonData, jsonError } from "../../../../../lib/api/jsonResponse"
import { saveUpload } from "../../../../../lib/media/storage"
import {
  attachPersonAsset,
  deletePersonAsset,
  getPersonById,
  listPersonAssets,
} from "../../../../../lib/models/relationships"
import type { PersonAssetCategory } from "../../../../../lib/relationships/peopleHelpers"

export const GET: APIRoute = async ({ params, locals }) => {
  if (!locals.isAdmin) {
    return jsonError("Unauthorized", { status: 401 })
  }
  const id = params.id ?? ""
  const person = await getPersonById(id)
  if (!person) return jsonError("Person not found.", { status: 404 })

  const assets = await listPersonAssets(person.id)
  return jsonData({ ok: true, assets })
}

export const POST: APIRoute = async ({ params, request, locals }) => {
  if (!locals.isAdmin) {
    return jsonError("Unauthorized", { status: 401 })
  }
  const id = params.id ?? ""
  const person = await getPersonById(id)
  if (!person) return jsonError("Person not found.", { status: 404 })

  try {
    const form = await request.formData()
    const file = form.get("file")
    if (!(file instanceof File) || file.size === 0) {
      return jsonError("Choose a file to upload.", { status: 400 })
    }

    const categoryRaw = String(form.get("category") ?? "").trim()
    const category = (categoryRaw ||
      (file.type.startsWith("image/") ? "photo" : "document")) as PersonAssetCategory
    const title = String(form.get("title") ?? "").trim() || file.name
    const note = String(form.get("note") ?? "").trim()

    const mediaAsset = await saveUpload(file, { space: "people" })
    if (!mediaAsset) return jsonError("Failed to store uploaded file.", { status: 500 })

    const asset = await attachPersonAsset({
      personId: person.id,
      mediaAssetId: mediaAsset.id,
      category,
      title,
      note,
    })

    return jsonData({ ok: true, asset }, 201)
  } catch (err: unknown) {
    console.error("[POST /api/notes/people/[id]/assets] failed:", err)
    const msg = err instanceof Error ? err.message : "Failed to upload contact asset."
    return jsonError(msg, { status: 500 })
  }
}

export const DELETE: APIRoute = async ({ params, url, locals }) => {
  if (!locals.isAdmin) {
    return jsonError("Unauthorized", { status: 401 })
  }
  const id = params.id ?? ""
  const assetId = url.searchParams.get("assetId")?.trim() ?? ""
  if (!assetId) return jsonError("assetId is required.", { status: 400 })

  const ok = await deletePersonAsset(id, assetId)
  if (!ok) return jsonError("Contact asset not found.", { status: 404 })
  return jsonData({ ok: true })
}
