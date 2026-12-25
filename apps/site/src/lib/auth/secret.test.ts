import { afterEach, describe, expect, spyOn, test } from "bun:test"
import { resetSigningSecretForTests, signingKey, signValue, verifySignature } from "./secret"

const ORIGINAL_SECRET = process.env.SESSION_SECRET
const ORIGINAL_NODE_ENV = process.env.NODE_ENV

function setEnv(secret: string | undefined, nodeEnv: string | undefined) {
  if (secret === undefined) delete process.env.SESSION_SECRET
  else process.env.SESSION_SECRET = secret
  if (nodeEnv === undefined) delete process.env.NODE_ENV
  else process.env.NODE_ENV = nodeEnv
  resetSigningSecretForTests()
}

afterEach(() => {
  setEnv(ORIGINAL_SECRET, ORIGINAL_NODE_ENV)
})

describe("signing secret", () => {
  test("keys are separated per purpose", () => {
    setEnv("x".repeat(40), "production")
    expect(signingKey("session/v2").equals(signingKey("unlock/v1"))).toBe(false)
    expect(signingKey("unlock/v1").equals(signingKey("preview/v1"))).toBe(false)
    const sig = signValue("unlock/v1", "content.123")
    expect(verifySignature("unlock/v1", "content.123", sig)).toBe(true)
    expect(verifySignature("preview/v1", "content.123", sig)).toBe(false)
  })

  test("production without a secret never falls back to the well-known dev string", () => {
    const errors = spyOn(console, "error").mockImplementation(() => {})
    try {
      setEnv(undefined, "production")
      const productionSig = signValue("session/v2", "payload")
      expect(errors).toHaveBeenCalledTimes(1)

      setEnv(undefined, "development")
      const devSig = signValue("session/v2", "payload")
      expect(productionSig).not.toBe(devSig)

      // A second "boot" gets a different random key.
      setEnv(undefined, "production")
      expect(signValue("session/v2", "payload")).not.toBe(productionSig)
    } finally {
      errors.mockRestore()
    }
  })

  test("an empty or short secret in production is treated as missing", () => {
    const errors = spyOn(console, "error").mockImplementation(() => {})
    try {
      setEnv("", "production")
      const emptySig = signValue("session/v2", "payload")
      setEnv("short", "production")
      const shortSig = signValue("session/v2", "payload")
      setEnv("short", "production")
      // Random each boot, so the short secret was not used as the key.
      expect(signValue("session/v2", "payload")).not.toBe(shortSig)
      expect(emptySig).not.toBe(shortSig)
    } finally {
      errors.mockRestore()
    }
  })

  test("an unset NODE_ENV is not treated as a local runtime", () => {
    const errors = spyOn(console, "error").mockImplementation(() => {})
    try {
      setEnv(undefined, undefined)
      const first = signValue("session/v2", "payload")
      setEnv(undefined, undefined)
      expect(signValue("session/v2", "payload")).not.toBe(first)
    } finally {
      errors.mockRestore()
    }
  })

  test("a configured secret is stable across boots", () => {
    setEnv("y".repeat(48), "production")
    const first = signValue("session/v2", "payload")
    setEnv("y".repeat(48), "production")
    expect(signValue("session/v2", "payload")).toBe(first)
  })
})
