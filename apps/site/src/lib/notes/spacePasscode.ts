export const SPACE_PASSCODE_STORAGE_KEY = "notes:locked-space-passcode"
export const SPACE_UNLOCKED_UNTIL_STORAGE_KEY = "notes:locked-space-unlocked-until"
export const DEFAULT_SPACE_UNLOCK_TIMEOUT_MS = 15 * 60 * 1000
export const SPACE_PASSCODE_LENGTH = 4
export const SPACE_PASSCODE_PATTERN = /^\d{4}$/

export function isValidSpacePasscode(passcode: string): boolean {
  return SPACE_PASSCODE_PATTERN.test(passcode)
}

/** Encode a UTF-8 passcode string to Base64 so it is not stored as plain text. */
export function encodePasscodeBase64(passcode: string): string {
  const bytes = new TextEncoder().encode(passcode)
  let binary = ""
  for (const byte of bytes) {
    binary += String.fromCharCode(byte)
  }
  return btoa(binary)
}

/** Decode a Base64-encoded passcode string; returns null on invalid or empty input. */
export function decodePasscodeBase64(encoded: string | null | undefined): string | null {
  if (!encoded) return null
  try {
    const binary = atob(encoded)
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0))
    const decoded = new TextDecoder().decode(bytes)
    return decoded.length > 0 ? decoded : null
  } catch {
    return null
  }
}

function getStorage(): Storage | null {
  return typeof localStorage === "undefined" ? null : localStorage
}

export function getStoredSpacePasscode(): string | null {
  const storage = getStorage()
  if (!storage) return null
  return decodePasscodeBase64(storage.getItem(SPACE_PASSCODE_STORAGE_KEY))
}

export function hasStoredSpacePasscode(): boolean {
  return getStoredSpacePasscode() !== null
}

export function setStoredSpacePasscode(passcode: string): void {
  if (!isValidSpacePasscode(passcode)) {
    throw new Error(`Passcode must be exactly ${SPACE_PASSCODE_LENGTH} digits.`)
  }
  const storage = getStorage()
  if (!storage) return
  storage.setItem(SPACE_PASSCODE_STORAGE_KEY, encodePasscodeBase64(passcode))
}

export function clearStoredSpacePasscode(): void {
  const storage = getStorage()
  if (!storage) return
  storage.removeItem(SPACE_PASSCODE_STORAGE_KEY)
  storage.removeItem(SPACE_UNLOCKED_UNTIL_STORAGE_KEY)
}

export function getSpaceUnlockedUntil(now = Date.now()): number {
  const storage = getStorage()
  if (!storage) return 0
  const raw = storage.getItem(SPACE_UNLOCKED_UNTIL_STORAGE_KEY)
  if (!raw) return 0
  const parsed = Number(raw)
  if (!Number.isFinite(parsed) || parsed <= now) return 0
  return parsed
}

export function isSpacePasscodeUnlocked(now = Date.now()): boolean {
  if (!hasStoredSpacePasscode()) return true
  return getSpaceUnlockedUntil(now) > now
}

export function unlockSpacePasscode(
  timeoutMs = DEFAULT_SPACE_UNLOCK_TIMEOUT_MS,
  now = Date.now(),
): number {
  const until = now + Math.max(1000, timeoutMs)
  const storage = getStorage()
  storage?.setItem(SPACE_UNLOCKED_UNTIL_STORAGE_KEY, String(until))
  return until
}

export function lockSpacePasscodeNow(): void {
  const storage = getStorage()
  storage?.removeItem(SPACE_UNLOCKED_UNTIL_STORAGE_KEY)
}

export function verifySpacePasscode(candidate: string): boolean {
  const stored = getStoredSpacePasscode()
  if (!stored) return true
  return candidate === stored
}
