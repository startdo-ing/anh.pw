import type { APIRoute } from "astro"
import {
  jsonError,
  jsonOk,
  readJsonBody,
  requireConfirm,
  requireManagementToken,
} from "../../../../../lib/auth/managementToken"
import { deleteComment } from "../../../../../lib/models/comments"

export const DELETE: APIRoute = async ({ params, request, url }) => {
  const denied = await requireManagementToken(request, "comments:write")
  if (denied) return denied

  const id = params.id?.trim() ?? ""
  if (!id) return jsonError(400, "id is required")

  const body = await readJsonBody(request)
  if (!body.ok) return body.response
  const confirmError = requireConfirm(body.data, url)
  if (confirmError) return confirmError

  await deleteComment(id)
  return jsonOk({ deleted: true, id })
}
