/**
 * STUB — owned by the proactive workstream (B).
 *
 * The "Send now" button on /notes/settings?section=brief posts here. Until the
 * daily brief exists this answers 501 with a JSON message, which the settings
 * page shows as is. Replace the body of POST with: build today's brief, call
 * `notify({ kind: "brief", … })`, return `{ ok: true, delivery }`.
 */
import type { APIRoute } from "astro"
import { jsonError } from "../../../../lib/api/jsonResponse"
import { unauthorized } from "../../../../lib/api/ownerApi"
import { createTranslator } from "../../../../lib/i18n"

export const POST: APIRoute = async ({ locals }) => {
  if (!locals.isAdmin) return unauthorized()
  const { t } = createTranslator(locals.locale)
  return jsonError(t("settings.brief.sendNowPending"), { status: 501 })
}
