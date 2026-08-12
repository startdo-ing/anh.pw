import type { APIRoute } from "astro"
import { CACHE_NO_STORE } from "../../../lib/http/cacheControl"
import { getCommentedPostsByCommentor, getCommentsByCommentor } from "../../../lib/models/comments"

export const GET: APIRoute = async ({ locals }) => {
  const reader = locals.readerAuth
  if (!reader) {
    return Response.json(
      { error: "Authentication required" },
      { status: 401, headers: { "Cache-Control": CACHE_NO_STORE } },
    )
  }

  const [comments, posts] = await Promise.all([
    getCommentsByCommentor(reader.sub),
    getCommentedPostsByCommentor(reader.sub),
  ])

  return Response.json(
    {
      comments: comments.map((comment) => ({
        id: comment.id,
        body: comment.body,
        status: comment.status,
        createdAt: comment.createdAt.toISOString(),
        content: comment.content,
        url: `${comment.content.url}#comment-${comment.id}`,
      })),
      posts: posts.map((post) => ({
        id: post.id,
        type: post.type,
        slug: post.slug,
        title: post.title,
        url: post.url,
        commentCount: post.commentCount,
        latestCommentedAt: post.latestCommentedAt.toISOString(),
      })),
    },
    { headers: { "Cache-Control": CACHE_NO_STORE } },
  )
}
