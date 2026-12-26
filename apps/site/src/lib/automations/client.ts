/** Browser calls for automation rules. Every function resolves; none throws. */
import type { DryRunResult } from "./dryRun"
import type { AutomationRuleDto, AutomationRuleInput, AutomationRunDto, StarterKey } from "./model"

export type ApiResult<T> = ({ ok: true } & T) | { ok: false; error: string; status: number }

export interface RunActionState {
  id: string
  status: "applied" | "undone" | "undo_failed" | "missing"
  /** What this one change did; empty when the action log no longer has it. */
  summary: string
  undoError: string | null
}
export type RunWithActions = AutomationRunDto & { actions: RunActionState[] }

const BASE = "/api/notes/automations"

async function call<T>(url: string, method = "GET", body?: unknown): Promise<ApiResult<T>> {
  try {
    const res = await fetch(url, {
      method,
      headers: {
        Accept: "application/json",
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>
    if (!res.ok || data.ok === false) {
      const error = typeof data.message === "string" ? data.message : ""
      return { ok: false, error, status: res.status }
    }
    return { ...(data as T), ok: true }
  } catch {
    return { ok: false, error: "", status: 0 }
  }
}

const ruleUrl = (id: string) => `${BASE}/${encodeURIComponent(id)}`

export function fetchRules() {
  return call<{ rules: AutomationRuleDto[] }>(BASE)
}

export function createRuleRequest(rule: AutomationRuleInput, starterKey: StarterKey | null) {
  return call<{ rule: AutomationRuleDto }>(BASE, "POST", { ...rule, starterKey })
}

export function saveRuleRequest(id: string, rule: AutomationRuleInput) {
  return call<{ rule: AutomationRuleDto }>(ruleUrl(id), "PUT", rule)
}

export function setRuleEnabledRequest(id: string, enabled: boolean) {
  return call<{ rule: AutomationRuleDto }>(ruleUrl(id), "PATCH", { enabled })
}

export function deleteRuleRequest(id: string) {
  return call<object>(ruleUrl(id), "DELETE")
}

/** Changes nothing on the server: shows which notes the rule matches and what it would do. */
export function dryRunRequest(rule: AutomationRuleInput, ruleId: string | null) {
  return call<{ result: DryRunResult }>(`${BASE}/dry-run`, "POST", { rule, ruleId })
}

export function fetchRuns(ruleId: string, limit: number, offset: number) {
  const query = new URLSearchParams({
    rule: ruleId,
    limit: String(limit),
    offset: String(offset),
  })
  return call<{ runs: RunWithActions[]; total: number }>(`${BASE}/runs?${query}`)
}

export function undoActionRequest(actionId: string) {
  return call<object>(`/api/notes/actions/${encodeURIComponent(actionId)}/undo`, "POST")
}

/** Names offered while typing. Locked Spaces are left out: rules never touch them. */
export async function fetchSuggestions(): Promise<{ spaces: string[]; properties: string[] }> {
  const [spaces, templates] = await Promise.all([
    call<{ spaces?: { name?: unknown; locked?: unknown }[] }>("/api/notes/spaces"),
    call<{ templates?: { properties?: { key?: unknown }[] }[] }>("/api/notes/templates"),
  ])
  const names = (values: unknown[]) =>
    [...new Set(values.filter((v): v is string => typeof v === "string" && v !== ""))].sort()
  return {
    spaces: spaces.ok
      ? names((spaces.spaces ?? []).filter((space) => !space.locked).map((space) => space.name))
      : [],
    properties: templates.ok
      ? names((templates.templates ?? []).flatMap((t) => (t.properties ?? []).map((p) => p.key)))
      : [],
  }
}
