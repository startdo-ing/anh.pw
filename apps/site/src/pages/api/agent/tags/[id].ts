import type { APIRoute } from "astro"
import {
  jsonError,
  jsonOk,
  readJsonBody,
  requireConfirm,
  requireManagementToken,
} from "../../../../lib/auth/managementToken"
import { deleteTag } from "../../../../lib/models/tags"

export const DELETE: APIRoute = async ({ params, request, url }) => {
  const denied = requireManagementToken(request)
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
