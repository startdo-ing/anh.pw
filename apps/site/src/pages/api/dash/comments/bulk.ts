import type { APIRoute } from "astro"
import { FLASH_ERROR_KEY, FLASH_NOTICE_KEY } from "../../../../lib/auth/constants"
import { flash, redirectTo } from "../../../../lib/auth/session"
import {
  commentBulkNotice,
  commentsReturnPath,
  parseCommentBulkRequest,
} from "../../../../lib/dash/commentBulk"
import {
  approveCommentsByIds,
  deleteCommentsByIds,
  markCommentsSpamByIds,
} from "../../../../lib/dash/commentBulkStore"

/**
 * Approve, mark as spam or delete the selected comments.
 *
 * Admin-only (the middleware guards /api/dash/*) and POST-only, so the cross-site request
 * check in the middleware applies. Form fields: `action` (approve | spam | delete) and one
 * `ids` field per comment. Every id must be a UUID and a request may name at most
 * COMMENT_BULK_MAX comments. Always answers with a redirect to the comments list.
 */
export const POST: APIRoute = async ({ locals, request }) => {
  const session = locals.session
  const back = commentsReturnPath(request.headers.get("referer"), request.url)

  let form: FormData
  try {
    form = await request.formData()
  } catch {
    flash(session, FLASH_ERROR_KEY, "That request could not be read.")
    return redirectTo(back, 303)
  }

  const parsed = parseCommentBulkRequest({ action: form.get("action"), ids: form.getAll("ids") })
  if (!parsed.ok) {
    flash(session, FLASH_ERROR_KEY, parsed.error)
    return redirectTo(back, 303)
  }

  const changed =
    parsed.action === "approve"
      ? await approveCommentsByIds(parsed.ids)
      : parsed.action === "spam"
        ? await markCommentsSpamByIds(parsed.ids)
        : await deleteCommentsByIds(parsed.ids)

  flash(session, FLASH_NOTICE_KEY, commentBulkNotice(parsed.action, changed, parsed.ids.length))
  return redirectTo(back, 303)
}
