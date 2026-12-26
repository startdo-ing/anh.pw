/**
 * Dry run: which notes a rule would match right now and what it would do.
 * Owner only. A POST because it carries the rule, but it changes nothing.
 * Rate-limited: it reads up to a thousand notes.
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
import { dryRunRule } from "../../../../lib/automations/dryRun"
import { validateRuleInput } from "../../../../lib/automations/model"

const dryRunLimiter = createOwnerRateLimiter(20, 60_000)

export const POST: APIRoute = async ({ request, locals }) => {
  if (!locals.isAdmin) return unauthorized()
  const limited = rateLimitResponse(dryRunLimiter)
  if (limited) return limited
  const body = await readJsonBody(request, 16_384)
  if (!body.ok) return body.response
  const input = asObject(body.value)
  const checked = validateRuleInput(input.rule)
  if (!checked.ok) return jsonError(checked.error)
  try {
    const result = await dryRunRule(checked.rule, {
      ruleId: typeof input.ruleId === "string" ? input.ruleId : null,
    })
    return jsonData({ ok: true, result })
  } catch {
    console.error("[POST /api/notes/automations/dry-run] failed")
    return jsonError("Could not run the preview.", { status: 500 })
  }
}
