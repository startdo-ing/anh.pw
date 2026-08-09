import type { APIRoute } from "astro"
import { FLASH_ERROR_KEY, FLASH_NOTICE_KEY } from "../../../../../lib/auth/constants"
import { flash, redirectTo } from "../../../../../lib/auth/session"
import { isLocale } from "../../../../../lib/i18n/locale"
import { isSitePageKey, upsertSitePage } from "../../../../../lib/models/sitePages"

export const POST: APIRoute = async ({ locals, request, params }) => {
  const session = locals.session
  const key = params.key ?? ""

  if (!isSitePageKey(key)) {
    flash(session, FLASH_ERROR_KEY, "Unknown page.")
    return redirectTo("/dash/pages")
  }

  const form = await request.formData()
  const localeRaw = form.get("locale")?.toString().trim() ?? ""
  const title = form.get("title")?.toString().trim()
  const eyebrow = form.get("eyebrow")?.toString().trim() || null
  const lede = form.get("lede")?.toString().trim() || null
  const body = form.get("body")?.toString() ?? ""

  if (!isLocale(localeRaw)) {
    flash(session, FLASH_ERROR_KEY, "Invalid locale.")
    return redirectTo(`/dash/pages/${key}/edit`)
  }

  if (!title) {
    flash(session, FLASH_ERROR_KEY, "Title is required.")
    return redirectTo(`/dash/pages/${key}/edit?locale=${localeRaw}`)
  }

  await upsertSitePage(key, localeRaw, { title, eyebrow, lede, body })
  flash(session, FLASH_NOTICE_KEY, `/${key} (${localeRaw}) saved.`)
  return redirectTo(`/dash/pages/${key}/edit?locale=${localeRaw}`)
}
