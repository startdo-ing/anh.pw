/**
 * Reads the notes behind the Money view. Server only.
 *
 * Notes come through the private-scope reader, so locked Spaces and the trash
 * are never included, also when the brief or a nudge asks.
 */
import { listMemosForAutomation } from "../notes/privateScope"
import { todayKeyInNotesZone } from "../notes/pulse"
import { getNotesSettingsOrDefaults } from "../notes/settings"
import { extractMoneyItems, type MoneyItem, nextRenewals, type RenewalRow } from "./spend"

/** More notes than a personal archive holds; the scan stops here regardless. */
const NOTE_SCAN_LIMIT = 5000

export interface MoneyOverview {
  todayKey: string
  defaultCurrency: string
  items: MoneyItem[]
}

/** Every unlocked note with a cost and/or a renewal or expiry date. */
export async function listMoneyItems(defaultCurrency?: string): Promise<MoneyItem[]> {
  const currency = defaultCurrency ?? (await getNotesSettingsOrDefaults()).money.defaultCurrency
  const memos = await listMemosForAutomation({ limit: NOTE_SCAN_LIMIT, includeArchived: false })
  return extractMoneyItems(memos, { defaultCurrency: currency })
}

export async function getMoneyOverview(
  todayKey: string = todayKeyInNotesZone(),
): Promise<MoneyOverview> {
  const { defaultCurrency } = (await getNotesSettingsOrDefaults()).money
  return { todayKey, defaultCurrency, items: await listMoneyItems(defaultCurrency) }
}

/** The next renewal or expiry dates from `todayKey` on, soonest first. */
export async function listUpcomingRenewals(
  todayKey: string = todayKeyInNotesZone(),
  limit = 3,
): Promise<RenewalRow[]> {
  return nextRenewals(await listMoneyItems(), todayKey, limit)
}
