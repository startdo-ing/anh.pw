import type { APIRoute } from "astro"
import { jsonError, jsonOk, requireManagementToken } from "../../../../lib/auth/managementToken"
import { getAllComments } from "../../../../lib/models/comments"

export const GET: APIRoute = async ({ request, url }) => {
  const denied = await requireManagementToken(request, "comments:read")
  if (denied) return denied

  const statusParam = url.searchParams.get("status")
  if (
    statusParam &&
    statusParam !== "pending" &&
    statusParam !== "approved" &&
    statusParam !== "spam"
  ) {
    return jsonError(400, "Invalid status. Expected pending, approved, or spam")
  }

  const comments = await getAllComments(statusParam as "pending" | "approved" | "spam" | undefined)

  return jsonOk({
    items: comments.map((comment) => ({
      id: comment.id,
      contentItemId: comment.contentItemId,
      contentSlug: comment.contentSlug ?? null,
      body: comment.body,
      status: comment.status,
      autoApproved: comment.autoApproved,
      createdAt: comment.createdAt.toISOString(),
      commentor: comment.commentor,
    })),
  })
}
