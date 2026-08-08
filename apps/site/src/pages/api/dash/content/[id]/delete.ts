import type { APIRoute } from "astro"
import { FLASH_NOTICE_KEY } from "../../../../../lib/auth/constants"
import { flash, redirectTo } from "../../../../../lib/auth/session"
import { deleteContent } from "../../../../../lib/models/content"

export const POST: APIRoute = async ({ locals, request, params }) => {
  const session = locals.session
  const id = params.id ?? ""
  await deleteContent(id)
  flash(session, FLASH_NOTICE_KEY, "Post deleted.")
  return redirectTo("/dash/posts")
}
