import type { APIRoute } from "astro"
import { FLASH_ERROR_KEY, FLASH_NOTICE_KEY } from "../../../../../lib/auth/constants"
import { adminLoginUrl } from "../../../../../lib/auth/returnTo"
import { flash, redirectTo } from "../../../../../lib/auth/session"
import { deleteComment } from "../../../../../lib/models/comments"

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const FALLBACK = "/dash/comments"

/** Only ever send the owner back to a page on this site. */
function sameOriginReferer(request: Request): string {
  const referer = request.headers.get("referer")
  if (!referer) return FALLBACK
  try {
    const target = new URL(referer)
    if (target.origin !== new URL(request.url).origin) return FALLBACK
    return `${target.pathname}${target.search}`
  } catch {
    return FALLBACK
  }
}

/**
 * Permanently delete a comment. Admin-only (checked by the middleware and here) and POST-only,
 * so the cross-site request check in the middleware applies.
 */
export const POST: APIRoute = async ({ locals, request, params, url }) => {
  if (!locals.isAdmin) return redirectTo(adminLoginUrl(`${url.pathname}${url.search}`))
  const session = locals.session
  const id = params.id ?? ""
  const back = sameOriginReferer(request)

  if (!UUID.test(id)) {
    flash(session, FLASH_ERROR_KEY, "That comment does not exist.")
    return redirectTo(back)
  }

  await deleteComment(id)
  flash(session, FLASH_NOTICE_KEY, "Comment deleted.")
  return redirectTo(back)
}
