/**
 * Per-feature message catalogues, merged into `MESSAGES` by `../messages.ts`.
 *
 * A feature team edits only its own file (`./<feature>.ts`). Adding a new module
 * means: create the file, then add one import, one `ModuleMessages` member and
 * one entry in `MODULE_CATALOGUES` here.
 */
import type { Locale } from "../locale"
import * as assistant from "./assistant"
import * as capture from "./capture"
import * as foundation from "./foundation"
import * as life from "./life"
import * as notifications from "./notifications"
import * as offline from "./offline"
import * as proactive from "./proactive"
import * as settings from "./settings"
import * as sync from "./sync"

type Catalogue<T> = Record<keyof T, string>

export type ModuleMessages = Catalogue<typeof assistant.en> &
  Catalogue<typeof capture.en> &
  Catalogue<typeof foundation.en> &
  Catalogue<typeof life.en> &
  Catalogue<typeof notifications.en> &
  Catalogue<typeof offline.en> &
  Catalogue<typeof proactive.en> &
  Catalogue<typeof settings.en> &
  Catalogue<typeof sync.en>

/** Kept as a list so tests can check each module on its own. */
export const MODULE_CATALOGUES = {
  assistant,
  capture,
  foundation,
  life,
  notifications,
  offline,
  proactive,
  settings,
  sync,
} as const satisfies Record<string, Record<Locale, Record<string, string>>>

function merge(locale: Locale): ModuleMessages {
  const out: Record<string, string> = {}
  for (const catalogue of Object.values(MODULE_CATALOGUES)) {
    Object.assign(out, catalogue[locale])
  }
  return out as ModuleMessages
}

export const MODULE_MESSAGES: Record<Locale, ModuleMessages> = {
  en: merge("en"),
  zh: merge("zh"),
  vi: merge("vi"),
}
