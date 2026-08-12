import type { APIRoute } from "astro"
import { FLASH_ERROR_KEY, FLASH_NOTICE_KEY } from "../../../../../lib/auth/constants"
import { flash, redirectTo } from "../../../../../lib/auth/session"
import { isLocale, LOCALES, localeLabel, type Locale } from "../../../../../lib/i18n/locale"
import { isSitePageKey, upsertSitePage } from "../../../../../lib/models/sitePages"

function readLocaleFields(form: FormData, locale: Locale) {
  return {
    title: form.get(`title[${locale}]`)?.toString().trim() ?? "",
    eyebrow: form.get(`eyebrow[${locale}]`)?.toString().trim() || null,
    lede: form.get(`lede[${locale}]`)?.toString().trim() || null,
    body: form.get(`body[${locale}]`)?.toString() ?? "",
  }
}

export const POST: APIRoute = async ({ locals, request, params }) => {
  const session = locals.session
  const key = params.key ?? ""

  if (!isSitePageKey(key)) {
    flash(session, FLASH_ERROR_KEY, "Unknown page.")
    return redirectTo("/dash/pages")
  }

  const form = await request.formData()
  const activeRaw = form.get("activeLocale")?.toString().trim() ?? ""
  const activeLocale: Locale = isLocale(activeRaw) ? activeRaw : "en"

  const editUrl = `/dash/pages/${key}/edit?locale=${activeLocale}`

  const payloads = LOCALES.map((locale) => ({
    locale,
    ...readLocaleFields(form, locale),
  }))

  const missing = payloads.find((p) => !p.title)
  if (missing) {
    flash(session, FLASH_ERROR_KEY, `Title is required for ${localeLabel(missing.locale)}.`)
    return redirectTo(editUrl)
  }

  for (const payload of payloads) {
    await upsertSitePage(key, payload.locale, {
      title: payload.title,
      eyebrow: payload.eyebrow,
      lede: payload.lede,
      body: payload.body,
    })
  }

  flash(session, FLASH_NOTICE_KEY, `/${key} saved for all locales.`)
  return redirectTo(editUrl)
}
