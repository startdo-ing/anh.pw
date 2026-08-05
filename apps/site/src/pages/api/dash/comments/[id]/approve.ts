import type { APIRoute } from "astro"
import { approveComment, rejectComment } from "../../../../../lib/models/comments"
import { flash, readSession, redirectWithSession } from "../../../../../lib/auth/session"
import { FLASH_NOTICE_KEY } from "../../../../../lib/auth/constants"

export const POST: APIRoute = async ({ request, params, url }) => {
  const session = readSession(request)
  const id = params.id!

  await approveComment(id)

  flash(session, FLASH_NOTICE_KEY, "Comment approved.")
  const referer = request.headers.get("referer") ?? "/dash/comments"
  return redirectWithSession(referer, session)
}
