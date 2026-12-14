import type { APIRoute } from "astro"
import { jsonData, jsonError } from "../../../../../lib/api/jsonResponse"
import { saveUpload } from "../../../../../lib/media/storage"
import {
  attachPersonAsset,
  deletePersonAsset,
  getPersonById,
  listPersonAssets,
  updatePersonAsset,
} from "../../../../../lib/models/relationships"
import {
  legacyCategoryToTag,
  normalizeAssetTags,
  type PersonAssetCategory,
} from "../../../../../lib/relationships/peopleHelpers"

function parseTagsFromFormData(form: FormData): string[] | undefined {
  const rawEntries = form.getAll("tags")
  if (rawEntries.length === 0) return undefined
  const collected: string[] = []
  for (const entry of rawEntries) {
    if (typeof entry !== "string") continue
    const trimmed = entry.trim()
    if (!trimmed) continue
    if (trimmed.startsWith("[")) {
      try {
        const parsed = JSON.parse(trimmed)
        if (Array.isArray(parsed)) {
          collected.push(...normalizeAssetTags(parsed))
          continue
        }
      } catch {
        // Fall through to comma-separated parsing
      }
    }
    collected.push(...normalizeAssetTags(trimmed))
  }
  return normalizeAssetTags(collected)
}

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
    const parsedTags = parseTagsFromFormData(form)
    const tags =
      parsedTags && parsedTags.length > 0
        ? parsedTags
        : categoryRaw
          ? [legacyCategoryToTag(categoryRaw)]
          : [file.type.startsWith("image/") ? "Photo" : "Document"]
    const category = categoryRaw ? (categoryRaw as PersonAssetCategory) : undefined
    const title = String(form.get("title") ?? "").trim() || file.name
    const note = String(form.get("note") ?? "").trim()

    const mediaAsset = await saveUpload(file, { space: "people" })
    if (!mediaAsset) return jsonError("Failed to store uploaded file.", { status: 500 })

    const asset = await attachPersonAsset({
      personId: person.id,
      mediaAssetId: mediaAsset.id,
      category,
      tags,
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

export const PATCH: APIRoute = async ({ params, request, locals }) => {
  if (!locals.isAdmin) {
    return jsonError("Unauthorized", { status: 401 })
  }
  const id = params.id ?? ""
  const person = await getPersonById(id)
  if (!person) return jsonError("Person not found.", { status: 404 })

  try {
    const body = (await request.json()) as {
      assetId?: string
      tags?: unknown
      title?: string
      note?: string
    }
    const assetId = typeof body.assetId === "string" ? body.assetId.trim() : ""
    if (!assetId) return jsonError("assetId is required.", { status: 400 })

    const updated = await updatePersonAsset(person.id, assetId, {
      ...(body.tags !== undefined ? { tags: normalizeAssetTags(body.tags) } : {}),
      ...(typeof body.title === "string" ? { title: body.title } : {}),
      ...(typeof body.note === "string" ? { note: body.note } : {}),
    })
    if (!updated) return jsonError("Contact asset not found.", { status: 404 })

    return jsonData({ ok: true, asset: updated })
  } catch (err: unknown) {
    console.error("[PATCH /api/notes/people/[id]/assets] failed:", err)
    const msg = err instanceof Error ? err.message : "Failed to update contact asset."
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
