import { beforeEach, describe, expect, test } from "bun:test"
import {
  clearStoredSpacePasscode,
  decodePasscodeBase64,
  encodePasscodeBase64,
  getSpaceUnlockedUntil,
  getStoredSpacePasscode,
  hasStoredSpacePasscode,
  isSpacePasscodeUnlocked,
  isValidSpacePasscode,
  lockSpacePasscodeNow,
  SPACE_PASSCODE_LENGTH,
  SPACE_PASSCODE_STORAGE_KEY,
  SPACE_UNLOCKED_UNTIL_STORAGE_KEY,
  setStoredSpacePasscode,
  unlockSpacePasscode,
  verifySpacePasscode,
} from "./spacePasscode"

function createMemoryStorage(): Storage {
  const store = new Map<string, string>()
  return {
    get length() {
      return store.size
    },
    clear() {
      store.clear()
    },
    getItem(key: string) {
      return store.get(key) ?? null
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null
    },
    removeItem(key: string) {
      store.delete(key)
    },
    setItem(key: string, value: string) {
      store.set(key, value)
    },
  }
}

describe("spacePasscode", () => {
  beforeEach(() => {
    // defineProperty rather than assignment: another test file may have left a
    // non-writable `localStorage` behind, which made plain assignment throw
    // whenever the whole suite ran in one process.
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      writable: true,
      value: createMemoryStorage(),
    })
  })

  test("encodes and decodes ASCII and UTF-8 passcodes in base64", () => {
    const samples = ["1234", "my-secret!@#", "mật khẩu 🔐"]
    for (const sample of samples) {
      const encoded = encodePasscodeBase64(sample)
      expect(encoded).not.toBe(sample)
      expect(decodePasscodeBase64(encoded)).toBe(sample)
    }
    expect(decodePasscodeBase64("%%%not-base64%%%")).toBeNull()
    expect(decodePasscodeBase64("")).toBeNull()
  })

  test("validates 4-digit numeric passcodes", () => {
    expect(SPACE_PASSCODE_LENGTH).toBe(4)
    expect(isValidSpacePasscode("0000")).toBe(true)
    expect(isValidSpacePasscode("1234")).toBe(true)
    expect(isValidSpacePasscode("123")).toBe(false)
    expect(isValidSpacePasscode("12345")).toBe(false)
    expect(isValidSpacePasscode("12a4")).toBe(false)
    expect(isValidSpacePasscode(" 123")).toBe(false)
    expect(() => setStoredSpacePasscode("")).toThrow()
    expect(() => setStoredSpacePasscode("123")).toThrow()
    expect(() => setStoredSpacePasscode("abcd")).toThrow()
    expect(() => setStoredSpacePasscode("12345")).toThrow()
  })

  test("stores passcode as base64 in localStorage and verifies candidates", () => {
    expect(hasStoredSpacePasscode()).toBe(false)
    expect(isSpacePasscodeUnlocked(1000)).toBe(true)

    setStoredSpacePasscode("2580")
    expect(hasStoredSpacePasscode()).toBe(true)
    expect(localStorage.getItem(SPACE_PASSCODE_STORAGE_KEY)).toBe(encodePasscodeBase64("2580"))
    expect(localStorage.getItem(SPACE_PASSCODE_STORAGE_KEY)).not.toBe("2580")
    expect(getStoredSpacePasscode()).toBe("2580")

    expect(verifySpacePasscode("0000")).toBe(false)
    expect(verifySpacePasscode("2580")).toBe(true)
  })

  test("tracks unlock timeout and manual lock", () => {
    setStoredSpacePasscode("1234")
    expect(isSpacePasscodeUnlocked(10_000)).toBe(false)

    const until = unlockSpacePasscode(60_000, 10_000)
    expect(until).toBe(70_000)
    expect(localStorage.getItem(SPACE_UNLOCKED_UNTIL_STORAGE_KEY)).toBe("70000")
    expect(getSpaceUnlockedUntil(10_000)).toBe(70_000)
    expect(isSpacePasscodeUnlocked(69_999)).toBe(true)
    expect(isSpacePasscodeUnlocked(70_000)).toBe(false)

    unlockSpacePasscode(60_000, 10_000)
    lockSpacePasscodeNow()
    expect(isSpacePasscodeUnlocked(10_001)).toBe(false)
  })

  test("clears passcode and unlock state", () => {
    setStoredSpacePasscode("1234")
    unlockSpacePasscode(60_000, 10_000)
    clearStoredSpacePasscode()

    expect(hasStoredSpacePasscode()).toBe(false)
    expect(localStorage.getItem(SPACE_PASSCODE_STORAGE_KEY)).toBeNull()
    expect(localStorage.getItem(SPACE_UNLOCKED_UNTIL_STORAGE_KEY)).toBeNull()
    expect(isSpacePasscodeUnlocked(10_000)).toBe(true)
  })
})
