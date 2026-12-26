import type { APIRoute } from "astro"
import { FLASH_ERROR_KEY, FLASH_NOTICE_KEY } from "../../../../lib/auth/constants"
import { adminLoginUrl } from "../../../../lib/auth/returnTo"
import { flash, redirectTo } from "../../../../lib/auth/session"
import {
  approveAllNotice,
  commentsReturnPath,
  parseApproveAllCutoff,
} from "../../../../lib/dash/commentBulk"
import { approveAllPendingComments } from "../../../../lib/dash/commentBulkStore"

/**
 * Approve every comment that is waiting for review.
 *
 * Admin-only (checked by the middleware and here) and POST-only, so the cross-site request
 * check in the middleware applies. Optional form field `before`: an ISO time, normally the
 * moment the list was rendered, so comments that arrived afterwards (which the owner has
 * not read) stay pending. At most APPROVE_ALL_MAX comments are approved per request, the
 * oldest first. Always answers with a redirect to the comments list.
 */
export const POST: APIRoute = async ({ locals, request, url }) => {
  if (!locals.isAdmin) return redirectTo(adminLoginUrl(`${url.pathname}${url.search}`))
  const session = locals.session
  const back = commentsReturnPath(request.headers.get("referer"), request.url)

  let before: FormDataEntryValue | null = null
  try {
    before = (await request.formData()).get("before")
  } catch {
    flash(session, FLASH_ERROR_KEY, "That request could not be read.")
    return redirectTo(back, 303)
  }

  const { approved, remaining } = await approveAllPendingComments(parseApproveAllCutoff(before))
  flash(session, FLASH_NOTICE_KEY, approveAllNotice(approved, remaining))
  return redirectTo(back, 303)
}
