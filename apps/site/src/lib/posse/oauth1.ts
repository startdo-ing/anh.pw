import { createHmac, randomBytes } from "node:crypto"

/** Percent-encode per RFC 3986 (OAuth 1.0a). */
function pct(value: string): string {
  return encodeURIComponent(value).replace(
    /[!'()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  )
}

/**
 * Build an OAuth 1.0a Authorization header for a request.
 * Compatible with X (Twitter) API user-context endpoints.
 */
export function oauth1Header(opts: {
  method: string
  url: string
  consumerKey: string
  consumerSecret: string
  token: string
  tokenSecret: string
  extraParams?: Record<string, string>
}): string {
  const nonce = randomBytes(16).toString("hex")
  const timestamp = Math.floor(Date.now() / 1000).toString()

  const oauthParams: Record<string, string> = {
    oauth_consumer_key: opts.consumerKey,
    oauth_nonce: nonce,
    oauth_signature_method: "HMAC-SHA1",
    oauth_timestamp: timestamp,
    oauth_token: opts.token,
    oauth_version: "1.0",
    ...opts.extraParams,
  }

  const paramString = Object.keys(oauthParams)
    .sort()
    .map((k) => `${pct(k)}=${pct(oauthParams[k] ?? "")}`)
    .join("&")

  const baseUrl = opts.url.split("?")[0] ?? opts.url
  const baseString = [opts.method.toUpperCase(), pct(baseUrl), pct(paramString)].join("&")
  const signingKey = `${pct(opts.consumerSecret)}&${pct(opts.tokenSecret)}`
  const signature = createHmac("sha1", signingKey).update(baseString).digest("base64")

  oauthParams.oauth_signature = signature

  const header = Object.keys(oauthParams)
    .sort()
    .map((k) => `${pct(k)}="${pct(oauthParams[k] ?? "")}"`)
    .join(", ")

  return `OAuth ${header}`
}
