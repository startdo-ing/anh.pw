import { asRecord, type SettingsSection } from "./helpers"

export interface MoneySettings {
  /** ISO 4217 code used when an item has no currency of its own. */
  defaultCurrency: string
}

const CURRENCY_RE = /^[A-Z]{3}$/

export const moneySettings: SettingsSection<"money", MoneySettings> = {
  key: "money",
  defaults: { defaultCurrency: "VND" },
  parse(raw) {
    const value = asRecord(raw).defaultCurrency
    const code = typeof value === "string" ? value.trim().toUpperCase() : ""
    return {
      defaultCurrency: CURRENCY_RE.test(code) ? code : moneySettings.defaults.defaultCurrency,
    }
  },
}
