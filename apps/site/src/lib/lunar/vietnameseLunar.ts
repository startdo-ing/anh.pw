/**
 * Pure TypeScript Vietnamese Lunar Calendar (Âm lịch Việt Nam) engine.
 *
 * Uses Hồ Ngọc Đức's UTC+7 (Asia/Ho_Chi_Minh) astronomical algorithm based on
 * Jean Meeus's New Moon & Solar Longitude equations. Operates strictly on
 * integer calendar dates and Julian Day Numbers so SSR and browser produce
 * identical results regardless of host timezone.
 */

export const VIETNAM_TIMEZONE_HOURS = 7
export const LUNAR_MIN_YEAR = 1900
export const LUNAR_MAX_YEAR = 2100

export const THIEN_CAN = [
  "Giáp",
  "Ất",
  "Bính",
  "Đinh",
  "Mậu",
  "Kỷ",
  "Canh",
  "Tân",
  "Nhâm",
  "Quý",
] as const

export const DIA_CHI = [
  "Tý",
  "Sửu",
  "Dần",
  "Mão",
  "Thìn",
  "Tỵ",
  "Ngọ",
  "Mùi",
  "Thân",
  "Dậu",
  "Tuất",
  "Hợi",
] as const

export const DIA_CHI_HOURS = [
  "23:00–01:00",
  "01:00–03:00",
  "03:00–05:00",
  "05:00–07:00",
  "07:00–09:00",
  "09:00–11:00",
  "11:00–13:00",
  "13:00–15:00",
  "15:00–17:00",
  "17:00–19:00",
  "19:00–21:00",
  "21:00–23:00",
] as const

/** 24 Solar Terms (Tiết Khí) indexed by floor(sunLongitude / 15°), starting at 0° Xuân Phân. */
export const TIET_KHI_24 = [
  "Xuân Phân",
  "Thanh Minh",
  "Cốc Vũ",
  "Lập Hạ",
  "Tiểu Mãn",
  "Mang Chủng",
  "Hạ Chí",
  "Tiểu Thử",
  "Đại Thử",
  "Lập Thu",
  "Xử Thử",
  "Bạch Lộ",
  "Thu Phân",
  "Hàn Lộ",
  "Sương Giáng",
  "Lập Đông",
  "Tiểu Tuyết",
  "Đại Tuyết",
  "Đông Chí",
  "Tiểu Hàn",
  "Đại Hàn",
  "Lập Xuân",
  "Vũ Thủy",
  "Kinh Trập",
] as const

const HOANG_DAO_OFFSETS = [0, 1, 4, 5, 7, 10] as const

const TWELVE_HOUR_STARS = [
  { vi: "Thanh Long", zh: "青龙", en: "Azure Dragon", auspicious: true },
  { vi: "Minh Đường", zh: "明堂", en: "Bright Hall", auspicious: true },
  { vi: "Thiên Hình", zh: "天刑", en: "Heavenly Punishment", auspicious: false },
  { vi: "Chu Tước", zh: "朱雀", en: "Vermilion Bird", auspicious: false },
  { vi: "Kim Quỹ", zh: "金匮", en: "Golden Coffer", auspicious: true },
  { vi: "Bảo Quang", zh: "宝光", en: "Precious Light", auspicious: true },
  { vi: "Bạch Hổ", zh: "白虎", en: "White Tiger", auspicious: false },
  { vi: "Ngọc Đường", zh: "玉堂", en: "Jade Hall", auspicious: true },
  { vi: "Thiên Lao", zh: "天牢", en: "Heavenly Prison", auspicious: false },
  { vi: "Nguyên Vũ", zh: "玄武", en: "Black Tortoise", auspicious: false },
  { vi: "Tư Mệnh", zh: "司命", en: "Life Governor", auspicious: true },
  { vi: "Câu Trận", zh: "勾陈", en: "Hook Array", auspicious: false },
] as const

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/

export interface SolarDateParts {
  year: number
  month: number
  day: number
}

export interface SolarDateResult extends SolarDateParts {
  dateStr: string
  jd: number
}

