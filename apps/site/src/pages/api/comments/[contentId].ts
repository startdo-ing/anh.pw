import type { APIRoute } from "astro"
import { createComment, getApprovedComments } from "../../../lib/models/comments"
import { getPublishedBySlug } from "../../../lib/models/content"
import { notifyNewComment } from "../../../lib/telegram/bot"

export const GET: APIRoute = async ({ params }) => {
  const contentId = params.contentId ?? ""
  const comments = await getApprovedComments(contentId)
  return Response.json(comments)
}

export const POST: APIRoute = async ({ request, params, locals }) => {
  const contentId = params.contentId ?? ""
  const readerAuth = locals.readerAuth

  if (!readerAuth) {
    return Response.json({ error: "Authentication required" }, { status: 401 })
  }

  const body = (await request.json()) as { body?: string }
  const commentBody = body.body?.trim()

  if (!commentBody || commentBody.length < 2 || commentBody.length > 2000) {
    return Response.json({ error: "Comment must be 2–2000 characters." }, { status: 400 })
  }

  const { comment, autoApproved } = await createComment({
    contentItemId: contentId,
    commentorSub: readerAuth.sub,
    displayName: readerAuth.displayName,
    avatarUrl: readerAuth.avatarUrl,
    body: commentBody,
  })

  // Telegram notification if pending
  if (!autoApproved) {
    // Get post title for notification
    try {
      const content = await getPublishedBySlug(contentId)
      await notifyNewComment({
        commentId: comment.id,
        contentItemId: contentId,
        contentTitle: content?.title ?? "Unknown post",
        authorName: readerAuth.displayName,
        body: commentBody,
      })
    } catch (err) {
      console.error("[Comments] Telegram notify failed:", err)
    }
  }

  return Response.json({ comment, autoApproved, status: autoApproved ? "approved" : "pending" })
}
