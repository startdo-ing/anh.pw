import { getXConfig, type XConfig } from "./config"
import { oauth1Header } from "./oauth1"
import type { PosseResult } from "./types"

async function xRequest(
  cfg: XConfig,
  method: string,
  url: string,
  body?: unknown,
): Promise<{ ok: boolean; status: number; json: unknown; text: string }> {
  const auth = oauth1Header({
    method,
    url,
    consumerKey: cfg.apiKey,
    consumerSecret: cfg.apiSecret,
    token: cfg.accessToken,
    tokenSecret: cfg.accessTokenSecret,
  })

  const res = await fetch(url, {
    method,
    headers: {
      Authorization: auth,
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })

  const text = await res.text()
  let json: unknown = null
  try {
    json = text ? JSON.parse(text) : null
  } catch {
    json = null
  }
  return { ok: res.ok, status: res.status, json, text }
}

export async function checkX(): Promise<PosseResult> {
  const cfg = getXConfig()
  if (!cfg) {
    return { channel: "x", ok: false, skipped: true, message: "Not configured" }
  }

  const res = await xRequest(cfg, "GET", "https://api.x.com/2/users/me")
  if (!res.ok) {
    return {
      channel: "x",
      ok: false,
      message: `Credential check failed (${res.status}): ${truncate(res.text)}`,
    }
  }

  const data = res.json as { data?: { username?: string; id?: string } } | null
  const username = data?.data?.username
  return {
    channel: "x",
    ok: true,
    message: username ? `Authenticated as @${username}` : "Credentials valid",
    externalId: data?.data?.id,
  }
}

export async function postToX(text: string): Promise<PosseResult> {
  const cfg = getXConfig()
  if (!cfg) {
    return { channel: "x", ok: false, skipped: true, message: "Not configured" }
  }

  const res = await xRequest(cfg, "POST", "https://api.x.com/2/tweets", { text })
  if (!res.ok) {
    return {
      channel: "x",
      ok: false,
      message: `Post failed (${res.status}): ${truncate(res.text)}`,
    }
  }

  const data = res.json as { data?: { id?: string } } | null
  return {
    channel: "x",
    ok: true,
    message: "Posted",
    externalId: data?.data?.id,
  }
}

function truncate(s: string, n = 180): string {
  const t = s.replace(/\s+/g, " ").trim()
  return t.length > n ? `${t.slice(0, n)}…` : t
}
