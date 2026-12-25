/** Helpers for the components that show a brief. Pure and browser-safe. */
import type { Messages } from "../i18n"
import { shiftDateKey } from "../notes/zonedTime"
import type { ProactiveMessageKey, ProactiveT } from "./render"

/** A translator over the page's message catalogue, for the brief renderers. */
export function proactiveT(messages: Messages): ProactiveT {
  return (key: ProactiveMessageKey, vars) => {
    let text: string = messages[key] ?? key
    if (vars) {
      for (const [name, value] of Object.entries(vars)) {
        text = text.replaceAll(`{${name}}`, String(value))
      }
    }
    return text
  }
}

/** Monday and Sunday of an ISO week key ("2026-W52"), or `null` when it is not one. */
export function weekKeyRange(weekKey: string): { startDateKey: string; endDateKey: string } | null {
  const match = /^(\d{4})-W(\d{2})$/.exec(weekKey)
  if (!match) return null
  const year = Number(match[1])
  const week = Number(match[2])
  if (week < 1 || week > 53) return null
  // 4 January is always in ISO week 1.
  const jan4 = new Date(Date.UTC(year, 0, 4))
  const jan4Weekday = jan4.getUTCDay() === 0 ? 7 : jan4.getUTCDay()
  const week1Monday = shiftDateKey(jan4.toISOString().slice(0, 10), 1 - jan4Weekday)
  const startDateKey = shiftDateKey(week1Monday, (week - 1) * 7)
  return { startDateKey, endDateKey: shiftDateKey(startDateKey, 6) }
}
