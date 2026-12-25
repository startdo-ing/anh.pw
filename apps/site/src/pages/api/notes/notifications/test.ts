import type { APIRoute } from "astro"
import { jsonData } from "../../../../lib/api/jsonResponse"
import {
  createOwnerRateLimiter,
  rateLimitResponse,
  unauthorized,
} from "../../../../lib/api/ownerApi"
import { createTranslator } from "../../../../lib/i18n"
import { notify } from "../../../../lib/notify"

const limiter = createOwnerRateLimiter(6)

/** Sends one test notification through every channel that is switched on. */
export const POST: APIRoute = async ({ locals }) => {
  if (!locals.isAdmin) return unauthorized()
  const limited = rateLimitResponse(limiter)
  if (limited) return limited

  const { t } = createTranslator(locals.locale)
  const result = await notify({
    kind: "system",
    title: t("notifications.testTitle"),
    body: t("notifications.testBody"),
    url: "/notes/settings?section=notifications",
  })
  return jsonData({ ok: result.id !== null, id: result.id, delivery: result.delivery })
}
