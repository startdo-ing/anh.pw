import type { APIRoute } from "astro"
import {
  jsonError,
  jsonOk,
  readJsonBody,
  requireManagementToken,
} from "../../../../../lib/auth/managementToken"
import { approveComment, rejectComment } from "../../../../../lib/models/comments"

export const POST: APIRoute = async ({ params, request }) => {
  const denied = await requireManagementToken(request, "comments:write")
  if (denied) return denied

  const id = params.id
  if (!id) return jsonError(400, "id is required")

  const body = await readJsonBody<{ action?: string }>(request)
  if (!body.ok) return body.response

  const action = body.data.action
  if (action !== "approve" && action !== "reject" && action !== "spam") {
    return jsonError(400, 'action must be "approve", "reject", or "spam"')
  }

  try {
    if (action === "approve") {
      await approveComment(id)
    } else if (action === "reject") {
      await rejectComment(id, false)
    } else {
      await rejectComment(id, true)
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "Moderation failed"
    return jsonError(400, message)
  }

  return jsonOk({ id, action })
}
