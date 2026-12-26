/**
 * Downloads one calendar file from an address the owner gave.
 *
 * The address is untrusted and secret: every hop is https only and checked
 * against private networks before it is requested (`assertSafeUrl`), redirects
 * are followed by hand so each one is checked too, the body is capped while it
 * streams, and no error ever carries the address.
 */
import { assertSafeUrl } from "../unfurl"
import { isAllowedLoopbackTestUrl } from "./config"
import { ICS_MAX_BYTES } from "./ics/parse"

export const ICS_FETCH_TIMEOUT_MS = 15_000
export const ICS_MAX_REDIRECTS = 5
export const ICS_MAX_URL_LENGTH = 2_000
const USER_AGENT = "anh.pw-calendar/1.0"

export type IcsFetchErrorCode =
  | "invalid_url"
  | "unsafe_url"
  | "http"
  | "timeout"
  | "too_large"
  | "redirects"
  | "network"

export class IcsFetchError extends Error {
  readonly code: IcsFetchErrorCode
  readonly httpStatus: number | null
  constructor(code: IcsFetchErrorCode, message: string, httpStatus: number | null = null) {
    super(message)
    this.name = "IcsFetchError"
    this.code = code
    this.httpStatus = httpStatus
  }
}

export type IcsFetchResult =
  | { status: "ok"; text: string; etag: string | null; lastModified: string | null }
  | { status: "not_modified" }

export interface IcsFetchOptions {
  etag?: string | null
  lastModified?: string | null
  timeoutMs?: number
  maxBytes?: number
  /** Replaced in tests. */
  fetchImpl?: typeof fetch
  /** The private-network check; replaced in tests, where there is no DNS. */
  assertSafe?: (url: string) => Promise<URL>
}

/**
 * The address as it will be requested: `webcal://` becomes `https://`, and
 * anything that is not https, carries credentials or is too long is refused.
 * Pure: the network check happens in `assertReachableUrl`.
 */
export function normalizeSubscriptionUrl(raw: string): URL {
  const trimmed = typeof raw === "string" ? raw.trim() : ""
  if (!trimmed || trimmed.length > ICS_MAX_URL_LENGTH) {
    throw new IcsFetchError("invalid_url", "Enter the calendar's address.")
  }
  let url: URL
  try {
    url = new URL(trimmed.replace(/^webcals?:\/\//i, "https://"))
  } catch {
    throw new IcsFetchError("invalid_url", "That is not a valid address.")
  }
  if (url.username || url.password) {
    throw new IcsFetchError(
      "invalid_url",
      "Addresses with a user name or password are not allowed.",
    )
  }
  if (url.protocol !== "https:" && !isAllowedLoopbackTestUrl(url)) {
    throw new IcsFetchError("invalid_url", "The address must start with https://.")
  }
  url.hash = ""
  return url
}

async function assertReachableUrl(
  raw: string,
  assertSafe: (url: string) => Promise<URL>,
): Promise<URL> {
  const url = normalizeSubscriptionUrl(raw)
  if (isAllowedLoopbackTestUrl(url)) return url
  try {
    await assertSafe(url.toString())
  } catch {
    throw new IcsFetchError("unsafe_url", "That address cannot be reached from here.")
  }
  return url
}

async function readCapped(response: Response, maxBytes: number): Promise<string> {
  const declared = Number(response.headers.get("content-length") ?? "")
  if (Number.isFinite(declared) && declared >= maxBytes) {
    await response.body?.cancel().catch(() => {})
    throw new IcsFetchError("too_large", "The calendar file is too large.")
  }
  const reader = response.body?.getReader()
  if (!reader) {
    const buffer = await response.arrayBuffer()
    if (buffer.byteLength >= maxBytes) {
      throw new IcsFetchError("too_large", "The calendar file is too large.")
    }
    return new TextDecoder("utf-8").decode(buffer)
  }
  const decoder = new TextDecoder("utf-8")
  let text = ""
  let total = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    if (!value) continue
    total += value.byteLength
    if (total >= maxBytes) {
      await reader.cancel().catch(() => {})
      throw new IcsFetchError("too_large", "The calendar file is too large.")
    }
    text += decoder.decode(value, { stream: true })
  }
  return text + decoder.decode()
}

/** Fetches the calendar, or reports that it has not changed since the stored validators. */
export async function fetchIcs(
  rawUrl: string,
  options: IcsFetchOptions = {},
): Promise<IcsFetchResult> {
  const fetchImpl = options.fetchImpl ?? fetch
  const assertSafe = options.assertSafe ?? assertSafeUrl
  const maxBytes = options.maxBytes ?? ICS_MAX_BYTES
  const signal = AbortSignal.timeout(options.timeoutMs ?? ICS_FETCH_TIMEOUT_MS)

  const headers: Record<string, string> = {
    Accept: "text/calendar, text/plain;q=0.8, */*;q=0.5",
    "User-Agent": USER_AGENT,
  }
  if (options.etag) headers["If-None-Match"] = options.etag
  if (options.lastModified) headers["If-Modified-Since"] = options.lastModified

  try {
    let current = await assertReachableUrl(rawUrl, assertSafe)
    for (let hop = 0; hop <= ICS_MAX_REDIRECTS; hop += 1) {
      const response = await fetchImpl(current.toString(), {
        method: "GET",
        headers,
        redirect: "manual",
        signal,
        // Never send the site's cookies or a referrer to a calendar host.
        credentials: "omit",
        referrerPolicy: "no-referrer",
      })

      if (response.status === 304) {
        await response.body?.cancel().catch(() => {})
        return { status: "not_modified" }
      }
      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get("location")
        await response.body?.cancel().catch(() => {})
        if (!location)
          throw new IcsFetchError(
            "http",
            "The calendar host answered with an error.",
            response.status,
          )
        let next: string
        try {
          next = new URL(location, current).toString()
        } catch {
          throw new IcsFetchError("unsafe_url", "That address cannot be reached from here.")
        }
        // A redirect is a new address: https and the private-network check apply again.
        try {
          current = await assertReachableUrl(next, assertSafe)
        } catch {
          throw new IcsFetchError("unsafe_url", "That address cannot be reached from here.")
        }
        continue
      }
      if (!response.ok) {
        await response.body?.cancel().catch(() => {})
        throw new IcsFetchError(
          "http",
          "The calendar host answered with an error.",
          response.status,
        )
      }
      const text = await readCapped(response, maxBytes)
      return {
        status: "ok",
        text,
        etag: response.headers.get("etag")?.slice(0, 300) ?? null,
        lastModified: response.headers.get("last-modified")?.slice(0, 100) ?? null,
      }
    }
    throw new IcsFetchError("redirects", "The address redirects too many times.")
  } catch (error) {
    if (error instanceof IcsFetchError) throw error
    const name = error instanceof Error ? error.name : ""
    if (name === "TimeoutError" || name === "AbortError") {
      throw new IcsFetchError("timeout", "The calendar host took too long to answer.")
    }
    // The original message may quote the address: it is not passed on.
    throw new IcsFetchError("network", "The calendar host could not be reached.")
  }
}
