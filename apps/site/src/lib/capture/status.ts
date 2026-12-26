/**
 * What capture can do on this server right now, so the UI can say "not
 * configured" instead of offering something that cannot work. Booleans only.
 */
import { getAiConfig } from "../ai/config"
import { getLoopbackTestEndpoint } from "../ai/testEndpoint"
import { getNotesSettingsOrDefaults } from "../notes/settings"
import { isTelegramConfigured } from "../telegram/bot"
import { EMAIL_MIN_SECRET_LENGTH } from "./email"

export interface CaptureStatus {
  inboxEnabled: boolean
  /** The owner allowed private notes to go to the AI provider. */
  privateAiAllowed: boolean
  /** An AI key is set. */
  aiConfigured: boolean
  /** AI suggestions run by themselves for new items. */
  autoTriage: boolean
  voiceEnabled: boolean
  /** A transcription endpoint and key are set. */
  transcriptionConfigured: boolean
  ocrEnabled: boolean
  /** Uploads have somewhere to go (R2). */
  storageConfigured: boolean
  /** `INBOUND_EMAIL_SECRET` is set and long enough. */
  emailConfigured: boolean
  emailSenders: number
  telegramConfigured: boolean
}

const R2_VARS = [
  "R2_ACCOUNT_ID",
  "R2_ACCESS_KEY_ID",
  "R2_SECRET_ACCESS_KEY",
  "R2_BUCKET_NAME",
  "CDN_BASE_URL",
] as const

export function isUploadStorageConfigured(): boolean {
  return R2_VARS.every((name) => Boolean(process.env[name]?.trim()))
}

export function isInboundEmailConfigured(): boolean {
  return (process.env.INBOUND_EMAIL_SECRET?.trim().length ?? 0) >= EMAIL_MIN_SECRET_LENGTH
}

export async function getCaptureStatus(): Promise<CaptureStatus> {
  const [settings, ai] = await Promise.all([getNotesSettingsOrDefaults(), getAiConfig()])
  // The local test endpoint (never honoured in production) counts as a configured provider.
  const testEndpoint = getLoopbackTestEndpoint("INBOX_AI_TEST_ENDPOINT") !== null
  const aiConfigured = Boolean(ai.apiKey) || testEndpoint
  return {
    inboxEnabled: settings.inbox.enabled,
    privateAiAllowed: settings.ai.allowPrivate,
    aiConfigured,
    autoTriage: settings.inbox.autoTriage,
    voiceEnabled: settings.capture.voice,
    transcriptionConfigured: Boolean(process.env.AI_TRANSCRIPTION_API_KEY?.trim() || ai.apiKey),
    ocrEnabled: settings.capture.ocr,
    storageConfigured: isUploadStorageConfigured(),
    emailConfigured: isInboundEmailConfigured(),
    emailSenders: settings.capture.emailAllowedSenders.length,
    telegramConfigured: isTelegramConfigured(),
  }
}
