import type { APIRoute } from "astro"
import { FLASH_NOTICE_KEY } from "../../../../../lib/auth/constants"
import { flash, redirectTo } from "../../../../../lib/auth/session"
import { rejectComment } from "../../../../../lib/models/comments"

export const POST: APIRoute = async ({ locals, request, params }) => {
  const session = locals.session
  const id = params.id ?? ""
  await rejectComment(id, false)
  // rejectComment(id, false) puts the comment back in the pending queue.
  flash(session, FLASH_NOTICE_KEY, "Comment moved back to pending.")
  const referer = request.headers.get("referer") ?? "/dash/comments"
  return redirectTo(referer)
}
