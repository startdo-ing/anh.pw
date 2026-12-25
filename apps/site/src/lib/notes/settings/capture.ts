import { asRecord, parseBool, type SettingsSection } from "./helpers"

export interface CaptureSettings {
  /** Telegram captures go to the Inbox (when the Inbox is enabled). */
  telegramToInbox: boolean
  /** Voice notes with transcription. */
  voice: boolean
  /** Photo and receipt text extraction through the AI provider's image input. */
  ocr: boolean
  /**
   * Mail is accepted only from these addresses (lower case). Empty: email-in
   * accepts nothing, even with the secret configured.
   */
  emailAllowedSenders: string[]
}

export const CAPTURE_MAX_EMAIL_SENDERS = 20
const EMAIL_RE = /^[a-z0-9._%+-]{1,64}@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9-]{1,63})+$/

/** A plain mail address in lower case, or `null`. No display names, no wildcards. */
export function normalizeEmailAddress(raw: unknown): string | null {
  if (typeof raw !== "string") return null
  const value = raw.trim().toLowerCase()
  return value.length <= 254 && EMAIL_RE.test(value) ? value : null
}

export function parseEmailSenders(raw: unknown, fallback: readonly string[]): string[] {
  if (!Array.isArray(raw)) return [...fallback]
  const out: string[] = []
  for (const entry of raw) {
    const address = normalizeEmailAddress(entry)
    if (address && !out.includes(address)) out.push(address)
    if (out.length >= CAPTURE_MAX_EMAIL_SENDERS) break
  }
  return out
}

export const captureSettings: SettingsSection<"capture", CaptureSettings> = {
  key: "capture",
  defaults: { telegramToInbox: true, voice: true, ocr: false, emailAllowedSenders: [] },
  parse(raw) {
    const source = asRecord(raw)
    const d = captureSettings.defaults
    return {
      telegramToInbox: parseBool(source.telegramToInbox, d.telegramToInbox),
      voice: parseBool(source.voice, d.voice),
      ocr: parseBool(source.ocr, d.ocr),
      emailAllowedSenders: parseEmailSenders(source.emailAllowedSenders, d.emailAllowedSenders),
    }
  },
}
