/**
 * Finds a date (and optionally a time) written in Vietnamese or English inside a
 * capture: "mai", "thứ sáu tuần sau", "ngày 31/12", "next Friday", "in 3 days",
 * "Dec 31", "9h sáng", "at 3pm"…
 *
 * Pure and deterministic: everything is resolved against `todayKey` (the date
 * in the notes time zone), so it can be tested without a clock.
 */
import { blankUrls, foldText } from "./model"

export interface DatePhrase {
  /** YYYY-MM-DD */
  date: string
  /** HH:MM, when a time was written too. */
  time?: string
  /** The words that were recognised, as written. */
  phrase: string
  /** Position of `phrase` in the text. */
  index: number
}

const DAY_MS = 86_400_000

function parseKey(key: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key)
  if (!match) return null
  return makeDate(Number(match[1]), Number(match[2]), Number(match[3]))
}

/** A UTC-midnight date, or `null` when the calendar date does not exist. */
function makeDate(year: number, month: number, day: number): Date | null {
  if (year < 1970 || year > 2200 || month < 1 || month > 12 || day < 1 || day > 31) return null
  const date = new Date(Date.UTC(year, month - 1, day))
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1) return null
  return date
}

function toKey(date: Date): string {
  return date.toISOString().slice(0, 10)
}

function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * DAY_MS)
}

/** ISO weekday: 1 = Monday … 7 = Sunday. */
function isoWeekday(date: Date): number {
  return date.getUTCDay() === 0 ? 7 : date.getUTCDay()
}

function nextWeekday(today: Date, weekday: number, mode: "upcoming" | "next_week"): Date {
  const current = isoWeekday(today)
  if (mode === "next_week") return addDays(today, 7 - current + weekday)
  const delta = (weekday - current + 7) % 7
  return addDays(today, delta === 0 ? 7 : delta)
}

/** A day and month without a year: this year, or next year when it has passed. */
function resolveDayMonth(today: Date, day: number, month: number, year?: number): Date | null {
  if (year !== undefined) return makeDate(year < 100 ? 2000 + year : year, month, day)
  const thisYear = makeDate(today.getUTCFullYear(), month, day)
  if (thisYear && thisYear.getTime() >= today.getTime()) return thisYear
  return makeDate(today.getUTCFullYear() + 1, month, day) ?? thisYear
}

/** A day of the month without a month: the next time that day comes round. */
function resolveDayOnly(today: Date, day: number): Date | null {
  for (let offset = 0; offset < 3; offset++) {
    const month = today.getUTCMonth() + offset
    const candidate = makeDate(
      today.getUTCFullYear() + Math.floor(month / 12),
      (month % 12) + 1,
      day,
    )
    if (candidate && candidate.getTime() >= today.getTime()) return candidate
  }
  return null
}

const EN_WEEKDAYS: Record<string, number> = {
  monday: 1,
  mon: 1,
  tuesday: 2,
  tue: 2,
  tues: 2,
  wednesday: 3,
  wed: 3,
  thursday: 4,
  thu: 4,
  thur: 4,
  thurs: 4,
  friday: 5,
  fri: 5,
  saturday: 6,
  sat: 6,
  sunday: 7,
  sun: 7,
}

const EN_MONTHS: Record<string, number> = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
}

const EN_NUMBER_WORDS: Record<string, number> = {
  a: 1,
  an: 1,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
}

/** "thu hai" … "thu bay" on accent-folded text. */
const VI_WEEKDAY_WORDS: Record<string, number> = {
  hai: 1,
  "2": 1,
  ba: 2,
  "3": 2,
  tu: 3,
  "4": 3,
  nam: 4,
  "5": 4,
  sau: 5,
  "6": 5,
  bay: 6,
  "7": 6,
}

/** Nouns that make "thứ hai" mean "the second …" instead of Monday. Accent-folded. */
const VI_ORDINAL_NOUNS =
  "lan|dong|nguoi|buoc|phan|chuong|tang|hang|cai|con|dieu|bai|lop|dua|giai|ky|dot|tap|cau|muc|trang|cot|so|ngay|nam|thang|tuan|buoi|doi|lua|khoa|ban|y|ly do|vi tri|the he"

