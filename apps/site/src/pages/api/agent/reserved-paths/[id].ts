import type { APIRoute } from "astro"
import {
  jsonError,
  jsonOk,
  readJsonBody,
  requireConfirm,
  requireManagementToken,
} from "../../../../lib/auth/managementToken"
import { deleteReservedPath, updateReservedPath } from "../../../../lib/models/slug"

export const PATCH: APIRoute = async ({ params, request }) => {
  const denied = await requireManagementToken(request, "site:write")
  if (denied) return denied

  const id = params.id?.trim() ?? ""
  if (!id) return jsonError(400, "id is required")

  const body = await readJsonBody<{ path?: unknown; note?: unknown }>(request)
  if (!body.ok) return body.response

  const path = typeof body.data.path === "string" ? body.data.path.trim() : ""
  if (!path) return jsonError(400, "path is required")

  const note =
    body.data.note === undefined
      ? undefined
      : body.data.note === null
        ? null
        : String(body.data.note)

  const result = await updateReservedPath(id, path, note)
  if (!result.ok) {
    if (result.reason === "not_found") return jsonError(404, "Reserved path not found")
    if (result.reason === "conflict") return jsonError(409, "Reserved path already exists")
    return jsonError(400, "Invalid path format")
  }

  return jsonOk({
    id: result.path.id,
    path: result.path.path,
    note: result.path.note,
    createdAt: result.path.createdAt.toISOString(),
  })
}

export const DELETE: APIRoute = async ({ params, request, url }) => {
  const denied = await requireManagementToken(request, "site:write")
  if (denied) return denied

  const id = params.id?.trim() ?? ""
  if (!id) return jsonError(400, "id is required")

  const body = await readJsonBody(request)
  if (!body.ok) return body.response
  const confirmError = requireConfirm(body.data, url)
  if (confirmError) return confirmError

  await deleteReservedPath(id)
  return jsonOk({ deleted: true, id })
}
