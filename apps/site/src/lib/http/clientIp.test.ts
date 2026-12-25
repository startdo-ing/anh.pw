import { afterEach, describe, expect, test } from "bun:test"
import { getClientIp, safeClientAddress } from "./clientIp"

const ORIGINAL = process.env.TRUSTED_CLIENT_IP_HEADER

afterEach(() => {
  if (ORIGINAL === undefined) delete process.env.TRUSTED_CLIENT_IP_HEADER
  else process.env.TRUSTED_CLIENT_IP_HEADER = ORIGINAL
})

function request(headers: Record<string, string>): Request {
  return new Request("https://anh.pw/api/ai/ask", { method: "POST", headers })
}

describe("getClientIp", () => {
  test("ignores CF-Connecting-IP unless explicitly trusted", () => {
    delete process.env.TRUSTED_CLIENT_IP_HEADER
    const ip = getClientIp(
      request({ "cf-connecting-ip": "6.6.6.6", "x-forwarded-for": "203.0.113.9" }),
      "127.0.0.1",
    )
    expect(ip).toBe("203.0.113.9")
  })

  test("uses the rightmost X-Forwarded-For hop (the one our proxy wrote)", () => {
    delete process.env.TRUSTED_CLIENT_IP_HEADER
    const ip = getClientIp(request({ "x-forwarded-for": "1.2.3.4, 5.6.7.8, 203.0.113.9" }))
    expect(ip).toBe("203.0.113.9")
  })

  test("a spoofed leftmost hop cannot change the key", () => {
    delete process.env.TRUSTED_CLIENT_IP_HEADER
    const a = getClientIp(request({ "x-forwarded-for": "9.9.9.9, 203.0.113.9" }))
    const b = getClientIp(request({ "x-forwarded-for": "8.8.8.8, 203.0.113.9" }))
    expect(a).toBe(b)
  })

  test("falls back to the socket address, then 'unknown'", () => {
    delete process.env.TRUSTED_CLIENT_IP_HEADER
    expect(getClientIp(request({}), "198.51.100.7")).toBe("198.51.100.7")
    expect(getClientIp(request({}))).toBe("unknown")
    expect(getClientIp(request({ "x-forwarded-for": "not-an-ip" }), null)).toBe("unknown")
  })

  test("honours an explicitly trusted header", () => {
    process.env.TRUSTED_CLIENT_IP_HEADER = "CF-Connecting-IP"
    const ip = getClientIp(
      request({ "cf-connecting-ip": "2001:DB8::1", "x-forwarded-for": "203.0.113.9" }),
    )
    expect(ip).toBe("2001:db8::1")
  })

  test("safeClientAddress swallows adapter errors", () => {
    expect(safeClientAddress(() => "198.51.100.7")).toBe("198.51.100.7")
    expect(
      safeClientAddress(() => {
        throw new Error("clientAddress is not available")
      }),
    ).toBeNull()
  })
})
