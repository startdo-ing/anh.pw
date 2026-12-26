import { describe, expect, test } from "bun:test"
import { fetchIcs, IcsFetchError, normalizeSubscriptionUrl } from "./fetchIcs"

const SECRET = "https://calendar.example.com/private/s3cr3t-token/basic.ics"
const BODY = "BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n"

/** Stands in for `assertSafeUrl`: no DNS in tests; one host plays "internal". */
const assertSafe = async (raw: string) => {
  const url = new URL(raw)
  if (url.hostname === "internal.example.com")
    throw new Error("Private network URLs are not allowed.")
  return url
}

type Call = { url: string; init: RequestInit }

function fakeFetch(respond: (url: string, call: number) => Response | Promise<Response>) {
  const calls: Call[] = []
  const impl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), init: init ?? {} })
    return respond(String(input), calls.length)
  }) as typeof fetch
  return { impl, calls }
}

async function failure(run: Promise<unknown>): Promise<IcsFetchError> {
  try {
    await run
  } catch (error) {
    if (error instanceof IcsFetchError) return error
    throw error
  }
  throw new Error("expected the fetch to fail")
}

describe("normalizeSubscriptionUrl", () => {
  test("accepts https and turns webcal into https", () => {
    expect(normalizeSubscriptionUrl(` ${SECRET} `).toString()).toBe(SECRET)
    expect(
      normalizeSubscriptionUrl("webcal://p01-caldav.icloud.com/published/2/abc").toString(),
    ).toBe("https://p01-caldav.icloud.com/published/2/abc")
    expect(normalizeSubscriptionUrl("WEBCALS://example.com/a.ics#frag").toString()).toBe(
      "https://example.com/a.ics",
    )
  })

  test("refuses http, other schemes, credentials, junk and very long addresses", () => {
    for (const bad of [
      "http://calendar.example.com/a.ics",
      "http://127.0.0.1:8080/a.ics",
      "ftp://example.com/a.ics",
      "file:///etc/passwd",
      "https://user:pass@example.com/a.ics",
      "not a url",
      "",
      `https://example.com/${"a".repeat(2_100)}`,
    ]) {
      expect(() => normalizeSubscriptionUrl(bad)).toThrow(IcsFetchError)
    }
  })
})