const MONTH_NAMES = Object.keys(EN_MONTHS)
  .sort((a, b) => b.length - a.length)
  .join("|")
const WEEKDAY_NAMES = Object.keys(EN_WEEKDAYS)
  .sort((a, b) => b.length - a.length)
  .join("|")

interface Candidate {
  index: number
  length: number
  date: Date
  /** Higher wins when two candidates start at the same place. */
  weight: number
}

type Resolver = (match: RegExpExecArray, today: Date) => Date | null

interface Rule {
  /** Matched against the accent-folded lower-case text unless `accented` is set. */
  re: RegExp
  accented?: boolean
  weight: number
  resolve: Resolver
}

const B = "(?<![\\p{L}\\p{N}])"
const E = "(?![\\p{L}\\p{N}])"

function rule(source: string, weight: number, resolve: Resolver, accented = false): Rule {
  return { re: new RegExp(`${B}(?:${source})${E}`, "giu"), weight, resolve, accented }
}

const RULES: Rule[] = [
  // ── Explicit dates ────────────────────────────────────────────────────────
  rule("(\\d{4})-(\\d{2})-(\\d{2})", 9, (m) => makeDate(Number(m[1]), Number(m[2]), Number(m[3]))),
  // Day first, as written in Vietnam: 31/12/2026, 31-12-2026, 31.12.26
  rule("(?:ngay\\s+|on\\s+)?(\\d{1,2})[/-](\\d{1,2})[/-](\\d{4}|\\d{2})", 9, (m, today) =>
    resolveDayMonth(today, Number(m[1]), Number(m[2]), Number(m[3])),
  ),
  rule("(?:ngay\\s+|on\\s+)?(\\d{1,2})\\.(\\d{1,2})\\.(\\d{4})", 9, (m, today) =>
    resolveDayMonth(today, Number(m[1]), Number(m[2]), Number(m[3])),
  ),
  // 31/12 (but not "24/7")
  rule("(?:ngay\\s+|on\\s+)?(\\d{1,2})/(\\d{1,2})", 7, (m, today) =>
    m[1] === "24" && m[2] === "7" ? null : resolveDayMonth(today, Number(m[1]), Number(m[2])),
  ),
  // ngày 31 tháng 12 (năm 2026) · mùng 5 tháng 1
  rule(
    "(?:ngay\\s+|mung\\s+|mong\\s+)?(\\d{1,2})\\s+thang\\s+(\\d{1,2})(?:\\s+(?:nam\\s+)?(\\d{4}))?",
    9,
    (m, today) =>
      resolveDayMonth(today, Number(m[1]), Number(m[2]), m[3] ? Number(m[3]) : undefined),
  ),
  // ngày 15 · mùng 5 (no month)
  rule("(?:ngay|mung|mong)\\s+(\\d{1,2})(?!\\s*(?:thang|phut|gio|tieng|[/.:h-]))", 5, (m, today) =>
    resolveDayOnly(today, Number(m[1])),
  ),
  // Dec 31 · December 31st, 2026
  // Month names are matched on the text as written, so "máy 5" is not "May 5".
  rule(
    `(${MONTH_NAMES})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?`,
    9,
    (m, today) =>
      resolveDayMonth(
        today,
        Number(m[2]),
        EN_MONTHS[m[1].toLowerCase()],
        m[3] ? Number(m[3]) : undefined,
      ),
    true,
  ),
  // 31 Dec · 31st of December 2026
  rule(
    `(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?(${MONTH_NAMES})\\.?(?:,?\\s+(\\d{4}))?`,
    9,
    (m, today) =>
      resolveDayMonth(
        today,
        Number(m[1]),
        EN_MONTHS[m[2].toLowerCase()],
        m[3] ? Number(m[3]) : undefined,
      ),
    true,
  ),

  // ── Vietnamese relative days ──────────────────────────────────────────────
  rule("hom\\s+nay|(?:sang|trua|chieu|toi|dem)\\s+nay", 8, (_m, today) => today),
  rule("ngay\\s+mai|(?:sang|trua|chieu|toi|dem)\\s+mai|hom\\s+sau", 8, (_m, today) =>
    addDays(today, 1),
  ),
  // Bare "mai" only as written with no capital ("Mai" is a common name).
  {
    re: new RegExp(`${B}mai${E}`, "gu"),
    accented: true,
    weight: 6,
    resolve: (_m, today) => addDays(today, 1),
  },
  rule("ngay\\s+(?:mot|kia)", 8, (_m, today) => addDays(today, 2)),
  {
    re: new RegExp(`${B}mốt${E}`, "gu"),
    accented: true,
    weight: 6,
    resolve: (_m, today) => addDays(today, 2),
  },
  rule("(\\d{1,2})\\s+(?:ngay|hom)\\s+nua", 8, (m, today) => addDays(today, Number(m[1]))),
  rule("(\\d{1,2})\\s+tuan\\s+nua", 8, (m, today) => addDays(today, Number(m[1]) * 7)),
  rule("(\\d{1,2})\\s+thang\\s+nua", 8, (m, today) => {
    const month = today.getUTCMonth() + Number(m[1])
    return (
      makeDate(
        today.getUTCFullYear() + Math.floor(month / 12),
        (month % 12) + 1,
        today.getUTCDate(),
      ) ?? addDays(today, Number(m[1]) * 30)
    )
  }),
  rule("thu\\s+(hai|ba|tu|nam|sau|bay|[2-7])\\s+tuan\\s+(?:sau|toi)", 9, (m, today) =>
    nextWeekday(today, VI_WEEKDAY_WORDS[m[1]], "next_week"),
  ),
  rule("chu\\s+nhat\\s+tuan\\s+(?:sau|toi)", 9, (_m, today) => nextWeekday(today, 7, "next_week")),
  // Not an ordinal: "lần thứ hai" (the second time), "dòng thứ hai", "người thứ ba"…
  rule(
    `(?<!(?:${VI_ORDINAL_NOUNS})\\s)thu\\s+(hai|ba|tu|nam|sau|bay|[2-7])(?:\\s+(?:nay|tuan\\s+nay))?`,
    7,
    (m, today) => nextWeekday(today, VI_WEEKDAY_WORDS[m[1]], "upcoming"),
  ),
  rule("chu\\s+nhat(?:\\s+(?:nay|tuan\\s+nay|toi))?", 7, (_m, today) =>
    nextWeekday(today, 7, "upcoming"),
  ),
  rule("cuoi\\s+tuan(?:\\s+nay)?", 6, (_m, today) =>
    isoWeekday(today) === 6 ? today : nextWeekday(today, 6, "upcoming"),
  ),
  rule("tuan\\s+(?:sau|toi)", 5, (_m, today) => addDays(today, 7)),
  rule("cuoi\\s+thang(?:\\s+nay)?", 6, (_m, today) =>
    addDays(
      makeDate(
        today.getUTCFullYear() + (today.getUTCMonth() === 11 ? 1 : 0),
        ((today.getUTCMonth() + 1) % 12) + 1,
        1,
      ) as Date,
      -1,
    ),
  ),
  rule("thang\\s+(?:sau|toi)", 5, (_m, today) => {
    const month = today.getUTCMonth() + 1
    return makeDate(today.getUTCFullYear() + Math.floor(month / 12), (month % 12) + 1, 1)
  }),

  // ── English relative days ─────────────────────────────────────────────────
  rule("today|tonight|this\\s+(?:morning|afternoon|evening)", 8, (_m, today) => today),
  rule("the\\s+day\\s+after\\s+tomorrow|day\\s+after\\s+tomorrow", 9, (_m, today) =>
    addDays(today, 2),
  ),
  rule("tomorrow|tmr|tmrw", 8, (_m, today) => addDays(today, 1)),
  rule(`in\\s+(\\d{1,3}|${Object.keys(EN_NUMBER_WORDS).join("|")})\\s+days?`, 8, (m, today) =>
    addDays(today, EN_NUMBER_WORDS[m[1]] ?? Number(m[1])),
  ),
  rule(`in\\s+(\\d{1,2}|${Object.keys(EN_NUMBER_WORDS).join("|")})\\s+weeks?`, 8, (m, today) =>
    addDays(today, (EN_NUMBER_WORDS[m[1]] ?? Number(m[1])) * 7),
  ),
  rule(`next\\s+(${WEEKDAY_NAMES})`, 9, (m, today) =>
    nextWeekday(today, EN_WEEKDAYS[m[1]], "next_week"),
  ),
  rule(`(?:(?:on|this|by|due)\\s+)(${WEEKDAY_NAMES})`, 8, (m, today) =>
    nextWeekday(today, EN_WEEKDAYS[m[1]], "upcoming"),
  ),
  rule("(monday|tuesday|wednesday|thursday|friday|saturday|sunday)", 6, (m, today) =>
    nextWeekday(today, EN_WEEKDAYS[m[1]], "upcoming"),
  ),
  rule("this\\s+weekend|the\\s+weekend", 6, (_m, today) =>
    isoWeekday(today) === 6 ? today : nextWeekday(today, 6, "upcoming"),
  ),
  rule("next\\s+week", 5, (_m, today) => addDays(today, 7)),
  rule("(?:the\\s+)?end\\s+of\\s+(?:the\\s+|this\\s+)?month", 6, (_m, today) =>
    addDays(
      makeDate(
        today.getUTCFullYear() + (today.getUTCMonth() === 11 ? 1 : 0),
        ((today.getUTCMonth() + 1) % 12) + 1,
        1,
      ) as Date,
      -1,
    ),
  ),
  rule("next\\s+month", 5, (_m, today) => {
    const month = today.getUTCMonth() + 1
    return makeDate(today.getUTCFullYear() + Math.floor(month / 12), (month % 12) + 1, 1)
  }),
]

