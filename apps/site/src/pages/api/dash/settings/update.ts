import type { APIRoute } from "astro"
import { FLASH_ERROR_KEY, FLASH_NOTICE_KEY } from "../../../../lib/auth/constants"
import { flash, redirectTo } from "../../../../lib/auth/session"
import { setGoogleAnalyticsInput } from "../../../../lib/models/siteSettings"

export const POST: APIRoute = async ({ locals, request }) => {
  const session = locals.session
  const form = await request.formData()
  const raw = form.get("googleAnalytics")?.toString() ?? ""

  const result = await setGoogleAnalyticsInput(raw)
  if (!result.ok) {
    flash(session, FLASH_ERROR_KEY, result.error)
    return redirectTo("/dash/settings")
  }

  if (result.tag) {
    flash(session, FLASH_NOTICE_KEY, `Google Analytics is on with ${result.tag.id}.`)
  } else {
    flash(session, FLASH_NOTICE_KEY, "Google Analytics is off.")
  }

  return redirectTo("/dash/settings")
}