export interface LunarDateInfo {
  solarYear: number
  solarMonth: number
  solarDay: number
  lunarYear: number
  lunarMonth: number
  lunarDay: number
  isLeapMonth: boolean
  monthLength: 29 | 30
  jd: number
}

export interface HoangDaoHour {
  chi: (typeof DIA_CHI)[number]
  timeRange: (typeof DIA_CHI_HOURS)[number]
}

export interface DayChiHourSlot extends HoangDaoHour {
  chiIndex: number
  startHour: number
  endHour: number
  /** Outer big ring = Day (05:00–17:00, Mão..Thân), inner small ring = Night (17:00–05:00, Dậu..Dần). */
  ring: "day" | "night"
  isAuspicious: boolean
  starVi: string
  starZh: string
  starEn: string
}

export interface DayLunarAlmanac extends LunarDateInfo {
  solarDateStr: string
  lunarMonthLabel: string
  lunarShortLabel: string
  monthLengthLabel: "Đủ" | "Thiếu"
  canChiYear: string
  canChiMonth: string
  canChiDay: string
  tietKhi: (typeof TIET_KHI_24)[number]
  hoangDaoHours: HoangDaoHour[]
  isMung1: boolean
  isRam: boolean
  lunarHoliday: string | null
}

export interface CompactLunarCell {
  label: string
  isMung1: boolean
  isRam: boolean
  holiday: string | null
  shortTitle: string
}

export interface LunarYearlyOccurrence {
  lunarYear: number
  canChiYear: string
  lunarMonth: number
  lunarDay: number
  resolvedLunarDay: number
  adjustedTo29: boolean
  solarDateStr: string
  solarYear: number
  solarMonth: number
  solarDay: number
  weekdayIndex: number // 0 = Sun .. 6 = Sat
  isWeekend: boolean
}

export interface LunarMilestoneOccurrence {
  kind: "mung1" | "ram" | "holiday"
  title: string
  lunarLabel: string
  solarDateStr: string
  daysUntil: number
}

const TRADITIONAL_LUNAR_HOLIDAYS: Record<string, string> = {
  "1-1": "Mùng 1 Tết Nguyên Đán",
  "2-1": "Mùng 2 Tết",
  "3-1": "Mùng 3 Tết",
  "15-1": "Tết Nguyên Tiêu (Rằm tháng Giêng)",
  "3-3": "Tết Hàn Thực",
  "10-3": "Giỗ Tổ Hùng Vương",
  "15-4": "Lễ Phật Đản",
  "5-5": "Tết Đoan Ngọ",
  "15-7": "Lễ Vu Lan (Rằm tháng Bảy)",
  "15-8": "Tết Trung Thu",
  "23-12": "Ông Công Ông Táo",
}

const MAJOR_UPCOMING_HOLIDAY_KEYS = new Set<string>([
  "1-1",
  "15-1",
  "10-3",
  "15-4",
  "5-5",
  "15-7",
  "15-8",
  "23-12",
])

/** Check if Gregorian (year, month, day) is a real calendar date. */
export function isValidSolarDate(year: number, month: number, day: number): boolean {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return false
  if (month < 1 || month > 12 || day < 1 || day > 31) return false
  const daysInMonth = getDaysInSolarMonth(year, month)
  return day <= daysInMonth
}

export function getDaysInSolarMonth(year: number, month: number): number {
  if (month === 2) {
    const isLeap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0
    return isLeap ? 29 : 28
  }
  if (month === 4 || month === 6 || month === 9 || month === 11) return 30
  return 31
}

export function parseIsoDateParts(dateStr: string): SolarDateParts | null {
  const match = ISO_DATE_RE.exec(dateStr.trim())
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  if (!isValidSolarDate(year, month, day)) return null
  return { year, month, day }
}

