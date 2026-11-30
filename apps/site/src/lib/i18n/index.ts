import { type Locale, localeToDateLocale, localeToHtmlLang } from "./locale"
import { MESSAGES, type MessageKey, type Messages } from "./messages"

export {
  type ContentLocalizationInput,
  type ContentLocalizationResult,
  type ContentTranslationShape,
  type LocalizedContentFields,
  resolveContentLocalization,
} from "./content"
export {
  buildLocaleCookie,
  DEFAULT_LOCALE,
  isLocale,
  LOCALE_COOKIE,
  LOCALES,
  localeFlag,
  localeLabel,
  localeToDateLocale,
  localeToHtmlLang,
  parseCookieValue,
  resolveLocale,
  withLangParam,
} from "./locale"
export type { Locale, MessageKey, Messages }

export interface Translator {
  locale: Locale
  htmlLang: string
  dateLocale: string
  messages: Messages
  t: (key: MessageKey, vars?: Record<string, string | number>) => string
}

export function getMessages(locale: Locale): Messages {
  return MESSAGES[locale]
}

export function createTranslator(locale: Locale): Translator {
  const messages = getMessages(locale)

  return {
    locale,
    htmlLang: localeToHtmlLang(locale),
    dateLocale: localeToDateLocale(locale),
    messages,
    t(key, vars) {
      let text = messages[key] ?? MESSAGES.en[key] ?? String(key)
      if (vars) {
        for (const [name, value] of Object.entries(vars)) {
          text = text.replaceAll(`{${name}}`, String(value))
        }
      }
      return text
    },
  }
}
