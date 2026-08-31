import type { APIRoute } from "astro"
import { hasPermission } from "../../../lib/auth/permissions"
import { CACHE_NO_STORE, CACHE_SHORT } from "../../../lib/http/cacheControl"
import { createComment, getApprovedComments } from "../../../lib/models/comments"
import { getPublishedBySlug } from "../../../lib/models/content"
import { notifyNewComment } from "../../../lib/telegram/bot"

const OWNER_AVATAR = "/images/brian-avatar.jpg"

export const GET: APIRoute = async ({ params }) => {
  const contentId = params.contentId ?? ""
  const comments = await getApprovedComments(contentId)
  return Response.json(comments, {
    headers: { "Cache-Control": CACHE_SHORT },
  })
}

export const POST: APIRoute = async ({ request, params, locals }) => {
  const contentId = params.contentId ?? ""
  const readerAuth = locals.readerAuth
  const viewer = locals.viewer
  const isOwner = viewer != null && hasPermission(viewer, "dash:view")

  if (!readerAuth && !isOwner) {
    return Response.json(
      { error: "Authentication required" },
      { status: 401, headers: { "Cache-Control": CACHE_NO_STORE } },
    )
  }

  const body = (await request.json()) as { body?: string }
  const commentBody = body.body?.trim()

  if (!commentBody || commentBody.length < 2 || commentBody.length > 2000) {
    return Response.json(
      { error: "Comment must be 2–2000 characters." },
      { status: 400, headers: { "Cache-Control": CACHE_NO_STORE } },
    )
  }

  const commentorSub = isOwner ? (viewer?.keycloakSub ?? "") : (readerAuth?.sub ?? "")
  const displayName = isOwner
    ? (viewer?.displayName ?? viewer?.email.split("@")[0] ?? "Owner")
    : (readerAuth?.displayName ?? "Reader")
  const avatarUrl = isOwner ? OWNER_AVATAR : (readerAuth?.avatarUrl ?? undefined)

  const { comment, autoApproved } = await createComment({
    contentItemId: contentId,
    commentorSub,
    displayName,
    avatarUrl,
    body: commentBody,
    asOwner: isOwner,
  })

  // Telegram notification if pending (readers only)
  if (!autoApproved) {
    try {
      const content = await getPublishedBySlug(contentId)
      await notifyNewComment({
        commentId: comment.id,
        contentItemId: contentId,
        contentTitle: content?.title ?? "Unknown post",
        authorName: displayName,
        body: commentBody,
      })
    } catch (err) {
      console.error("[Comments] Telegram notify failed:", err)
    }
  }

  return Response.json(
    { comment, autoApproved, status: autoApproved ? "approved" : "pending" },
    { headers: { "Cache-Control": CACHE_NO_STORE } },
  )
}
