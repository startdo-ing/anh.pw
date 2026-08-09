import type { APIRoute } from "astro"
import {
  jsonError,
  jsonOk,
  readJsonBody,
  requireConfirm,
  requireManagementToken,
} from "../../../../lib/auth/managementToken"
import { deleteMediaAsset, findMediaAsset } from "../../../../lib/media/storage"

export const DELETE: APIRoute = async ({ params, request, url }) => {
  const denied = requireManagementToken(request)
  if (denied) return denied

  const id = params.id
  if (!id) return jsonError(400, "id is required")

  const body = await readJsonBody(request)
  if (!body.ok) return body.response

  const confirmError = requireConfirm(body.data, url)
  if (confirmError) return confirmError

  const existing = await findMediaAsset(id)
  if (!existing) return jsonError(404, "Media not found")

  try {
    await deleteMediaAsset(id)
  } catch (error) {
    const message = error instanceof Error ? error.message : "Delete failed"
    return jsonError(500, message)
  }

  return jsonOk({ deleted: true, id })
}
