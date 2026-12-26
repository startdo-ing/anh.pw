/** Automation rules: list and create. Owner only. A rule is validated data, never code. */
import type { APIRoute } from "astro"
import { jsonData, jsonError } from "../../../../lib/api/jsonResponse"
import {
  asObject,
  createOwnerRateLimiter,
  rateLimitResponse,
  readJsonBody,
  unauthorized,
} from "../../../../lib/api/ownerApi"
import { isStarterKey, validateRuleInput } from "../../../../lib/automations/model"
import { createRule, listRules, RuleLimitError } from "../../../../lib/automations/rules"

const writeLimiter = createOwnerRateLimiter(40, 60_000)

export const GET: APIRoute = async ({ locals }) => {
  if (!locals.isAdmin) return unauthorized()
  try {
    return jsonData({ ok: true, rules: await listRules() })
  } catch {
    console.error("[GET /api/notes/automations] failed")
    return jsonError("Could not load your rules.", { status: 500 })
  }
}

export const POST: APIRoute = async ({ request, locals }) => {
  if (!locals.isAdmin) return unauthorized()
  const limited = rateLimitResponse(writeLimiter)
  if (limited) return limited
  const body = await readJsonBody(request, 16_384)
  if (!body.ok) return body.response
  const input = asObject(body.value)
  const checked = validateRuleInput(input)
  if (!checked.ok) return jsonError(checked.error)
  try {
    const starterKey = isStarterKey(input.starterKey) ? input.starterKey : null
    // A starter is always added switched off: the owner looks at it first.
    const rule = await createRule(starterKey ? { ...checked.rule, enabled: false } : checked.rule, {
      starterKey,
    })
    return jsonData({ ok: true, rule }, 201)
  } catch (error) {
    if (error instanceof RuleLimitError) return jsonError(error.message, { status: 409 })
    const duplicate =
      error instanceof Error && /automation_rules_starter_key_idx/.test(error.message)
    if (duplicate) return jsonError("That starter rule was already added.", { status: 409 })
    console.error("[POST /api/notes/automations] failed")
    return jsonError("Could not save the rule.", { status: 500 })
  }
}
