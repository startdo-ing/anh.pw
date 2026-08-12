import { getZaloConfig, type ZaloConfig } from "./config"
import { buildCanonicalUrl } from "./text"
import type { PosseItem, PosseResult } from "./types"

/** In-process refreshed access token (Zalo access tokens expire ~1h). */
let cachedAccessToken: string | null = null
let cachedRefreshToken: string | null = null

function activeTokens(cfg: ZaloConfig): { accessToken: string; refreshToken: string } {
  return {
    accessToken: cachedAccessToken ?? cfg.accessToken,
    refreshToken: cachedRefreshToken ?? cfg.refreshToken,
  }
}

async function refreshZaloToken(cfg: ZaloConfig): Promise<string> {
  const { refreshToken } = activeTokens(cfg)
  const res = await fetch("https://oauth.zaloapp.com/v4/oa/access_token", {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      secret_key: cfg.appSecret,
    },
    body: new URLSearchParams({
      app_id: cfg.appId,
      grant_type: "refresh_token",
      refresh_token: refreshToken,
    }),
  })

  const text = await res.text()
  let json: {
    access_token?: string
    refresh_token?: string
    error?: number
    error_name?: string
    error_description?: string
  } = {}
  try {
    json = JSON.parse(text) as typeof json
  } catch {
    /* ignore */
  }

  if (!res.ok || !json.access_token) {
    throw new Error(
      `Zalo token refresh failed: ${json.error_description ?? json.error_name ?? truncate(text)}`,
    )
  }

  cachedAccessToken = json.access_token
  if (json.refresh_token) {
    cachedRefreshToken = json.refresh_token
    console.warn(
      "[POSSE] Zalo issued a new refresh_token — update POSSE_ZALO_REFRESH_TOKEN (and ACCESS_TOKEN) in env before restart.",
    )
  }
  return json.access_token
}

async function zaloFetch(
  cfg: ZaloConfig,
  url: string,
  init?: RequestInit & { jsonBody?: unknown },
): Promise<{ ok: boolean; status: number; json: unknown; text: string }> {
  const doFetch = async (accessToken: string) => {
    const headers = new Headers(init?.headers)
    headers.set("access_token", accessToken)
    if (init?.jsonBody !== undefined) {
      headers.set("Content-Type", "application/json")
    }
    const res = await fetch(url, {
      ...init,
      headers,
      body: init?.jsonBody !== undefined ? JSON.stringify(init.jsonBody) : init?.body,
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

  let { accessToken } = activeTokens(cfg)
  let res = await doFetch(accessToken)

  const errCode = (res.json as { error?: number } | null)?.error
  // -216 / -204 typically mean invalid/expired access token
  if (errCode === -216 || errCode === -204 || res.status === 401) {
    accessToken = await refreshZaloToken(cfg)
    res = await doFetch(accessToken)
  }

  return res
}

export async function checkZalo(): Promise<PosseResult> {
  const cfg = getZaloConfig()
  if (!cfg) {
    return { channel: "zalo", ok: false, skipped: true, message: "Not configured" }
  }

  try {
    const res = await zaloFetch(cfg, "https://openapi.zalo.me/v2.0/oa/getoa")
    const json = res.json as {
      error?: number
      message?: string
      data?: { name?: string; oa_id?: string | number }
    } | null

    if (!res.ok || (json?.error !== undefined && json.error !== 0)) {
      return {
        channel: "zalo",
        ok: false,
        message: `Credential check failed: ${json?.message ?? truncate(res.text)}`,
      }
    }

    const name = json?.data?.name
    return {
      channel: "zalo",
      ok: true,
      message: name ? `OA: ${name}` : "OA token valid",
      externalId: json?.data?.oa_id != null ? String(json.data.oa_id) : undefined,
    }
  } catch (err) {
    return {
      channel: "zalo",
      ok: false,
      message: err instanceof Error ? err.message : "Zalo check failed",
    }
  }
}

export async function postToZalo(item: PosseItem, text: string): Promise<PosseResult> {
  const cfg = getZaloConfig()
  if (!cfg) {
    return { channel: "zalo", ok: false, skipped: true, message: "Not configured" }
  }

  const url = buildCanonicalUrl(item)
  const description = (item.summary?.trim() || item.title).slice(0, 300)
  const bodyHtml = `<p>${escapeHtml(item.summary?.trim() || item.title)}</p><p><a href="${escapeAttr(url)}">${escapeHtml(url)}</a></p>`

  try {
    const res = await zaloFetch(cfg, "https://openapi.zalo.me/v2.0/article/create", {
      method: "POST",
      jsonBody: {
        type: "normal",
        title: item.title.slice(0, 100),
        author: "anh.pw",
        description,
        body: bodyHtml,
        cover: {
          cover_type: "photo",
          photo_url: cfg.coverUrl,
          status: "show",
        },
        status: "show",
        comment: "show",
      },
    })

    const json = res.json as {
      error?: number
      message?: string
      data?: { token?: string; id?: string }
    } | null

    if (!res.ok || (json?.error !== undefined && json.error !== 0)) {
      // Fall back: if article API rejects, still report the text we would have used
      return {
        channel: "zalo",
        ok: false,
        message: `Post failed: ${json?.message ?? truncate(res.text)} (text len ${text.length})`,
      }
    }

    return {
      channel: "zalo",
      ok: true,
      message: "Article created",
      externalId: json?.data?.token ?? json?.data?.id,
    }
  } catch (err) {
    return {
      channel: "zalo",
      ok: false,
      message: err instanceof Error ? err.message : "Zalo post failed",
    }
  }
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
}

function escapeAttr(s: string): string {
  return escapeHtml(s).replace(/'/g, "&#39;")
}

function truncate(s: string, n = 180): string {
  const t = s.replace(/\s+/g, " ").trim()
  return t.length > n ? `${t.slice(0, n)}…` : t
}