describe("fetchIcs", () => {
  test("returns the body and the validators, and sends no cookies", async () => {
    const { impl, calls } = fakeFetch(
      () =>
        new Response(BODY, {
          headers: { etag: '"v1"', "last-modified": "Fri, 25 Dec 2026 01:00:00 GMT" },
        }),
    )
    const result = await fetchIcs(SECRET, { fetchImpl: impl, assertSafe })
    expect(result).toEqual({
      status: "ok",
      text: BODY,
      etag: '"v1"',
      lastModified: "Fri, 25 Dec 2026 01:00:00 GMT",
    })
    expect(calls[0]?.init.redirect).toBe("manual")
    expect(calls[0]?.init.credentials).toBe("omit")
    const headers = calls[0]?.init.headers as Record<string, string>
    expect(headers["If-None-Match"]).toBeUndefined()
    expect(headers.Cookie).toBeUndefined()
  })

  test("sends the stored validators and understands 304", async () => {
    const { impl, calls } = fakeFetch(() => new Response(null, { status: 304 }))
    const result = await fetchIcs(SECRET, {
      fetchImpl: impl,
      assertSafe,
      etag: '"v1"',
      lastModified: "Fri, 25 Dec 2026 01:00:00 GMT",
    })
    expect(result).toEqual({ status: "not_modified" })
    const headers = calls[0]?.init.headers as Record<string, string>
    expect(headers["If-None-Match"]).toBe('"v1"')
    expect(headers["If-Modified-Since"]).toBe("Fri, 25 Dec 2026 01:00:00 GMT")
  })

  test("follows a redirect to a safe https address", async () => {
    const { impl, calls } = fakeFetch((url) =>
      url === SECRET
        ? new Response(null, {
            status: 302,
            headers: { location: "https://cdn.example.com/x.ics" },
          })
        : new Response(BODY),
    )
    const result = await fetchIcs(SECRET, { fetchImpl: impl, assertSafe })
    expect(result.status).toBe("ok")
    expect(calls.map((call) => call.url)).toEqual([SECRET, "https://cdn.example.com/x.ics"])
  })

  test("re-checks every redirect: an internal host or plain http is never requested", async () => {
    for (const location of [
      "https://internal.example.com/latest/meta-data",
      "http://cdn.example.com/x.ics",
      "http://169.254.169.254/latest/meta-data",
      "file:///etc/passwd",
    ]) {
      const { impl, calls } = fakeFetch(
        () => new Response(null, { status: 301, headers: { location } }),
      )
      const error = await failure(fetchIcs(SECRET, { fetchImpl: impl, assertSafe }))
      expect(error.code).toBe("unsafe_url")
      expect(calls).toHaveLength(1)
    }
  })

  test("refuses an address the network check rejects before any request", async () => {
    const { impl, calls } = fakeFetch(() => new Response(BODY))
    const error = await failure(
      fetchIcs("https://internal.example.com/a.ics", { fetchImpl: impl, assertSafe }),
    )
    expect(error.code).toBe("unsafe_url")
    expect(calls).toHaveLength(0)
  })

  test("gives up after too many redirects", async () => {
    const { impl, calls } = fakeFetch(
      (_url, call) =>
        new Response(null, { status: 302, headers: { location: `https://a.example.com/${call}` } }),
    )
    const error = await failure(fetchIcs(SECRET, { fetchImpl: impl, assertSafe }))
    expect(error.code).toBe("redirects")
    expect(calls).toHaveLength(6)
  })

  test("reports the status of an error answer", async () => {
    const { impl } = fakeFetch(() => new Response("gone", { status: 410 }))
    const error = await failure(fetchIcs(SECRET, { fetchImpl: impl, assertSafe }))
    expect(error.code).toBe("http")
    expect(error.httpStatus).toBe(410)
  })

  test("stops reading a body that is too large, declared or not", async () => {
    const declared = fakeFetch(
      () => new Response("x", { headers: { "content-length": String(6 * 1024 * 1024) } }),
    )
    expect((await failure(fetchIcs(SECRET, { fetchImpl: declared.impl, assertSafe }))).code).toBe(
      "too_large",
    )

    let pulled = 0
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled += 1
        controller.enqueue(new Uint8Array(64 * 1024))
      },
    })
    const streamed = fakeFetch(() => new Response(stream))
    const error = await failure(
      fetchIcs(SECRET, { fetchImpl: streamed.impl, assertSafe, maxBytes: 300 * 1024 }),
    )
    expect(error.code).toBe("too_large")
    // It stopped pulling soon after the cap instead of draining the stream.
    expect(pulled).toBeLessThan(12)
  })

  test("a timeout and a network failure are reported without the address", async () => {
    const slow = fakeFetch(
      (_url) =>
        new Promise<Response>((_resolve, reject) => {
          setTimeout(
            () => reject(Object.assign(new Error("timed out"), { name: "TimeoutError" })),
            5,
          )
        }),
    )
    const timeout = await failure(
      fetchIcs(SECRET, { fetchImpl: slow.impl, assertSafe, timeoutMs: 50 }),
    )
    expect(timeout.code).toBe("timeout")

    const broken = fakeFetch(() => {
      throw new Error(`connect ECONNREFUSED while fetching ${SECRET}`)
    })
    const network = await failure(fetchIcs(SECRET, { fetchImpl: broken.impl, assertSafe }))
    expect(network.code).toBe("network")
    for (const error of [timeout, network]) {
      expect(error.message).not.toContain("s3cr3t")
      expect(error.message).not.toContain("calendar.example.com")
    }
  })
})
