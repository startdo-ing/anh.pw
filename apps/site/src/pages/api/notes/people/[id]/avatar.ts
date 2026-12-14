import type { APIRoute } from "astro"
import { jsonData, jsonError } from "../../../../../lib/api/jsonResponse"
import { saveUploadWithAvatar } from "../../../../../lib/media/storage"
import {
  attachPersonAsset,
  getPersonById,
  updatePerson,
} from "../../../../../lib/models/relationships"

export const POST: APIRoute = async ({ params, request, locals }) => {
  if (!locals.isAdmin) {
    return jsonError("Unauthorized", { status: 401 })
  }

  const id = params.id ?? ""
  const person = await getPersonById(id)
  if (!person) {
    return jsonError("Person not found.", { status: 404 })
  }

  try {
    const form = await request.formData()
    const file = form.get("file")
    if (!(file instanceof File) || file.size === 0) {
      return jsonError("Choose an image file to upload.", { status: 400 })
    }
    if (file.type && !file.type.startsWith("image/")) {
      return jsonError("Profile picture must be an image.", { status: 400 })
    }

    const { asset, avatarUrl } = await saveUploadWithAvatar(file, { space: "people" })
    const [personAsset, updatedPerson] = await Promise.all([
      attachPersonAsset({
        personId: person.id,
        mediaAssetId: asset.id,
        category: "photo",
        tags: ["Photo"],
        title: file.name,
        note: "Profile photo",
      }),
      updatePerson(person.id, {
        avatarUrl,
        avatarMediaAssetId: asset.id,
      }),
    ])

    return jsonData({
      ok: true,
      person: updatedPerson,
      asset: personAsset,
      avatarUrl,
    })
  } catch (err: unknown) {
    console.error("[POST /api/notes/people/[id]/avatar] failed:", err)
    const msg = err instanceof Error ? err.message : "Failed to upload avatar."
    return jsonError(msg, { status: 500 })
  }
}
