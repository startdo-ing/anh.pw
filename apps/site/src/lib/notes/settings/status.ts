/**
 * What the server is configured for, so the settings page can say "not
 * configured" instead of offering a switch that cannot work. Server only;
 * booleans and the public VAPID key only, never a secret.
 */

import { getVapidConfig } from "../../notify/webPush"
import { isTelegramConfigured } from "../../telegram/bot"
import { DEFAULT_NOTES_TIMEZONE } from "../metadata"
import type { NotesSettingsStatus } from "./ui"

export type { NotesSettingsStatus }

export function getNotesSettingsStatus(): NotesSettingsStatus {
  const vapid = getVapidConfig()
  return {
    timezone: DEFAULT_NOTES_TIMEZONE,
    telegramConfigured: isTelegramConfigured(),
    webPushConfigured: vapid !== null,
    vapidPublicKey: vapid?.publicKey ?? null,
    aiConfigured: Boolean(
      process.env.AI_API_KEY?.trim() ||
        process.env.OPENAI_API_KEY?.trim() ||
        process.env.GEMINI_API_KEY?.trim(),
    ),
  }
}
