import { asRecord, parseBool, type SettingsSection } from "./helpers"

export interface CaptureSettings {
  /** Telegram captures go to the Inbox (when the Inbox is enabled). */
  telegramToInbox: boolean
  /** Voice notes with transcription. */
  voice: boolean
  /** Photo and receipt text extraction through the AI provider's image input. */
  ocr: boolean
}

export const captureSettings: SettingsSection<"capture", CaptureSettings> = {
  key: "capture",
  defaults: { telegramToInbox: true, voice: true, ocr: false },
  parse(raw) {
    const source = asRecord(raw)
    const d = captureSettings.defaults
    return {
      telegramToInbox: parseBool(source.telegramToInbox, d.telegramToInbox),
      voice: parseBool(source.voice, d.voice),
      ocr: parseBool(source.ocr, d.ocr),
    }
  },
}
