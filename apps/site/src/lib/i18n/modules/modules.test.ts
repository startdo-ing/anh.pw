import { describe, expect, test } from "bun:test"
import { LOCALES } from "../locale"
import { MESSAGES, MODULE_KEYS_ARE_UNIQUE } from "../messages"
import { MODULE_CATALOGUES, MODULE_MESSAGES } from "./index"

function placeholders(value: string): string[] {
  return Array.from(value.matchAll(/\{([a-zA-Z0-9_]+)\}/g), (m) => m[1] ?? "").sort()
}

describe("i18n module catalogues", () => {
  test("every module has the same keys in every locale, with text and matching placeholders", () => {
    for (const [name, catalogue] of Object.entries(MODULE_CATALOGUES)) {
      const en = catalogue.en as Record<string, string>
      const enKeys = Object.keys(en).sort()
      for (const locale of LOCALES) {
        const messages = catalogue[locale] as Record<string, string>
        expect({ module: name, locale, keys: Object.keys(messages).sort() }).toEqual({
          module: name,
          locale,
          keys: enKeys,
        })
        for (const key of enKeys) {
          expect(`${name}/${locale}/${key}: ${messages[key].trim().length > 0}`).toBe(
            `${name}/${locale}/${key}: true`,
          )
          expect({ key, locale, vars: placeholders(messages[key]) }).toEqual({
            key,
            locale,
            vars: placeholders(en[key]),
          })
        }
      }
    }
  })

  test("no key is defined by two modules, or by a module and the core catalogue", () => {
    const seen = new Map<string, string>()
    for (const [name, catalogue] of Object.entries(MODULE_CATALOGUES)) {
      for (const key of Object.keys(catalogue.en)) {
        expect(`${key} in ${seen.get(key) ?? name}`).toBe(`${key} in ${name}`)
        seen.set(key, name)
      }
    }
    expect(Object.keys(MODULE_MESSAGES.en).length).toBe(seen.size)
    // The core/module overlap is a type error in messages.ts; this keeps the guard referenced.
    expect(MODULE_KEYS_ARE_UNIQUE).toBe(true)
  })

  test("module keys are part of the merged catalogue the translator uses", () => {
    for (const locale of LOCALES) {
      const merged = MESSAGES[locale] as unknown as Record<string, string>
      for (const [key, value] of Object.entries(MODULE_MESSAGES[locale])) {
        expect(merged[key]).toBe(value)
      }
    }
    expect(MESSAGES.vi["settings.title"]).toBe("Cài đặt ghi chú")
    expect(MESSAGES.en["notesView.inbox"]).toBe("Inbox")
    expect(MESSAGES.zh["notifications.title"]).toBe("通知")
    // Keys are namespaced by feature.
    for (const key of Object.keys(MODULE_MESSAGES.en)) expect(key).toMatch(/^[a-zA-Z]+\.[\w.]+$/)
  })
})
