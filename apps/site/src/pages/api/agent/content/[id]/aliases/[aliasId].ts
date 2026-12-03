import type { APIRoute } from "astro"
import {
  jsonError,
  jsonOk,
  readJsonBody,
  requireConfirm,
  requireManagementToken,
} from "../../../../../../lib/auth/managementToken"
import { deleteSlugAlias } from "../../../../../../lib/models/slug"

export const DELETE: APIRoute = async ({ params, request, url }) => {
  const denied = await requireManagementToken(request, "content:write")
  if (denied) return denied

  const aliasId = params.aliasId?.trim() ?? ""
  if (!aliasId) return jsonError(400, "aliasId is required")

  const body = await readJsonBody(request)
  if (!body.ok) return body.response
  const confirmError = requireConfirm(body.data, url)
  if (confirmError) return confirmError

  await deleteSlugAlias(aliasId)
  return jsonOk({ deleted: true, id: aliasId })
}
