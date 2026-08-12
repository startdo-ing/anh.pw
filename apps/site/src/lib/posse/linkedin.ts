import { getLinkedInConfig } from "./config"
import type { PosseResult } from "./types"

export async function checkLinkedIn(): Promise<PosseResult> {
  const cfg = getLinkedInConfig()
  if (!cfg) {
    return { channel: "linkedin", ok: false, skipped: true, message: "Not configured" }
  }

  // Prefer OpenID userinfo when posting as a person; for orgs, probe token via /v2/userinfo or Me.
  const res = await fetch("https://api.linkedin.com/v2/userinfo", {
    headers: { Authorization: `Bearer ${cfg.accessToken}` },
  })
  const text = await res.text()

  if (res.ok) {
    let json: { name?: string; sub?: string } = {}
    try {
      json = JSON.parse(text) as { name?: string; sub?: string }
    } catch {
      /* ignore */
    }
    return {
      channel: "linkedin",
      ok: true,
      message: json.name
        ? `Authenticated as ${json.name} (author ${cfg.authorUrn})`
        : `Token valid (author ${cfg.authorUrn})`,
      externalId: json.sub,
    }
  }

  // Org-only tokens may not expose userinfo — treat 403 with configured URN as partial OK if token parses.
  if (res.status === 403 || res.status === 404) {
    return {
      channel: "linkedin",
      ok: true,
      message: `Token accepted (userinfo unavailable); will post as ${cfg.authorUrn}`,
    }
  }

  return {
    channel: "linkedin",
    ok: false,
    message: `Credential check failed (${res.status}): ${truncate(text)}`,
  }
}

export async function postToLinkedIn(text: string): Promise<PosseResult> {
  const cfg = getLinkedInConfig()
  if (!cfg) {
    return { channel: "linkedin", ok: false, skipped: true, message: "Not configured" }
  }

  const res = await fetch("https://api.linkedin.com/v2/ugcPosts", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${cfg.accessToken}`,
      "Content-Type": "application/json",
      "X-Restli-Protocol-Version": "2.0.0",
    },
    body: JSON.stringify({
      author: cfg.authorUrn,
      lifecycleState: "PUBLISHED",
      specificContent: {
        "com.linkedin.ugc.ShareContent": {
          shareCommentary: { text },
          shareMediaCategory: "NONE",
        },
      },
      visibility: {
        "com.linkedin.ugc.MemberNetworkVisibility": "PUBLIC",
      },
    }),
  })

  const bodyText = await res.text()
  if (!res.ok) {
    return {
      channel: "linkedin",
      ok: false,
      message: `Post failed (${res.status}): ${truncate(bodyText)}`,
    }
  }

  // LinkedIn returns the post URN in the `id` / `x-restli-id` header often
  const headerId = res.headers.get("x-restli-id") ?? undefined
  let jsonId: string | undefined
  try {
    const json = JSON.parse(bodyText) as { id?: string }
    jsonId = json.id
  } catch {
    /* ignore */
  }

  return {
    channel: "linkedin",
    ok: true,
    message: "Posted",
    externalId: jsonId ?? headerId,
  }
}

function truncate(s: string, n = 180): string {
  const t = s.replace(/\s+/g, " ").trim()
  return t.length > n ? `${t.slice(0, n)}…` : t
}