// ─── Times ───────────────────────────────────────────────────────────────────

interface TimeCandidate {
  index: number
  length: number
  time: string
  /** A time that is unmistakably a time ("15:30", "3pm", "9h sáng"). */
  strong: boolean
}

function clock(hourRaw: number, minuteRaw: number, period: string | undefined): string | null {
  let hour = hourRaw
  const minute = minuteRaw
  if (!Number.isInteger(hour) || !Number.isInteger(minute) || minute > 59 || hour > 24) return null
  const p = (period ?? "").replace(/\./g, "")
  if (p === "pm" || p === "chieu" || p === "toi" || p === "dem") {
    if (hour < 12) hour += 12
  } else if (p === "trua") {
    if (hour < 11) hour += 12
  } else if (p === "am" || p === "sang") {
    if (hour === 12) hour = 0
  }
  if (hour === 24) hour = 0
  if (hour > 23) return null
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`
}

const TIME_RES: { re: RegExp; read(m: RegExpExecArray): TimeCandidate | null }[] = [
  {
    // 15:30 · 3:30pm · lúc 15:30
    re: new RegExp(
      `${B}(?:(?:luc|at|@)\\s*)?([01]?\\d|2[0-3]):([0-5]\\d)(?:\\s*(am|pm|a\\.m\\.|p\\.m\\.))?${E}`,
      "giu",
    ),
    read(m) {
      const time = clock(Number(m[1]), Number(m[2]), m[3]?.toLowerCase())
      return time ? { index: m.index, length: m[0].length, time, strong: true } : null
    },
  },
  {
    // 9h · 9h30 · 9 giờ sáng · lúc 3h chiều
    re: new RegExp(
      `${B}(luc\\s+)?([01]?\\d|2[0-4])\\s*(?:h|gio)\\s*([0-5]\\d)?(?:\\s*(?:phut\\s+)?(sang|trua|chieu|toi|dem))?${E}`,
      "giu",
    ),
    read(m) {
      const time = clock(Number(m[2]), m[3] ? Number(m[3]) : 0, m[4]?.toLowerCase())
      const strong = Boolean(m[1] || m[3] || m[4])
      return time ? { index: m.index, length: m[0].length, time, strong } : null
    },
  },
  {
    // 3pm · at 3 pm · at 15
    re: new RegExp(`${B}(at\\s+)?(1[0-2]|0?[1-9])\\s*(am|pm|a\\.m\\.|p\\.m\\.)${E}`, "giu"),
    read(m) {
      const time = clock(Number(m[2]), 0, m[3]?.toLowerCase())
      return time ? { index: m.index, length: m[0].length, time, strong: true } : null
    },
  },
  {
    re: new RegExp(`${B}noon${E}`, "giu"),
    read: (m) => ({ index: m.index, length: m[0].length, time: "12:00", strong: true }),
  },
]

function findTimes(folded: string): TimeCandidate[] {
  const out: TimeCandidate[] = []
  for (const { re, read } of TIME_RES) {
    re.lastIndex = 0
    for (let m = re.exec(folded); m !== null; m = re.exec(folded)) {
      const candidate = read(m)
      if (candidate) out.push(candidate)
    }
  }
  return out.sort((a, b) => a.index - b.index || b.length - a.length)
}

function overlaps(a: { index: number; length: number }, b: { index: number; length: number }) {
  return a.index < b.index + b.length && b.index < a.index + a.length
}

/**
 * The first date phrase in `text`, resolved against `todayKey` (YYYY-MM-DD).
 * A clock time next to it is attached; a time on its own means "today".
 * URLs are ignored. Returns `null` when nothing is recognised.
 */
export function findDatePhrase(text: string, todayKey: string): DatePhrase | null {
  const today = parseKey(todayKey)
  if (!today || !text) return null
  const source = blankUrls(text.normalize("NFC")).slice(0, 4_000)
  const folded = foldText(source)

  const candidates: Candidate[] = []
  for (const { re, resolve, weight, accented } of RULES) {
    const haystack = accented ? source : folded
    re.lastIndex = 0
    for (let m = re.exec(haystack); m !== null; m = re.exec(haystack)) {
      const date = resolve(m, today)
      if (date) candidates.push({ index: m.index, length: m[0].length, date, weight })
    }
  }

  const times = findTimes(folded)
  candidates.sort((a, b) => a.index - b.index || b.weight - a.weight || b.length - a.length)
  // Prefer a longer, more specific phrase that contains the first one ("thứ sáu tuần sau").
  let best = candidates[0]
  for (const candidate of candidates) {
    if (!best || candidate === best) continue
    if (
      overlaps(candidate, best) &&
      (candidate.length > best.length ||
        (candidate.length === best.length && candidate.weight > best.weight))
    ) {
      best = candidate
    }
  }

  if (!best) {
    const time = times.find((candidate) => candidate.strong)
    if (!time) return null
    return {
      date: todayKey,
      time: time.time,
      phrase: source.slice(time.index, time.index + time.length).trim(),
      index: time.index,
    }
  }

  // A time counts when it sits within reach of the date ("9h sáng mai" shares a word with it).
  const time = times.find(
    (candidate) =>
      candidate.index + candidate.length >= best.index - 24 &&
      candidate.index <= best.index + best.length + 24,
  )
  let start = best.index
  let end = best.index + best.length
  if (time) {
    start = Math.min(start, time.index)
    end = Math.max(end, time.index + time.length)
  }
  const phrase = source.slice(start, end).replace(/\s+/g, " ").trim()
  return {
    date: toKey(best.date),
    ...(time ? { time: time.time } : {}),
    phrase,
    index: start,
  }
}

/** True for a real calendar date written YYYY-MM-DD. */
export function isDateKey(value: unknown): value is string {
  return typeof value === "string" && parseKey(value) !== null
}

/** True for HH:MM on a 24-hour clock. */
export function isClockTime(value: unknown): value is string {
  return typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value)
}
