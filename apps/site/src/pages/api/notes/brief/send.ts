/**
 * `POST { kind?: "daily" | "weekly" }` → builds the brief from the owner's data
 * now, stores it and delivers it through the channels that are switched on.
 * It is an extra copy: the scheduled send of the day still happens.
 */
import type { APIRoute } from "astro"
import { jsonData, jsonError } from "../../../../lib/api/jsonResponse"
import {
  asObject,
  createOwnerRateLimiter,
  rateLimitResponse,
  readJsonBody,
  unauthorized,
} from "../../../../lib/api/ownerApi"
import { createTranslator } from "../../../../lib/i18n"
import { sendDailyBrief, sendWeeklyReview } from "../../../../lib/proactive/deliver"
import { isBriefKind } from "../../../../lib/proactive/store"

// Each send notifies every channel and may call the AI provider (which has its own limit).
const limiter = createOwnerRateLimiter(4)

export const POST: APIRoute = async ({ request, locals }) => {
  if (!locals.isAdmin) return unauthorized()
  const { t } = createTranslator(locals.locale)

  const body = await readJsonBody(request, 1024)
  if (!body.ok) return body.response
  const kind = asObject(body.value).kind ?? "daily"
  if (!isBriefKind(kind)) return jsonError("Unknown kind of brief.")

  const limited = rateLimitResponse(limiter)
  if (limited) {
    return jsonError(t("proactive.settings.sendNow.limited"), {
      status: 429,
      headers: { "Retry-After": limited.headers.get("Retry-After") ?? "60" },
    })
  }

  try {
    const result =
      kind === "weekly"
        ? await sendWeeklyReview({ trigger: "manual" })
        : await sendDailyBrief({ trigger: "manual" })
    return jsonData({
      ok: true,
      message: result.delivered
        ? t("proactive.settings.sendNow.done")
        : t("proactive.settings.sendNow.noChannel"),
      kind,
      periodKey: result.brief.periodKey,
      url: result.url,
      delivered: result.delivered,
      delivery: result.delivery,
      ai: result.ai,
    })
  } catch (error) {
    console.error("[Brief] send failed:", error)
    return jsonError(t("proactive.settings.sendNow.failed"), { status: 500 })
  }
}
