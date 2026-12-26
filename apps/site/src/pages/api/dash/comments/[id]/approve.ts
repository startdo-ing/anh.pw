import type { APIRoute } from "astro"
import { FLASH_NOTICE_KEY } from "../../../../../lib/auth/constants"
import { adminLoginUrl } from "../../../../../lib/auth/returnTo"
import { flash, redirectTo } from "../../../../../lib/auth/session"
import { approveComment } from "../../../../../lib/models/comments"

export const POST: APIRoute = async ({ locals, request, params, url }) => {
  if (!locals.isAdmin) return redirectTo(adminLoginUrl(`${url.pathname}${url.search}`))
  const session = locals.session
  const id = params.id ?? ""

  await approveComment(id)

  flash(session, FLASH_NOTICE_KEY, "Comment approved.")
  const referer = request.headers.get("referer") ?? "/dash/comments"
  return redirectTo(referer)
}
