/**
 * Building blocks for settings sections. Every helper takes `unknown`, returns a
 * valid value and never throws, so a section's `parse` can be a plain object literal.
 */

export interface SettingsSection<K extends string, T> {
  /** Key of this section inside `NotesSettings`. */
  key: K
  defaults: T
  /** Validates, clamps and drops unknown keys. Must never throw. */
  parse(raw: unknown): T
}

export function asRecord(raw: unknown): Record<string, unknown> {
  return raw !== null && typeof raw === "object" && !Array.isArray(raw)
    ? (raw as Record<string, unknown>)
    : {}
}

export function parseBool(raw: unknown, fallback: boolean): boolean {
  return typeof raw === "boolean" ? raw : fallback
}

export function parseInt32(
  raw: unknown,
  options: { min: number; max: number; fallback: number },
): number {
  if (typeof raw !== "number" || !Number.isFinite(raw)) return options.fallback
  return Math.min(options.max, Math.max(options.min, Math.round(raw)))
}

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/

/** "HH:MM" on a 24-hour clock. */
export function parseTime(raw: unknown, fallback: string): string {
  return typeof raw === "string" && TIME_RE.test(raw) ? raw : fallback
}

/** Minutes since midnight for a valid "HH:MM", else `null`. */
export function timeToMinutes(time: string): number | null {
  const match = TIME_RE.exec(time)
  return match ? Number(match[1]) * 60 + Number(match[2]) : null
}

/** Sorted, de-duplicated integers inside [min, max]. Falls back when nothing valid is left. */
export function parseIntList(
  raw: unknown,
  options: {
    min: number
    max: number
    fallback: readonly number[]
    maxLength?: number
    order?: "asc" | "desc"
    /** Keep an explicitly empty list instead of falling back. */
    allowEmpty?: boolean
  },
): number[] {
  if (!Array.isArray(raw)) return [...options.fallback]
  const seen = new Set<number>()
  for (const value of raw) {
    if (typeof value !== "number" || !Number.isInteger(value)) continue
    if (value < options.min || value > options.max) continue
    seen.add(value)
  }
  const list = [...seen].sort((a, b) => (options.order === "desc" ? b - a : a - b))
  const limited = list.slice(0, options.maxLength ?? 32)
  if (limited.length === 0 && !(options.allowEmpty && raw.length === 0)) {
    return [...options.fallback]
  }
  return limited
}

export function parseOneOf<T extends string>(raw: unknown, allowed: readonly T[], fallback: T): T {
  return typeof raw === "string" && (allowed as readonly string[]).includes(raw)
    ? (raw as T)
    : fallback
}

/** A record of booleans with exactly the keys of `defaults`. */
export function parseFlags<T extends { [K in keyof T]: boolean }>(raw: unknown, defaults: T): T {
  const source = asRecord(raw)
  const out: Record<string, boolean> = {}
  for (const [key, fallback] of Object.entries(defaults) as [string, boolean][]) {
    out[key] = parseBool(source[key], fallback)
  }
  return out as T
}

export const NOTIFY_CHANNELS = ["inapp", "telegram", "webpush"] as const
export type NotifyChannel = (typeof NOTIFY_CHANNELS)[number]
export type ChannelFlags = Record<NotifyChannel, boolean>

/** The channels switched on in a flags record, in a stable order. */
export function enabledChannels(flags: ChannelFlags): NotifyChannel[] {
  return NOTIFY_CHANNELS.filter((channel) => flags[channel])
}
