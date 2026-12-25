import { describe, expect, test } from "bun:test"
import { isForbiddenCrossSiteRequest, type OriginCheckInput } from "./originCheck"

function check(overrides: Partial<OriginCheckInput>): boolean {
  return isForbiddenCrossSiteRequest({
    method: "POST",
    pathname: "/api/notes",
    origin: null,
    secFetchSite: null,
    host: "anh.pw",
    appUrl: "https://anh.pw",
    ...overrides,
  })
}

describe("cross-site request guard", () => {
  test("safe methods are never blocked", () => {
    for (const method of ["GET", "HEAD", "OPTIONS", "get"]) {
      expect(check({ method, origin: "https://evil.example" })).toBe(false)
    }
  })

  test("same-origin writes pass", () => {
    expect(check({ origin: "https://anh.pw" })).toBe(false)
    expect(check({ method: "DELETE", origin: "https://anh.pw" })).toBe(false)
  })

  test("another site is blocked", () => {
    expect(check({ origin: "https://evil.example" })).toBe(true)
  })

  test("sibling subdomains are blocked even though SameSite=Lax would allow them", () => {
    expect(check({ origin: "https://assets.anh.pw" })).toBe(true)
    expect(check({ origin: "https://auth.anh.pw" })).toBe(true)
    expect(check({ origin: "https://anh.pw.evil.example" })).toBe(true)
  })

  test("a different port is a different origin", () => {
    expect(check({ origin: "https://anh.pw:8443" })).toBe(true)
  })

  test("opaque and malformed origins are blocked", () => {
    expect(check({ origin: "null" })).toBe(true)
    expect(check({ origin: "not a url" })).toBe(true)
  })

  test("the request's own host is accepted in development", () => {
    expect(
      check({ origin: "http://localhost:3512", host: "localhost:3512", appUrl: undefined }),
    ).toBe(false)
    expect(
      check({ origin: "http://anh.go", host: "anh.go", appUrl: "http://localhost:3512" }),
    ).toBe(false)
  })

  test("a forwarded host from the reverse proxy is accepted", () => {
    expect(
      check({
        origin: "https://anh.pw",
        host: "127.0.0.1:3512",
        forwardedHost: "anh.pw",
        appUrl: "",
      }),
    ).toBe(false)
  })

  test("without Origin, Sec-Fetch-Site decides", () => {
    expect(check({ secFetchSite: "same-origin" })).toBe(false)
    expect(check({ secFetchSite: "none" })).toBe(false)
    expect(check({ secFetchSite: "same-site" })).toBe(true)
    expect(check({ secFetchSite: "cross-site" })).toBe(true)
  })

  test("non-browser clients (no Origin, no Sec-Fetch-Site) are allowed", () => {
    expect(check({})).toBe(false)
  })

  test("token-authenticated endpoints are exempt", () => {
    expect(check({ pathname: "/api/agent/notes", origin: "https://tool.example" })).toBe(false)
    expect(check({ pathname: "/api/telegram/webhook", origin: "https://tool.example" })).toBe(false)
    // Lookalike prefixes are not exempt.
    expect(check({ pathname: "/api/agentx", origin: "https://tool.example" })).toBe(true)
    expect(check({ pathname: "/api/dash/tokens", origin: "https://tool.example" })).toBe(true)
  })
})
