import { getFacebookConfig } from "./config"
import type { PosseResult } from "./types"

const GRAPH = "https://graph.facebook.com/v21.0"

export async function checkFacebook(): Promise<PosseResult> {
  const cfg = getFacebookConfig()
  if (!cfg) {
    return { channel: "facebook", ok: false, skipped: true, message: "Not configured" }
  }

  const url = new URL(`${GRAPH}/${cfg.pageId}`)
  url.searchParams.set("fields", "id,name")
  url.searchParams.set("access_token", cfg.pageToken)

  const res = await fetch(url)
  const text = await res.text()
  if (!res.ok) {
    return {
      channel: "facebook",
      ok: false,
      message: `Credential check failed (${res.status}): ${truncate(text)}`,
    }
  }

  let json: { id?: string; name?: string } = {}
  try {
    json = JSON.parse(text) as { id?: string; name?: string }
  } catch {
    /* ignore */
  }

  return {
    channel: "facebook",
    ok: true,
    message: json.name ? `Page: ${json.name}` : "Page token valid",
    externalId: json.id,
  }
}

export async function postToFacebook(text: string): Promise<PosseResult> {
  const cfg = getFacebookConfig()
  if (!cfg) {
    return { channel: "facebook", ok: false, skipped: true, message: "Not configured" }
  }

  const url = new URL(`${GRAPH}/${cfg.pageId}/feed`)
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      message: text,
      access_token: cfg.pageToken,
    }),
  })

  const bodyText = await res.text()
  if (!res.ok) {
    return {
      channel: "facebook",
      ok: false,
      message: `Post failed (${res.status}): ${truncate(bodyText)}`,
    }
  }

  let json: { id?: string } = {}
  try {
    json = JSON.parse(bodyText) as { id?: string }
  } catch {
    /* ignore */
  }

  return {
    channel: "facebook",
    ok: true,
    message: "Posted",
    externalId: json.id,
  }
}

function truncate(s: string, n = 180): string {
  const t = s.replace(/\s+/g, " ").trim()
  return t.length > n ? `${t.slice(0, n)}…` : t
}