export function formatIsoDateParts(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`
}

/** Convert Gregorian/Julian calendar date to Julian Day Number. */
export function jdFromDate(day: number, month: number, year: number): number {
  const a = Math.floor((14 - month) / 12)
  const y = year + 4800 - a
  const m = month + 12 * a - 3
  let jd =
    day +
    Math.floor((153 * m + 2) / 5) +
    365 * y +
    Math.floor(y / 4) -
    Math.floor(y / 100) +
    Math.floor(y / 400) -
    32045
  if (jd < 2299161) {
    jd = day + Math.floor((153 * m + 2) / 5) + 365 * y + Math.floor(y / 4) - 32083
  }
  return jd
}

/** Convert Julian Day Number back to Gregorian/Julian calendar date. */
export function jdToDate(jd: number): SolarDateParts {
  let a: number
  let b: number
  let c: number
  if (jd > 2299160) {
    a = jd + 32044
    b = Math.floor((4 * a + 3) / 146097)
    c = a - Math.floor((b * 146097) / 4)
  } else {
    b = 0
    c = jd + 32082
  }
  const d = Math.floor((4 * c + 3) / 1461)
  const e = c - Math.floor((1461 * d) / 4)
  const m = Math.floor((5 * e + 2) / 153)
  const day = e - Math.floor((153 * m + 2) / 5) + 1
  const month = m + 3 - 12 * Math.floor(m / 10)
  const year = b * 100 + d - 4800 + Math.floor(m / 10)
  return { day, month, year }
}

/** Day of week from Julian Day Number (0 = Sun, 1 = Mon, ..., 6 = Sat). */
export function weekdayFromJd(jd: number): number {
  return (jd + 1) % 7
}

/** Shift an ISO date string by `deltaDays` days using Julian Day Number math. */
export function addDaysIso(dateStr: string, deltaDays: number): string | null {
  const parts = parseIsoDateParts(dateStr)
  if (!parts) return null
  const next = jdToDate(jdFromDate(parts.day, parts.month, parts.year) + deltaDays)
  return formatIsoDateParts(next.year, next.month, next.day)
}

/** Difference in whole calendar days: `targetDateStr - baseDateStr`. */
export function diffDaysIso(targetDateStr: string, baseDateStr: string): number | null {
  const target = parseIsoDateParts(targetDateStr)
  const base = parseIsoDateParts(baseDateStr)
  if (!target || !base) return null
  return (
    jdFromDate(target.day, target.month, target.year) - jdFromDate(base.day, base.month, base.year)
  )
}

/** Compute the local Julian Day Number of the k-th New Moon since 1900-01-01. */
function getNewMoonDay(k: number, timeZone = VIETNAM_TIMEZONE_HOURS): number {
  const T = k / 1236.85
  const T2 = T * T
  const T3 = T2 * T
  const dr = Math.PI / 180
  let jd1 = 2415020.75933 + 29.53058868 * k + 0.0001178 * T2 - 0.000000155 * T3
  jd1 += 0.00033 * Math.sin((166.56 + 132.87 * T - 0.009173 * T2) * dr)
  const M = 359.2242 + 29.10535608 * k - 0.0000333 * T2 - 0.00000347 * T3
  const Mpr = 306.0253 + 385.81691806 * k + 0.0107306 * T2 + 0.00001236 * T3
  const F = 21.2964 + 390.67050646 * k - 0.0016528 * T2 - 0.00000239 * T3
  let C1 = (0.1734 - 0.000393 * T) * Math.sin(M * dr) + 0.0021 * Math.sin(2 * dr * M)
  C1 = C1 - 0.4068 * Math.sin(Mpr * dr) + 0.0161 * Math.sin(dr * 2 * Mpr)
  C1 = C1 - 0.0004 * Math.sin(dr * 3 * Mpr)
  C1 = C1 + 0.0104 * Math.sin(dr * 2 * F) - 0.0051 * Math.sin(dr * (M + Mpr))
  C1 = C1 - 0.0074 * Math.sin(dr * (M - Mpr)) + 0.0004 * Math.sin(dr * (2 * F + M))
  C1 = C1 - 0.0004 * Math.sin(dr * (2 * F - M)) - 0.0006 * Math.sin(dr * (2 * F + Mpr))
  C1 = C1 + 0.001 * Math.sin(dr * (2 * F - Mpr)) + 0.0005 * Math.sin(dr * (2 * Mpr + M))
  const deltat =
    T < -11
      ? 0.001 + 0.000839 * T + 0.0002261 * T2 - 0.00000845 * T3 - 0.000000081 * T * T3
      : -0.000278 + 0.000265 * T + 0.000262 * T2
  const jdNew = jd1 + C1 - deltat
  return Math.floor(jdNew + 0.5 + timeZone / 24)
}

/** Sun's apparent ecliptic longitude in radians [0, 2π) at local midnight of `jdn`. */
function getSunLongitudeRadians(jdn: number, timeZone = VIETNAM_TIMEZONE_HOURS): number {
  const T = (jdn - 2451545.5 - timeZone / 24) / 36525
  const T2 = T * T
  const dr = Math.PI / 180
  const M = 357.5291 + 35999.0503 * T - 0.0001559 * T2 - 0.00000048 * T * T2
  const L0 = 280.46645 + 36000.76983 * T + 0.0003032 * T2
  let DL = (1.9146 - 0.004817 * T - 0.000014 * T2) * Math.sin(dr * M)
  DL += (0.019993 - 0.000101 * T) * Math.sin(dr * 2 * M) + 0.00029 * Math.sin(dr * 3 * M)
  let L = (L0 + DL) * dr
  L -= Math.PI * 2 * Math.floor(L / (Math.PI * 2))
  return L
}

/** Major Solar Term (12 Trung Khí) index 0..11 at local midnight of `jdn`. */
function getSunLongitudeSector12(jdn: number, timeZone = VIETNAM_TIMEZONE_HOURS): number {
  return Math.floor((getSunLongitudeRadians(jdn, timeZone) / Math.PI) * 6)
}

/** Find the start JDN of lunar month 11 (containing Winter Solstice) for Solar year `yy`. */
function getLunarMonth11(yy: number, timeZone = VIETNAM_TIMEZONE_HOURS): number {
  const off = jdFromDate(31, 12, yy) - 2415021
  const k = Math.floor(off / 29.530588853)
  let nm = getNewMoonDay(k, timeZone)
  const sunLong = getSunLongitudeSector12(nm, timeZone)
  if (sunLong >= 9) {
    nm = getNewMoonDay(k - 1, timeZone)
  }
  return nm
}

/** Find the offset (1..13) of the leap month starting from lunar month 11 (`a11`). */
function getLeapMonthOffset(a11: number, timeZone = VIETNAM_TIMEZONE_HOURS): number {
  const k = Math.floor((a11 - 2415021.076998695) / 29.530588853 + 0.5)
  let last = 0
  let i = 1
  let arc = getSunLongitudeSector12(getNewMoonDay(k + i, timeZone), timeZone)
  do {
    last = arc
    i += 1
    arc = getSunLongitudeSector12(getNewMoonDay(k + i, timeZone), timeZone)
  } while (arc !== last && i < 14)
  return i - 1
}

/** Convert Gregorian Solar date (year, month 1..12, day 1..31) to Vietnamese Lunar date (UTC+7). */
export function solarToLunar(
  year: number,
  month: number,
  day: number,
  timeZone = VIETNAM_TIMEZONE_HOURS,
): LunarDateInfo {
  const dayNumber = jdFromDate(day, month, year)
  const k = Math.floor((dayNumber - 2415021.076998695) / 29.530588853)
  let monthStart = getNewMoonDay(k + 1, timeZone)
  let monthIndex = k + 1
  if (monthStart > dayNumber) {
    monthStart = getNewMoonDay(k, timeZone)
    monthIndex = k
  }
  const nextMonthStart = getNewMoonDay(monthIndex + 1, timeZone)
  const monthLength = (nextMonthStart - monthStart === 30 ? 30 : 29) as 29 | 30

  let a11 = getLunarMonth11(year, timeZone)
  let b11 = a11
  let lunarYear: number
  if (a11 >= monthStart) {
    lunarYear = year
    a11 = getLunarMonth11(year - 1, timeZone)
  } else {
    lunarYear = year + 1
    b11 = getLunarMonth11(year + 1, timeZone)
  }

  const lunarDay = dayNumber - monthStart + 1
  const diff = Math.floor((monthStart - a11) / 29)
  let isLeapMonth = false
  let lunarMonth = diff + 11

  if (b11 - a11 > 365) {
    const leapMonthDiff = getLeapMonthOffset(a11, timeZone)
    if (diff >= leapMonthDiff) {
      lunarMonth = diff + 10
      if (diff === leapMonthDiff) {
        isLeapMonth = true
      }
    }
  }

  if (lunarMonth > 12) {
    lunarMonth -= 12
  }
  if (lunarMonth >= 11 && diff < 4) {
    lunarYear -= 1
  }

  return {
    solarYear: year,
    solarMonth: month,
    solarDay: day,
    lunarYear,
    lunarMonth,
    lunarDay,
    isLeapMonth,
    monthLength,
    jd: dayNumber,
  }
}

/** Return the leap month number (1..12) of `lunarYear`, or `null` if it has no leap month. */
export function getLeapMonthOfLunarYear(
  lunarYear: number,
  timeZone = VIETNAM_TIMEZONE_HOURS,
): number | null {
  if (!Number.isInteger(lunarYear) || lunarYear < LUNAR_MIN_YEAR || lunarYear > LUNAR_MAX_YEAR) {
    return null
  }
  const prev11 = getLunarMonth11(lunarYear - 1, timeZone)
  const curr11 = getLunarMonth11(lunarYear, timeZone)
  if (curr11 - prev11 > 365) {
    const leapOff = getLeapMonthOffset(prev11, timeZone)
    if (leapOff >= 3) {
      return leapOff - 2
    }
  }
  const next11 = getLunarMonth11(lunarYear + 1, timeZone)
  if (next11 - curr11 > 365) {
    const leapOff = getLeapMonthOffset(curr11, timeZone)
    if (leapOff === 1 || leapOff === 2) {
      return leapOff + 10
    }
  }
  return null
}

function resolveLunarMonthBounds(
  lunarYear: number,
  lunarMonth: number,
  isLeapMonth: boolean,
  timeZone = VIETNAM_TIMEZONE_HOURS,
): { monthStart: number; monthLength: 29 | 30 } | null {
  if (
    !Number.isInteger(lunarYear) ||
    !Number.isInteger(lunarMonth) ||
    lunarYear < LUNAR_MIN_YEAR ||
    lunarYear > LUNAR_MAX_YEAR ||
    lunarMonth < 1 ||
    lunarMonth > 12
  ) {
    return null
  }

  let a11: number
  let b11: number
  if (lunarMonth < 11) {
    a11 = getLunarMonth11(lunarYear - 1, timeZone)
    b11 = getLunarMonth11(lunarYear, timeZone)
  } else {
    a11 = getLunarMonth11(lunarYear, timeZone)
    b11 = getLunarMonth11(lunarYear + 1, timeZone)
  }

  const k = Math.floor(0.5 + (a11 - 2415021.076998695) / 29.530588853)
  let off = lunarMonth - 11
  if (off < 0) {
    off += 12
  }

  if (b11 - a11 > 365) {
    const leapOff = getLeapMonthOffset(a11, timeZone)
    let leapMonth = leapOff - 2
    if (leapMonth < 0) {
      leapMonth += 12
    }
    if (isLeapMonth && lunarMonth !== leapMonth) {
      return null
    }
    if (isLeapMonth || off >= leapOff) {
      off += 1
    }
  } else if (isLeapMonth) {
    return null
  }

  const monthStart = getNewMoonDay(k + off, timeZone)
  const nextMonthStart = getNewMoonDay(k + off + 1, timeZone)
  const monthLength = (nextMonthStart - monthStart === 30 ? 30 : 29) as 29 | 30
  return { monthStart, monthLength }
}

/** Return the length (29 or 30 days) of a given Lunar month, or `null` if invalid/non-existent leap month. */
export function getLunarMonthLength(
  lunarYear: number,
  lunarMonth: number,
  isLeapMonth = false,
  timeZone = VIETNAM_TIMEZONE_HOURS,
): 29 | 30 | null {
  const bounds = resolveLunarMonthBounds(lunarYear, lunarMonth, isLeapMonth, timeZone)
  return bounds ? bounds.monthLength : null
}

/** Convert Vietnamese Lunar date to Gregorian Solar date (UTC+7). Returns `null` if invalid. */
export function lunarToSolar(
  lunarYear: number,
  lunarMonth: number,
  lunarDay: number,
  isLeapMonth = false,
  timeZone = VIETNAM_TIMEZONE_HOURS,
): SolarDateResult | null {
  if (!Number.isInteger(lunarDay) || lunarDay < 1 || lunarDay > 30) {
    return null
  }
  const bounds = resolveLunarMonthBounds(lunarYear, lunarMonth, isLeapMonth, timeZone)
  if (!bounds || lunarDay > bounds.monthLength) {
    return null
  }
  const jd = bounds.monthStart + lunarDay - 1
  const solar = jdToDate(jd)
  return {
    ...solar,
    dateStr: formatIsoDateParts(solar.year, solar.month, solar.day),
    jd,
  }
}

export function getCanChiYear(lunarYear: number): string {
  const can = THIEN_CAN[(((lunarYear + 6) % 10) + 10) % 10]
  const chi = DIA_CHI[(((lunarYear + 8) % 12) + 12) % 12]
  return `${can} ${chi}`
}

export function getCanChiMonth(lunarYear: number, lunarMonth: number, isLeapMonth = false): string {
  const can = THIEN_CAN[(((lunarYear * 12 + lunarMonth + 3) % 10) + 10) % 10]
  const chi = DIA_CHI[(((lunarMonth + 1) % 12) + 12) % 12]
  return isLeapMonth ? `${can} ${chi} (nhuận)` : `${can} ${chi}`
}

export function getCanChiDay(jd: number): string {
  const can = THIEN_CAN[(((jd + 9) % 10) + 10) % 10]
  const chi = DIA_CHI[(((jd + 1) % 12) + 12) % 12]
  return `${can} ${chi}`
}

export function getVietnameseLunarMonthName(lunarMonth: number, isLeapMonth = false): string {
  const base =
    lunarMonth === 1 ? "Tháng Giêng" : lunarMonth === 12 ? "Tháng Chạp" : `Tháng ${lunarMonth}`
  return isLeapMonth ? `${base} nhuận` : base
}

export function getTietKhiForJd(
  jd: number,
  timeZone = VIETNAM_TIMEZONE_HOURS,
): (typeof TIET_KHI_24)[number] {
  const longitude = getSunLongitudeRadians(jd + 1, timeZone)
  const index = Math.floor((longitude / Math.PI) * 12) % 24
  return TIET_KHI_24[index]
}

export function getDayChiHoursForJd(jd: number): DayChiHourSlot[] {
  const dayChiIndex = (((jd + 1) % 12) + 12) % 12
  const base = (((dayChiIndex % 6) + 4) % 6) * 2
  return DIA_CHI.map((chi, chiIndex) => {
    const starOffset = (((chiIndex - base) % 12) + 12) % 12
    const star = TWELVE_HOUR_STARS[starOffset]
    return {
      chi,
      chiIndex,
      timeRange: DIA_CHI_HOURS[chiIndex],
      startHour: (chiIndex * 2 + 23) % 24,
      endHour: (chiIndex * 2 + 1) % 24,
      ring: chiIndex >= 3 && chiIndex <= 8 ? "day" : "night",
      isAuspicious: star.auspicious,
      starVi: star.vi,
      starZh: star.zh,
      starEn: star.en,
    }
  })
}

export function getHoangDaoHoursForJd(jd: number): HoangDaoHour[] {
  const dayChiIndex = (((jd + 1) % 12) + 12) % 12
  const base = (((dayChiIndex % 6) + 4) % 6) * 2
  const indices = HOANG_DAO_OFFSETS.map((offset) => (base + offset) % 12).sort((a, b) => a - b)
  return indices.map((chiIdx) => ({
    chi: DIA_CHI[chiIdx],
    timeRange: DIA_CHI_HOURS[chiIdx],
  }))
}

export function getVietnameseLunarHoliday(lunar: LunarDateInfo): string | null {
  if (lunar.isLeapMonth) return null
  if (lunar.lunarMonth === 12 && lunar.lunarDay === lunar.monthLength) {
    return "Giao Thừa (Tất Niên)"
  }
  return TRADITIONAL_LUNAR_HOLIDAYS[`${lunar.lunarDay}-${lunar.lunarMonth}`] ?? null
}

export function getDayLunarAlmanac(
  dateStr: string,
  timeZone = VIETNAM_TIMEZONE_HOURS,
): DayLunarAlmanac | null {
  const parts = parseIsoDateParts(dateStr)
  if (!parts) return null
  const lunar = solarToLunar(parts.year, parts.month, parts.day, timeZone)
  const lunarMonthLabel = getVietnameseLunarMonthName(lunar.lunarMonth, lunar.isLeapMonth)
  const paddedDay = String(lunar.lunarDay).padStart(2, "0")
  const paddedMonth = String(lunar.lunarMonth).padStart(2, "0")
  const lunarShortLabel = `${paddedDay}/${paddedMonth}${lunar.isLeapMonth ? "N" : ""}`

  return {
    ...lunar,
    solarDateStr: formatIsoDateParts(parts.year, parts.month, parts.day),
    lunarMonthLabel,
    lunarShortLabel,
    monthLengthLabel: lunar.monthLength === 30 ? "Đủ" : "Thiếu",
    canChiYear: getCanChiYear(lunar.lunarYear),
    canChiMonth: getCanChiMonth(lunar.lunarYear, lunar.lunarMonth, lunar.isLeapMonth),
    canChiDay: getCanChiDay(lunar.jd),
    tietKhi: getTietKhiForJd(lunar.jd, timeZone),
    hoangDaoHours: getHoangDaoHoursForJd(lunar.jd),
    isMung1: lunar.lunarDay === 1,
    isRam: lunar.lunarDay === 15,
    lunarHoliday: getVietnameseLunarHoliday(lunar),
  }
}

export function formatCompactLunarCell(
  lunar: LunarDateInfo,
  isFirstSolarDayOfMonth = false,
): CompactLunarCell {
  const isMung1 = lunar.lunarDay === 1
  const isRam = lunar.lunarDay === 15
  const holiday = getVietnameseLunarHoliday(lunar)
  const showMonth = isMung1 || isFirstSolarDayOfMonth
  const label = showMonth
    ? `${lunar.lunarDay}/${lunar.lunarMonth}${lunar.isLeapMonth ? "N" : ""}`
    : `${lunar.lunarDay}`
  const shortTitle = `${String(lunar.lunarDay).padStart(2, "0")}/${String(lunar.lunarMonth).padStart(2, "0")}${lunar.isLeapMonth ? " nhuận" : ""} ÂL (${getCanChiYear(lunar.lunarYear)})${holiday ? ` · ${holiday}` : ""}`

  return {
    label,
    isMung1,
    isRam,
    holiday,
    shortTitle,
  }
}

/**
 * Compute the next `count` yearly Gregorian occurrences for a recurring Lunar (day, month).
 * Handles short 29-day lunar months ("tháng thiếu") when `lunarDay === 30`.
 */
export function resolveNextLunarOccurrences(options: {
  lunarMonth: number
  lunarDay: number
  fromSolarYear: number
  count?: number
  shortMonthFallback?: "last_day" | "skip"
  timeZone?: number
}): LunarYearlyOccurrence[] {
  const {
    lunarMonth,
    lunarDay,
    fromSolarYear,
    count = 5,
    shortMonthFallback = "last_day",
    timeZone = VIETNAM_TIMEZONE_HOURS,
  } = options

  if (
    !Number.isInteger(lunarMonth) ||
    lunarMonth < 1 ||
    lunarMonth > 12 ||
    !Number.isInteger(lunarDay) ||
    lunarDay < 1 ||
    lunarDay > 30 ||
    count <= 0
  ) {
    return []
  }

  const results: LunarYearlyOccurrence[] = []
  let cursorLunarYear = Math.max(LUNAR_MIN_YEAR, fromSolarYear - 1)
  const maxCursor = Math.min(LUNAR_MAX_YEAR, fromSolarYear + count + 10)

  while (results.length < count && cursorLunarYear <= maxCursor) {
    const length = getLunarMonthLength(cursorLunarYear, lunarMonth, false, timeZone)
    if (length !== null) {
      let resolvedDay = lunarDay
      let adjustedTo29 = false
      if (lunarDay > length) {
        if (shortMonthFallback === "skip") {
          cursorLunarYear += 1
          continue
        }
        resolvedDay = length
        adjustedTo29 = true
      }

      const solar = lunarToSolar(cursorLunarYear, lunarMonth, resolvedDay, false, timeZone)
      if (solar && solar.year >= fromSolarYear) {
        const weekdayIndex = weekdayFromJd(solar.jd)
        results.push({
          lunarYear: cursorLunarYear,
          canChiYear: getCanChiYear(cursorLunarYear),
          lunarMonth,
          lunarDay,
          resolvedLunarDay: resolvedDay,
          adjustedTo29,
          solarDateStr: solar.dateStr,
          solarYear: solar.year,
          solarMonth: solar.month,
          solarDay: solar.day,
          weekdayIndex,
          isWeekend: weekdayIndex === 0 || weekdayIndex === 6,
        })
      }
    }
    cursorLunarYear += 1
  }

  return results
}

/**
 * Scan forward from `fromDateStr` to find the next Mùng 1, next Rằm (15th),
 * and upcoming major Vietnamese Lunar holidays.
 */
export function getUpcomingLunarMilestones(
  fromDateStr: string,
  count = 6,
  timeZone = VIETNAM_TIMEZONE_HOURS,
): LunarMilestoneOccurrence[] {
  const start = parseIsoDateParts(fromDateStr)
  if (!start || count <= 0) return []

  const startJd = jdFromDate(start.day, start.month, start.year)
  const items: LunarMilestoneOccurrence[] = []
  const seenDates = new Set<string>()
  let foundMung1 = false
  let foundRam = false

  for (let offset = 0; offset <= 390 && items.length < count + 4; offset += 1) {
    const jd = startJd + offset
    const solar = jdToDate(jd)
    const lunar = solarToLunar(solar.year, solar.month, solar.day, timeZone)
    const solarDateStr = formatIsoDateParts(solar.year, solar.month, solar.day)
    const lunarLabel = `${String(lunar.lunarDay).padStart(2, "0")}/${String(lunar.lunarMonth).padStart(2, "0")}${lunar.isLeapMonth ? "N" : ""} ÂL`

    const holiday = getVietnameseLunarHoliday(lunar)
    const isMajorHoliday =
      holiday !== null &&
      !lunar.isLeapMonth &&
      (MAJOR_UPCOMING_HOLIDAY_KEYS.has(`${lunar.lunarDay}-${lunar.lunarMonth}`) ||
        (lunar.lunarMonth === 12 && lunar.lunarDay === lunar.monthLength))

    if (isMajorHoliday && holiday && !seenDates.has(solarDateStr)) {
      seenDates.add(solarDateStr)
      items.push({
        kind: "holiday",
        title: holiday,
        lunarLabel,
        solarDateStr,
        daysUntil: offset,
      })
      if (lunar.lunarDay === 1) foundMung1 = true
      if (lunar.lunarDay === 15) foundRam = true
      continue
    }

    if (!foundMung1 && lunar.lunarDay === 1 && !seenDates.has(solarDateStr)) {
      foundMung1 = true
      seenDates.add(solarDateStr)
      items.push({
        kind: "mung1",
        title: `Mùng 1 ${getVietnameseLunarMonthName(lunar.lunarMonth, lunar.isLeapMonth)}`,
        lunarLabel,
        solarDateStr,
        daysUntil: offset,
      })
      continue
    }

    if (!foundRam && lunar.lunarDay === 15 && !seenDates.has(solarDateStr)) {
      foundRam = true
      seenDates.add(solarDateStr)
      items.push({
        kind: "ram",
        title: `Rằm ${getVietnameseLunarMonthName(lunar.lunarMonth, lunar.isLeapMonth)}`,
        lunarLabel,
        solarDateStr,
        daysUntil: offset,
      })
    }
  }

  return items.sort((a, b) => a.daysUntil - b.daysUntil).slice(0, count)
}
