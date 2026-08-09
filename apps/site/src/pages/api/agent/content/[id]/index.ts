import type { APIRoute } from "astro"
import { asStringArray, isContentType, serializeContent } from "../../../../../lib/agent/serialize"
import {
  jsonError,
  jsonOk,
  readJsonBody,
  requireConfirm,
  requireManagementToken,
} from "../../../../../lib/auth/managementToken"
import { deleteContent, getContentById, updateContent } from "../../../../../lib/models/content"
import { checkSlugAvailability } from "../../../../../lib/models/slug"

export const GET: APIRoute = async ({ params, request }) => {
  const denied = requireManagementToken(request)
  if (denied) return denied

  const id = params.id
  if (!id) return jsonError(400, "id is required")

  const item = await getContentById(id)
  if (!item) return jsonError(404, "Content not found")
  return jsonOk(serializeContent(item))
}

export const PATCH: APIRoute = async ({ params, request }) => {
  const denied = requireManagementToken(request)
  if (denied) return denied

  const id = params.id
  if (!id) return jsonError(400, "id is required")

  const existing = await getContentById(id)
  if (!existing) return jsonError(404, "Content not found")

  const body = await readJsonBody<{
    title?: string
    summary?: string | null
    body?: string
    externalUrl?: string | null
    slug?: string
    type?: string
    tagNames?: unknown
  }>(request)
  if (!body.ok) return body.response

  const data = body.data
  const patch: Parameters<typeof updateContent>[1] = {}

  if (data.title !== undefined) {
    const title = data.title.trim()
    if (!title) return jsonError(400, "title cannot be empty")
    patch.title = title
  }
  if (data.summary !== undefined) {
    patch.summary = data.summary === null ? null : String(data.summary).trim() || null
  }
  if (data.body !== undefined) patch.body = String(data.body)
  if (data.externalUrl !== undefined) {
    patch.externalUrl = data.externalUrl === null ? null : String(data.externalUrl).trim() || null
  }
  if (data.type !== undefined) {
    if (!isContentType(data.type)) {
      return jsonError(
        400,
        "Invalid type. Expected one of: post, article, image, link, code, video, quote",
      )
    }
    patch.type = data.type
  }
  if (data.tagNames !== undefined) {
    const tagNames = asStringArray(data.tagNames)
    if (!tagNames) return jsonError(400, "tagNames must be an array of strings")
    patch.tagNames = tagNames
  }
  if (data.slug !== undefined) {
    const slugInput = data.slug.trim()
    const slugCheck = await checkSlugAvailability(slugInput, id)
    if (!slugCheck.ok) {
      return jsonError(409, "Slug is not available", {
        conflict: slugCheck.conflict,
        slug: slugInput,
      })
    }
    patch.slug = slugCheck.slug
  }

  const updated = await updateContent(id, patch)
  if (!updated) return jsonError(404, "Content not found")
  return jsonOk(serializeContent(updated))
}

export const DELETE: APIRoute = async ({ params, request, url }) => {
  const denied = requireManagementToken(request)
  if (denied) return denied

  const id = params.id
  if (!id) return jsonError(400, "id is required")

  const body = await readJsonBody(request)
  if (!body.ok) return body.response

  const confirmError = requireConfirm(body.data, url)
  if (confirmError) return confirmError

  const existing = await getContentById(id)
  if (!existing) return jsonError(404, "Content not found")

  await deleteContent(id)
  return jsonOk({ deleted: true, id })
}
