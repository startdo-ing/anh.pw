import type { APIRoute } from "astro"
import { FLASH_NOTICE_KEY } from "../../../../../lib/auth/constants"
import { flash, redirectTo } from "../../../../../lib/auth/session"
import { rejectComment } from "../../../../../lib/models/comments"

export const POST: APIRoute = async ({ locals, request, params }) => {
  const session = locals.session
  const id = params.id ?? ""
  await rejectComment(id, true)
  flash(session, FLASH_NOTICE_KEY, "Comment marked as spam.")
  const referer = request.headers.get("referer") ?? "/dash/comments"
  return redirectTo(referer)
}
