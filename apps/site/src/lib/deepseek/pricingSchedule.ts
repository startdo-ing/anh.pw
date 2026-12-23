export const DEEPSEEK_PRICING_URL = "https://api-docs.deepseek.com/quick_start/pricing/"
export const BEIJING_TIME_ZONE = "Asia/Shanghai"
export const VIETNAM_TIME_ZONE = "Asia/Ho_Chi_Minh"

export const DEEPSEEK_HOLIDAY_YEARS = [2026, 2027] as const

export type DeepSeekRateKind = "peak" | "offpeak"
export type DeepSeekRateReason = "peak-window" | "weekend" | "holiday" | "outside-peak-hours"
export type ChinaHolidayId =
  | "newYear"
  | "springFestival"
  | "qingming"
  | "laborDay"
  | "dragonBoat"
  | "midAutumn"
  | "nationalDay"

export interface ZonedDateTimeParts {
  year: number
  month: number
  day: number
  hour: number
  minute: number
  second: number
  weekday: number
  dateStr: string
  timeStr: string
}

export interface DeepSeekPriceWindow {
  start: string
  end: string
}

export interface DeepSeekModelPrices {
  cacheHit: { offpeak: number; peak: number }
  cacheMiss: { offpeak: number; peak: number }
  output: { offpeak: number; peak: number }
}

export interface DeepSeekPriceSnapshot {
  kind: DeepSeekRateKind
  reason: DeepSeekRateReason
  holidayId: ChinaHolidayId | null
  beijing: ZonedDateTimeParts
  vietnam: ZonedDateTimeParts
  nextChangeAt: Date
  msUntilChange: number
  todayPeakWindowsVietnam: DeepSeekPriceWindow[]
  scheduleVerified: boolean
}

export const DEEPSEEK_MODEL_PRICES = {
  flash: {
    cacheHit: { offpeak: 0.003, peak: 0.006 },
    cacheMiss: { offpeak: 0.15, peak: 0.3 },
    output: { offpeak: 0.6, peak: 1.2 },
  },
  pro: {
    cacheHit: { offpeak: 0.022, peak: 0.044 },
    cacheMiss: { offpeak: 0.66, peak: 1.32 },
    output: { offpeak: 1.98, peak: 3.96 },
  },
} as const satisfies Record<"flash" | "pro", DeepSeekModelPrices>

const PEAK_WINDOWS_BEIJING: DeepSeekPriceWindow[] = [
  { start: "09:00", end: "12:00" },
  { start: "14:00", end: "18:00" },
]

const PEAK_WINDOWS_VIETNAM: DeepSeekPriceWindow[] = [
  { start: "08:00", end: "11:00" },
  { start: "13:00", end: "17:00" },
]

const WEEKDAY_INDEX: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
}

function pad2(value: number): string {
  return String(value).padStart(2, "0")
}

function parseHourMinute(value: string): number {
  const [hour, minute] = value.split(":").map(Number)
  return hour * 60 + minute
}

function addCalendarDays(dateStr: string, days: number): string {
  const [year, month, day] = dateStr.split("-").map(Number)
  const next = new Date(Date.UTC(year, month - 1, day + days, 12, 0, 0))
  return `${next.getUTCFullYear()}-${pad2(next.getUTCMonth() + 1)}-${pad2(next.getUTCDate())}`
}

function beijingDateWeekday(dateStr: string): number {
  return getZonedDateTimeParts(new Date(`${dateStr}T12:00:00+08:00`), BEIJING_TIME_ZONE).weekday
}

function beijingLocalToDate(dateStr: string, hour: number, minute: number): Date {
  const [year, month, day] = dateStr.split("-").map(Number)
  return new Date(Date.UTC(year, month - 1, day, hour - 8, minute, 0, 0))
}

function fillHolidayRange(
  target: Record<string, ChinaHolidayId>,
  start: string,
  end: string,
  holidayId: ChinaHolidayId,
) {
  let cursor = start
  while (cursor <= end) {
    target[cursor] = holidayId
    cursor = addCalendarDays(cursor, 1)
  }
}

function buildChinaHolidayCalendar(): Record<string, ChinaHolidayId> {
  const holidays: Record<string, ChinaHolidayId> = {}
  fillHolidayRange(holidays, "2026-01-01", "2026-01-03", "newYear")
  fillHolidayRange(holidays, "2026-02-15", "2026-02-23", "springFestival")
  fillHolidayRange(holidays, "2026-04-04", "2026-04-06", "qingming")
  fillHolidayRange(holidays, "2026-05-01", "2026-05-05", "laborDay")
  fillHolidayRange(holidays, "2026-06-19", "2026-06-21", "dragonBoat")
  fillHolidayRange(holidays, "2026-09-25", "2026-09-27", "midAutumn")
  fillHolidayRange(holidays, "2026-10-01", "2026-10-07", "nationalDay")
  fillHolidayRange(holidays, "2027-01-01", "2027-01-03", "newYear")
  fillHolidayRange(holidays, "2027-02-05", "2027-02-13", "springFestival")
  fillHolidayRange(holidays, "2027-04-03", "2027-04-05", "qingming")
  fillHolidayRange(holidays, "2027-05-01", "2027-05-05", "laborDay")
  fillHolidayRange(holidays, "2027-06-09", "2027-06-09", "dragonBoat")
  fillHolidayRange(holidays, "2027-09-15", "2027-09-15", "midAutumn")
  fillHolidayRange(holidays, "2027-10-01", "2027-10-07", "nationalDay")
  return holidays
}

