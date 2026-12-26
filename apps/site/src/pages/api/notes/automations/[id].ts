/** One automation rule: replace it, switch it on or off, remove it. Owner only. */
import type { APIRoute } from "astro"
import { jsonData, jsonError } from "../../../../lib/api/jsonResponse"
import { asObject, readJsonBody, unauthorized } from "../../../../lib/api/ownerApi"
import { validateRuleInput } from "../../../../lib/automations/model"
import { deleteRule, setRuleEnabled, updateRule } from "../../../../lib/automations/rules"

const GONE = "That rule no longer exists."

export const PUT: APIRoute = async ({ params, request, locals }) => {
  if (!locals.isAdmin) return unauthorized()
  const body = await readJsonBody(request, 16_384)
  if (!body.ok) return body.response
  const checked = validateRuleInput(body.value)
  if (!checked.ok) return jsonError(checked.error)
  try {
    const rule = await updateRule(params.id ?? "", checked.rule)
    return rule ? jsonData({ ok: true, rule }) : jsonError(GONE, { status: 404 })
  } catch {
    console.error("[PUT /api/notes/automations/[id]] failed")
    return jsonError("Could not save the rule.", { status: 500 })
  }
}

export const PATCH: APIRoute = async ({ params, request, locals }) => {
  if (!locals.isAdmin) return unauthorized()
  const body = await readJsonBody(request, 1_024)
  if (!body.ok) return body.response
  const enabled = asObject(body.value).enabled
  if (typeof enabled !== "boolean") return jsonError("enabled must be true or false.")
  try {
    const rule = await setRuleEnabled(params.id ?? "", enabled)
    return rule ? jsonData({ ok: true, rule }) : jsonError(GONE, { status: 404 })
  } catch {
    console.error("[PATCH /api/notes/automations/[id]] failed")
    return jsonError("Could not change the rule.", { status: 500 })
  }
}

export const DELETE: APIRoute = async ({ params, locals }) => {
  if (!locals.isAdmin) return unauthorized()
  try {
    const removed = await deleteRule(params.id ?? "")
    return removed ? jsonData({ ok: true }) : jsonError(GONE, { status: 404 })
  } catch {
    console.error("[DELETE /api/notes/automations/[id]] failed")
    return jsonError("Could not remove the rule.", { status: 500 })
  }
}
