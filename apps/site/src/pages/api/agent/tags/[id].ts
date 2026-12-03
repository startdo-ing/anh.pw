import type { APIRoute } from "astro"
import {
  jsonError,
  jsonOk,
  readJsonBody,
  requireConfirm,
  requireManagementToken,
} from "../../../../lib/auth/managementToken"
import { deleteTag, updateTag } from "../../../../lib/models/tags"

export const PATCH: APIRoute = async ({ params, request }) => {
  const denied = await requireManagementToken(request, "tags:write")
  if (denied) return denied

  const id = params.id?.trim() ?? ""
  if (!id) return jsonError(400, "id is required")

  const body = await readJsonBody<{ name?: unknown }>(request)
  if (!body.ok) return body.response

  const name = typeof body.data.name === "string" ? body.data.name.trim() : ""
  if (!name) return jsonError(400, "name is required")

  const result = await updateTag(id, name)
  if (!result.ok) {
    if (result.reason === "not_found") return jsonError(404, "Tag not found")
    if (result.reason === "conflict") return jsonError(409, "Tag name or slug already exists")
    return jsonError(400, "Invalid tag name")
  }

  return jsonOk({
    id: result.tag.id,
    name: result.tag.name,
    slug: result.tag.slug,
    createdAt: result.tag.createdAt.toISOString(),
  })
}

export const DELETE: APIRoute = async ({ params, request, url }) => {
  const denied = await requireManagementToken(request, "tags:write")
  if (denied) return denied

  const id = params.id
  if (!id) return jsonError(400, "id is required")

  const body = await readJsonBody(request)
  if (!body.ok) return body.response

  const confirmError = requireConfirm(body.data, url)
  if (confirmError) return confirmError

  await deleteTag(id)
  return jsonOk({ deleted: true, id })
}