const CHINA_PUBLIC_HOLIDAYS = buildChinaHolidayCalendar()

export function getZonedDateTimeParts(date: Date, timeZone: string): ZonedDateTimeParts {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "short",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date)

  const read = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? ""

  const year = Number(read("year"))
  const month = Number(read("month"))
  const day = Number(read("day"))
  let hour = Number(read("hour"))
  if (hour === 24) hour = 0
  const minute = Number(read("minute"))
  const second = Number(read("second"))
  const weekday = WEEKDAY_INDEX[read("weekday")] ?? 0

  return {
    year,
    month,
    day,
    hour,
    minute,
    second,
    weekday,
    dateStr: `${year}-${pad2(month)}-${pad2(day)}`,
    timeStr: `${pad2(hour)}:${pad2(minute)}`,
  }
}

export function getChinaPublicHoliday(dateStr: string): ChinaHolidayId | null {
  return CHINA_PUBLIC_HOLIDAYS[dateStr] ?? null
}

export function isChinaHolidayCalendarVerified(year: number): boolean {
  return (DEEPSEEK_HOLIDAY_YEARS as readonly number[]).includes(year)
}

function isBeijingWeekday(weekday: number): boolean {
  return weekday >= 1 && weekday <= 5
}

function isPeakBeijingMinute(minuteOfDay: number): boolean {
  return PEAK_WINDOWS_BEIJING.some((window) => {
    const start = parseHourMinute(window.start)
    const end = parseHourMinute(window.end)
    return minuteOfDay >= start && minuteOfDay < end
  })
}

function isPeakBeijingDay(dateStr: string, weekday: number): boolean {
  return isBeijingWeekday(weekday) && getChinaPublicHoliday(dateStr) === null
}

function findNextPeakStart(fromDateStr: string, fromMinuteOfDay: number): Date {
  const todayWeekday = beijingDateWeekday(fromDateStr)
  if (isPeakBeijingDay(fromDateStr, todayWeekday)) {
    if (fromMinuteOfDay < parseHourMinute("09:00")) {
      return beijingLocalToDate(fromDateStr, 9, 0)
    }
    if (fromMinuteOfDay < parseHourMinute("14:00")) {
      return beijingLocalToDate(fromDateStr, 14, 0)
    }
  }

  for (let offset = 1; offset <= 21; offset += 1) {
    const dateStr = addCalendarDays(fromDateStr, offset)
    if (isPeakBeijingDay(dateStr, beijingDateWeekday(dateStr))) {
      return beijingLocalToDate(dateStr, 9, 0)
    }
  }

  return beijingLocalToDate(addCalendarDays(fromDateStr, 1), 9, 0)
}

function resolveNextChangeAt(beijing: ZonedDateTimeParts, kind: DeepSeekRateKind): Date {
  const minuteOfDay = beijing.hour * 60 + beijing.minute
  if (kind === "peak") {
    if (minuteOfDay < parseHourMinute("12:00")) {
      return beijingLocalToDate(beijing.dateStr, 12, 0)
    }
    return beijingLocalToDate(beijing.dateStr, 18, 0)
  }
  return findNextPeakStart(beijing.dateStr, minuteOfDay)
}

export function formatCountdown(msUntilChange: number): string {
  const totalMinutes = Math.max(0, Math.ceil(msUntilChange / 60_000))
  const hours = Math.floor(totalMinutes / 60)
  const minutes = totalMinutes % 60
  if (hours <= 0) return `${minutes}m`
  if (minutes === 0) return `${hours}h`
  return `${hours}h ${minutes}m`
}

export function formatUsdPerMillion(value: number): string {
  return `$${value.toFixed(value < 0.01 ? 3 : 2)}`
}

export function getDeepSeekPriceSnapshot(now: Date = new Date()): DeepSeekPriceSnapshot {
  const beijing = getZonedDateTimeParts(now, BEIJING_TIME_ZONE)
  const vietnam = getZonedDateTimeParts(now, VIETNAM_TIME_ZONE)
  const holidayId = getChinaPublicHoliday(beijing.dateStr)
  const minuteOfDay = beijing.hour * 60 + beijing.minute
  const peakDay = isPeakBeijingDay(beijing.dateStr, beijing.weekday)
  const inPeakWindow = peakDay && isPeakBeijingMinute(minuteOfDay)

  let reason: DeepSeekRateReason = "outside-peak-hours"
  if (holidayId) reason = "holiday"
  else if (!isBeijingWeekday(beijing.weekday)) reason = "weekend"
  else if (inPeakWindow) reason = "peak-window"

  const kind: DeepSeekRateKind = inPeakWindow ? "peak" : "offpeak"
  const nextChangeAt = resolveNextChangeAt(beijing, kind)

  return {
    kind,
    reason,
    holidayId,
    beijing,
    vietnam,
    nextChangeAt,
    msUntilChange: Math.max(0, nextChangeAt.getTime() - now.getTime()),
    todayPeakWindowsVietnam: peakDay ? PEAK_WINDOWS_VIETNAM : [],
    scheduleVerified: isChinaHolidayCalendarVerified(beijing.year),
  }
}
