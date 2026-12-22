<script lang="ts">
  import { tick, untrack } from "svelte"
  import {
    Popover,
    PopoverContent,
    PopoverTitle,
    PopoverTrigger,
  } from "@ui-sdk/svelte/popover"
  import { createTranslator, type Locale, localeToDateLocale } from "../lib/i18n"
  import type { MessageKey } from "../lib/i18n/messages"
  import {
    addDaysIso,
    type DayLunarAlmanac,
    DIA_CHI,
    diffDaysIso,
    getCanChiYear,
    getDayLunarAlmanac,
    getLeapMonthOfLunarYear,
    getLunarMonthLength,
    getUpcomingLunarMilestones,
    LUNAR_MAX_YEAR,
    LUNAR_MIN_YEAR,
    type LunarMilestoneOccurrence,
    lunarToSolar,
    parseIsoDateParts,
    resolveNextLunarOccurrences,
    solarToLunar,
    THIEN_CAN,
    TIET_KHI_24,
  } from "../lib/lunar/vietnameseLunar"
  import { getHoChiMinhSunTimes } from "../lib/lunar/sunTimes"

  interface Props {
    open: boolean
    initialDateStr?: string | null
    todayDateStr: string
    locale: Locale
    onClose: () => void
    onOpenInCalendar: (dateStr: string) => void
    onOpenInTimeline: (dateStr: string) => void
    onCreateNoteForDate: (dateStr: string, prefillMarkdown: string) => void
  }

  const {
    open,
    initialDateStr = null,
    todayDateStr,
    locale,
    onClose,
    onOpenInCalendar,
    onOpenInTimeline,
    onCreateNoteForDate,
  }: Props = $props()

  type LookupMode = "solar-to-lunar" | "lunar-to-solar"

  const CAN_EN: Record<(typeof THIEN_CAN)[number], string> = {
    Giáp: "Wood",
    Ất: "Wood",
    Bính: "Fire",
    Đinh: "Fire",
    Mậu: "Earth",
    Kỷ: "Earth",
    Canh: "Metal",
    Tân: "Metal",
    Nhâm: "Water",
    Quý: "Water",
  }
  const CHI_EN: Record<(typeof DIA_CHI)[number], string> = {
    Tý: "Rat",
    Sửu: "Ox",
    Dần: "Tiger",
    Mão: "Rabbit",
    Thìn: "Dragon",
    Tỵ: "Snake",
    Ngọ: "Horse",
    Mùi: "Goat",
    Thân: "Monkey",
    Dậu: "Rooster",
    Tuất: "Dog",
    Hợi: "Pig",
  }
  const CAN_ZH: Record<(typeof THIEN_CAN)[number], string> = {
    Giáp: "甲",
    Ất: "乙",
    Bính: "丙",
    Đinh: "丁",
    Mậu: "戊",
    Kỷ: "己",
    Canh: "庚",
    Tân: "辛",
    Nhâm: "壬",
    Quý: "癸",
  }
  const CHI_ZH: Record<(typeof DIA_CHI)[number], string> = {
    Tý: "子",
    Sửu: "丑",
    Dần: "寅",
    Mão: "卯",
    Thìn: "辰",
    Tỵ: "巳",
    Ngọ: "午",
    Mùi: "未",
    Thân: "申",
    Dậu: "酉",
    Tuất: "戌",
    Hợi: "亥",
  }
  const TIET_KHI_EN: Record<(typeof TIET_KHI_24)[number], string> = {
    "Xuân Phân": "Spring Equinox",
    "Thanh Minh": "Clear and Bright",
    "Cốc Vũ": "Grain Rain",
    "Lập Hạ": "Start of Summer",
    "Tiểu Mãn": "Grain Buds",
    "Mang Chủng": "Grain in Ear",
    "Hạ Chí": "Summer Solstice",
    "Tiểu Thử": "Minor Heat",
    "Đại Thử": "Major Heat",
    "Lập Thu": "Start of Autumn",
    "Xử Thử": "End of Heat",
    "Bạch Lộ": "White Dew",
    "Thu Phân": "Autumn Equinox",
    "Hàn Lộ": "Cold Dew",
    "Sương Giáng": "Frost Descent",
    "Lập Đông": "Start of Winter",
    "Tiểu Tuyết": "Minor Snow",
    "Đại Tuyết": "Major Snow",
    "Đông Chí": "Winter Solstice",
    "Tiểu Hàn": "Minor Cold",
    "Đại Hàn": "Major Cold",
    "Lập Xuân": "Start of Spring",
    "Vũ Thủy": "Rain Water",
    "Kinh Trập": "Awakening of Insects",
  }
  const TIET_KHI_ZH: Record<(typeof TIET_KHI_24)[number], string> = {
    "Xuân Phân": "春分",
    "Thanh Minh": "清明",
    "Cốc Vũ": "谷雨",
    "Lập Hạ": "立夏",
    "Tiểu Mãn": "小满",
    "Mang Chủng": "芒种",
    "Hạ Chí": "夏至",
    "Tiểu Thử": "小暑",
    "Đại Thử": "大暑",
    "Lập Thu": "立秋",
    "Xử Thử": "处暑",
    "Bạch Lộ": "白露",
    "Thu Phân": "秋分",
    "Hàn Lộ": "寒露",
    "Sương Giáng": "霜降",
    "Lập Đông": "立冬",
    "Tiểu Tuyết": "小雪",
    "Đại Tuyết": "大雪",
    "Đông Chí": "冬至",
    "Tiểu Hàn": "小寒",
    "Đại Hàn": "大寒",
    "Lập Xuân": "立春",
    "Vũ Thủy": "雨水",
    "Kinh Trập": "惊蛰",
  }

  const MONTH_HAN_VIET: Record<Locale, readonly string[]> = {
    vi: [
      "",
      "Tháng Giêng",
      "Tháng Hai",
      "Tháng Ba",
      "Tháng Tư",
      "Tháng Năm",
      "Tháng Sáu",
      "Tháng Bảy",
      "Tháng Tám",
      "Tháng Chín",
      "Tháng Mười",
      "Tháng Một",
      "Tháng Chạp",
    ],
    en: [
      "",
      "Giêng",
      "Hai",
      "Ba",
      "Tư",
      "Năm",
      "Sáu",
      "Bảy",
      "Tám",
      "Chín",
      "Mười",
      "Một",
      "Chạp",
    ],
    zh: ["", "正月", "二月", "三月", "四月", "五月", "六月", "七月", "八月", "九月", "十月", "十一月", "腊月"],
  }

  const DAY_HAN_VIET: Record<Locale, readonly string[]> = {
    vi: [
      "",
      "Mùng một",
      "Mùng hai",
      "Mùng ba",
      "Mùng bốn",
      "Mùng năm",
      "Mùng sáu",
      "Mùng bảy",
      "Mùng tám",
      "Mùng chín",
      "Mùng mười",
      "Mười một",
      "Mười hai",
      "Mười ba",
      "Mười bốn",
      "Rằm",
      "Mười sáu",
      "Mười bảy",
      "Mười tám",
      "Mười chín",
      "Hai mươi",
      "Hăm mốt",
      "Hăm hai",
      "Hăm ba",
      "Hăm bốn",
      "Hăm lăm",
      "Hăm sáu",
      "Hăm bảy",
      "Hăm tám",
      "Hăm chín",
      "Ba mươi",
    ],
    en: [
      "",
      "Mùng một",
      "Mùng hai",
      "Mùng ba",
      "Mùng bốn",
      "Mùng năm",
      "Mùng sáu",
      "Mùng bảy",
      "Mùng tám",
      "Mùng chín",
      "Mùng mười",
      "Mười một",
      "Mười hai",
      "Mười ba",
      "Mười bốn",
      "Rằm",
      "Mười sáu",
      "Mười bảy",
      "Mười tám",
      "Mười chín",
      "Hai mươi",
      "Hăm mốt",
      "Hăm hai",
      "Hăm ba",
      "Hăm bốn",
      "Hăm lăm",
      "Hăm sáu",
      "Hăm bảy",
      "Hăm tám",
      "Hăm chín",
      "Ba mươi",
    ],
    zh: [
      "",
      "初一",
      "初二",
      "初三",
      "初四",
      "初五",
      "初六",
      "初七",
      "初八",
      "初九",
      "初十",
      "十一",
      "十二",
      "十三",
      "十四",
      "十五",
      "十六",
      "十七",
      "十八",
      "十九",
      "二十",
      "廿一",
      "廿二",
      "廿三",
      "廿四",
      "廿五",
      "廿六",
      "廿七",
      "廿八",
      "廿九",
      "三十",
    ],
  }

  const HOLIDAY_KEYS: Record<string, MessageKey> = {
    "1-1": "lunar.holidayTet1",
    "2-1": "lunar.holidayTet2",
    "3-1": "lunar.holidayTet3",
    "15-1": "lunar.holidayLantern",
    "3-3": "lunar.holidayColdFood",
    "10-3": "lunar.holidayHungKings",
    "15-4": "lunar.holidayVesak",
    "5-5": "lunar.holidayDoanNgo",
    "15-7": "lunar.holidayVuLan",
    "15-8": "lunar.holidayMidAutumn",
    "23-12": "lunar.holidayKitchenGods",
  }

  const translator = $derived(createTranslator(locale))
  const t = $derived(translator.t)
  const dateLocale = $derived(localeToDateLocale(locale))
  const htmlLang = $derived(translator.htmlLang)

  function localizeCanChi(value: string): string {
    if (locale === "vi") return value
    const leap = /\(nhuận\)\s*$/u.test(value)
    const parts = value.replace(/\s*\(nhuận\)$/u, "").split(/\s+/)
    if (locale === "zh") {
      const stemBranch = parts
        .map(
          (part) =>
            CAN_ZH[part as keyof typeof CAN_ZH] ?? CHI_ZH[part as keyof typeof CHI_ZH] ?? part,
        )
        .join("")
      return leap ? `${stemBranch}（${t("lunar.leapTag")}）` : stemBranch
    }
    const can = parts[0] ? (CAN_EN[parts[0] as keyof typeof CAN_EN] ?? parts[0]) : ""
    const chi = parts[1] ? (CHI_EN[parts[1] as keyof typeof CHI_EN] ?? parts[1]) : ""
    const stemBranch = [can, chi].filter(Boolean).join(" ")
    return leap ? `${stemBranch} (${t("lunar.leapTag")})` : stemBranch
  }

  function localizeChi(chi: string): string {
    if (locale === "zh") return CHI_ZH[chi as keyof typeof CHI_ZH] ?? chi
    if (locale === "en") return CHI_EN[chi as keyof typeof CHI_EN] ?? chi
    return chi
  }

  function localizeTietKhi(name: (typeof TIET_KHI_24)[number]): string {
    if (locale === "en") return TIET_KHI_EN[name]
    if (locale === "zh") return TIET_KHI_ZH[name]
    return name
  }

  function lunarMonthName(month: number, isLeapMonth = false): string {
    const base =
      month === 1
        ? t("lunar.month1")
        : month === 12
          ? t("lunar.month12")
          : t("lunar.monthN", { n: month })
    return isLeapMonth ? t("lunar.monthLeap", { month: base }) : base
  }

  function lunarMonthPickerLabel(month: number): string {
    return t("lunar.monthOption", {
      month: t("lunar.monthN", { n: month }),
      name: MONTH_HAN_VIET[locale][month] ?? "",
    })
  }

  function lunarDayPickerLabel(day: number): string {
    const named = t("lunar.dayOptionNamed", {
      day: t("lunar.dayOption", { day }),
      name: DAY_HAN_VIET[locale][day] ?? "",
    })
    return day === 30 && selectedLunarMonthLength === 29
      ? t("lunar.dayOptionNamedShort", {
          day: t("lunar.dayOption", { day }),
          name: DAY_HAN_VIET[locale][day] ?? "",
        })
      : named
  }

  function formatLunarYearLabel(year: number): string {
    return t("lunar.yearValue", { year, name: localizeCanChi(getCanChiYear(year)) })
  }

  function formatDecadeLabel(start: number, end: number): string {
    return start === end ? String(start) : t("lunar.decadeRange", { start, end })
  }

  function holidayLabel(almanac: DayLunarAlmanac): string | null {
    if (!almanac.lunarHoliday) return null
    if (
      almanac.lunarMonth === 12 &&
      almanac.lunarDay === almanac.monthLength &&
      !almanac.isLeapMonth
    ) {
      return t("lunar.holidayGiaoThua")
    }
    const key = HOLIDAY_KEYS[`${almanac.lunarDay}-${almanac.lunarMonth}`]
    return key ? t(key) : almanac.lunarHoliday
  }

  function formatUtcDate(
    year: number,
    month: number,
    day: number,
    options: Intl.DateTimeFormatOptions,
  ): string {
    return new Intl.DateTimeFormat(dateLocale, { ...options, timeZone: "UTC" }).format(
      new Date(Date.UTC(year, month - 1, day)),
    )
  }

  const lunarMonthOptions = $derived.by(() =>
    Array.from({ length: 12 }, (_, idx) => {
      const m = idx + 1
      return {
        value: m,
        label: lunarMonthPickerLabel(m),
      }
    }),
  )

  const lunarDayOptions = $derived.by(() =>
    Array.from({ length: 30 }, (_, idx) => {
      const day = idx + 1
      return {
        value: day,
        label: lunarDayPickerLabel(day),
      }
    }),
  )

  const lunarYearDecades = $derived.by(() => {
    const decades: { start: number; end: number }[] = []
    for (let start = LUNAR_MIN_YEAR; start <= LUNAR_MAX_YEAR; start += 10) {
      decades.push({ start, end: Math.min(start + 9, LUNAR_MAX_YEAR) })
    }
    return decades
  })

  const yearsInSelectedDecade = $derived.by(() => {
    const start = Math.max(yearPickerDecade, LUNAR_MIN_YEAR)
    const end = Math.min(yearPickerDecade + 9, LUNAR_MAX_YEAR)
    const years: number[] = []
    for (let year = start; year <= end; year += 1) years.push(year)
    return years
  })

  function resolveInitialSolar(): string {
    const candidate = initialDateStr ?? todayDateStr
    return parseIsoDateParts(candidate) ? candidate : todayDateStr
  }

  const initSolar = untrack(() => resolveInitialSolar())
  const initParts = parseIsoDateParts(initSolar)
  const initLunar = initParts ? solarToLunar(initParts.year, initParts.month, initParts.day) : null

  let mode = $state<LookupMode>("solar-to-lunar")
  let solarInput = $state(initSolar)
  let lunarYearInput = $state(initLunar?.lunarYear ?? 2026)
  let lunarMonthInput = $state(initLunar?.lunarMonth ?? 1)
  let lunarDayInput = $state(initLunar?.lunarDay ?? 1)
  let lunarLeapInput = $state(initLunar?.isLeapMonth ?? false)
  let showHoangDao = $state(false)
  let yearPickerOpen = $state(false)
  let yearPickerLayer = $state<"decade" | "year">("decade")
  let yearPickerDecade = $state(Math.floor((initLunar?.lunarYear ?? 2026) / 10) * 10)

  /** Seed the converter to a specific Gregorian ISO date string ("YYYY-MM-DD"). */
  export function seedDate(dateStr: string) {
    const parts = parseIsoDateParts(dateStr)
    const normalized = parts ? dateStr : todayDateStr
    const validParts = parseIsoDateParts(normalized)
    solarInput = normalized
    if (validParts) {
      const lunar = solarToLunar(validParts.year, validParts.month, validParts.day)
      lunarYearInput = lunar.lunarYear
      lunarMonthInput = lunar.lunarMonth
      lunarDayInput = lunar.lunarDay
      lunarLeapInput = lunar.isLeapMonth
    }
  }

  const leapMonthForSelectedYear = $derived(getLeapMonthOfLunarYear(lunarYearInput))
  const canToggleLeapMonth = $derived(leapMonthForSelectedYear === lunarMonthInput)
  const effectiveLunarLeap = $derived(canToggleLeapMonth && lunarLeapInput)

  const selectedLunarMonthLength = $derived(
    getLunarMonthLength(lunarYearInput, lunarMonthInput, effectiveLunarLeap),
  )

  const lunarToSolarResolution = $derived.by(() => {
    if (mode !== "lunar-to-solar") return null
    return lunarToSolar(lunarYearInput, lunarMonthInput, lunarDayInput, effectiveLunarLeap)
  })

  const activeSolarDateStr = $derived.by(() => {
    if (mode === "solar-to-lunar") {
      return parseIsoDateParts(solarInput) ? solarInput : null
    }
    return lunarToSolarResolution?.dateStr ?? null
  })

  const almanac = $derived(activeSolarDateStr ? getDayLunarAlmanac(activeSolarDateStr) : null)

  const lunarInputError = $derived.by(() => {
    if (mode !== "lunar-to-solar") return null
    if (
      !Number.isInteger(lunarYearInput) ||
      lunarYearInput < LUNAR_MIN_YEAR ||
      lunarYearInput > LUNAR_MAX_YEAR
    ) {
      return t("lunar.yearRangeError", { min: LUNAR_MIN_YEAR, max: LUNAR_MAX_YEAR })
    }
    if (selectedLunarMonthLength === 29 && lunarDayInput === 30) {
      return t("lunar.shortMonthError", {
        month: lunarMonthName(lunarMonthInput, effectiveLunarLeap),
        year: lunarYearInput,
      })
    }
    if (!lunarToSolarResolution) {
      return t("lunar.invalidDate")
    }
    return null
  })

  const formattedSolarLong = $derived.by(() => {
    if (!almanac) return ""
    return formatUtcDate(almanac.solarYear, almanac.solarMonth, almanac.solarDay, {
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric",
    })
  })

  const formattedSolarInput = $derived.by(() => {
    const parts = parseIsoDateParts(solarInput)
    if (!parts) return solarInput
    return formatUtcDate(parts.year, parts.month, parts.day, {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    })
  })

  const relativeDaysLabel = $derived.by(() => {
    if (!activeSolarDateStr) return ""
    const diff = diffDaysIso(activeSolarDateStr, todayDateStr)
    if (diff === null) return ""
    if (diff === 0) return t("lunar.today")
    if (diff === 1) return t("lunar.tomorrow")
    if (diff === -1) return t("lunar.yesterday")
    return diff > 0
      ? t("lunar.inDays", { count: diff })
      : t("lunar.daysAgo", { count: Math.abs(diff) })
  })

  const isRelativeToday = $derived(activeSolarDateStr === todayDateStr)
  const localizedHoliday = $derived(almanac ? holidayLabel(almanac) : null)
  const lunarMonthLengthLabel = $derived(
    almanac ? (almanac.monthLength === 30 ? t("lunar.monthFull") : t("lunar.monthShort")) : "",
  )
  const localizedLunarMonthLabel = $derived(
    almanac ? lunarMonthName(almanac.lunarMonth, almanac.isLeapMonth) : "",
  )
  const localizedCanChiYear = $derived(almanac ? localizeCanChi(almanac.canChiYear) : "")
  const localizedCanChiDay = $derived(almanac ? localizeCanChi(almanac.canChiDay) : "")
  const localizedCanChiMonth = $derived.by(() => {
    if (!almanac) return ""
    if (locale !== "vi") return localizeCanChi(almanac.canChiMonth)
    if (!almanac.isLeapMonth) return almanac.canChiMonth
    return almanac.canChiMonth.replace(/\s*\(nhuận\)$/u, ` (${t("lunar.leapTag")})`)
  })
  const localizedTietKhi = $derived(almanac ? localizeTietKhi(almanac.tietKhi) : "")
  const sunTimes = $derived(
    almanac ? getHoChiMinhSunTimes(almanac.solarYear, almanac.solarMonth, almanac.solarDay) : null,
  )

  const upcomingMilestones = $derived(getUpcomingLunarMilestones(todayDateStr, 6))

  const nextFiveYearsOccurrences = $derived.by(() => {
    if (mode === "lunar-to-solar" && lunarInputError) return []
    const baseParts = parseIsoDateParts(todayDateStr)
    const fromYear = baseParts?.year ?? 2026
    const targetMonth = almanac ? almanac.lunarMonth : lunarMonthInput
    const targetDay = almanac ? almanac.lunarDay : lunarDayInput
    return resolveNextLunarOccurrences({
      lunarMonth: targetMonth,
      lunarDay: targetDay,
      fromSolarYear: fromYear,
      count: 5,
      shortMonthFallback: "last_day",
    })
  })

  const recurrenceBadgeLabel = $derived.by(() => {
    const m = almanac ? almanac.lunarMonth : lunarMonthInput
    const d = almanac ? almanac.lunarDay : lunarDayInput
    const leap = almanac ? almanac.isLeapMonth : effectiveLunarLeap
    return `${formatLunarDateLabel(d, m, leap)} ${t("lunar.lunarAbbr")}`
  })

  function switchMode(nextMode: LookupMode) {
    if (nextMode === mode) return
    if (nextMode === "lunar-to-solar" && almanac) {
      lunarYearInput = almanac.lunarYear
      lunarMonthInput = almanac.lunarMonth
      lunarDayInput = almanac.lunarDay
      lunarLeapInput = almanac.isLeapMonth
    } else if (nextMode === "solar-to-lunar" && activeSolarDateStr) {
      solarInput = activeSolarDateStr
    }
    mode = nextMode
  }

  function stepSolarDays(delta: number) {
    const base = parseIsoDateParts(solarInput) ? solarInput : todayDateStr
    const shifted = addDaysIso(base, delta)
    if (shifted) {
      seedDate(shifted)
    }
  }

  function selectSolarDate(dateStr: string) {
    seedDate(dateStr)
    mode = "solar-to-lunar"
  }

  function handleLunarMonthChange(nextMonth: number) {
    lunarMonthInput = nextMonth
    if (leapMonthForSelectedYear !== nextMonth) {
      lunarLeapInput = false
    }
  }

  function selectLunarYear(year: number) {
    lunarYearInput = year
    if (getLeapMonthOfLunarYear(year) !== lunarMonthInput) {
      lunarLeapInput = false
    }
    yearPickerOpen = false
  }

  function openYearDecade(start: number) {
    yearPickerDecade = start
    yearPickerLayer = "year"
    void focusYearPickerChoice()
  }

  function showYearDecades() {
    yearPickerLayer = "decade"
    void focusYearPickerChoice()
  }

  async function focusYearPickerChoice() {
    await tick()
    const popover = document.querySelector(".lunar-year-popover")
    const current = popover?.querySelector<HTMLButtonElement>(".lunar-year-choice.current")
    const first = popover?.querySelector<HTMLButtonElement>(".lunar-year-choice")
    ;(current ?? first)?.focus()
  }

  function handleYearPickerOpenChange(nextOpen: boolean) {
    if (nextOpen) {
      yearPickerLayer = "decade"
      yearPickerDecade = Math.floor(lunarYearInput / 10) * 10
      void focusYearPickerChoice()
    }
  }

  function handleCreateNoteClick() {
    if (!activeSolarDateStr || !almanac) return
    const holiday = holidayLabel(almanac)
    const holidaySuffix = holiday ? ` · ${holiday}` : ""
    const prefill = `📅 ${activeSolarDateStr} (${formatLunarDateLabel(almanac.lunarDay, almanac.lunarMonth, almanac.isLeapMonth)} ${t("lunar.lunarAbbr")} · ${localizeCanChi(almanac.canChiYear)}${holidaySuffix})\n`
    onCreateNoteForDate(activeSolarDateStr, prefill)
  }

  function formatShortSolar(dateStr: string): string {
    const parts = parseIsoDateParts(dateStr)
    if (!parts) return dateStr
    const weekday = formatUtcDate(parts.year, parts.month, parts.day, { weekday: "short" })
    return `${weekday}, ${dateStr}`
  }

  function formatMilestoneTitle(item: LunarMilestoneOccurrence): string {
    const dayAlmanac = getDayLunarAlmanac(item.solarDateStr)
    if (!dayAlmanac) return item.title
    if (item.kind === "holiday") {
      return holidayLabel(dayAlmanac) ?? item.title
    }
    const monthName = lunarMonthName(dayAlmanac.lunarMonth, dayAlmanac.isLeapMonth)
    return item.kind === "mung1"
      ? t("lunar.mung1Of", { month: monthName })
      : t("lunar.ramOf", { month: monthName })
  }

  function formatLunarDateLabel(day: number, month: number, isLeapMonth = false): string {
    const base = `${String(day).padStart(2, "0")}/${String(month).padStart(2, "0")}`
    return isLeapMonth ? `${base} ${t("lunar.leapTag")}` : base
  }

  function formatMonthLength(label: string): string {
    return locale === "zh" ? `（${label}）` : ` (${label})`
  }

  function formatMilestoneLunarLabel(item: LunarMilestoneOccurrence): string {
    const dayAlmanac = getDayLunarAlmanac(item.solarDateStr)
    if (!dayAlmanac) return item.lunarLabel.replace(/\s*ÂL$/, ` ${t("lunar.lunarAbbr")}`)
    return `${formatLunarDateLabel(dayAlmanac.lunarDay, dayAlmanac.lunarMonth, dayAlmanac.isLeapMonth)} ${t("lunar.lunarAbbr")}`
  }

  function focusOnMount(node: HTMLElement) {
    queueMicrotask(() => node.focus())
  }

  function formatMilestoneCountdown(daysUntil: number): string {
    if (daysUntil === 0) return t("lunar.today")
    if (daysUntil === 1) return t("lunar.tomorrow")
    return t("lunar.inDaysShort", { count: daysUntil })
  }

  function openSolarDatePicker(input: HTMLInputElement) {
    try {
      input.showPicker()
    } catch {
      input.focus()
    }
  }
</script>

<svelte:window
  onkeydowncapture={(e) => {
    if (!open || e.key !== "Escape" || !yearPickerOpen) return
    e.preventDefault()
    e.stopPropagation()
    yearPickerOpen = false
  }}
  onkeydown={(e) => {
    if (open && e.key === "Escape") {
      e.preventDefault()
      e.stopPropagation()
      onClose()
    }
  }}
/>

{#if open}
  <div
    class="lunar-backdrop"
    role="presentation"
    onclick={(e) => {
      if (e.target === e.currentTarget) onClose()
    }}
  >
    <div
      class="lunar-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="lunar-modal-title"
      tabindex="-1"
      {@attach focusOnMount}
      onkeydown={(e) => {
        if (e.key === "Escape") return
        e.stopPropagation()
      }}
    >
      <header class="lunar-header">
        <div class="lunar-header-title-wrap">
          <h2 id="lunar-modal-title" class="lunar-title">
            <span aria-hidden="true">🌙</span>
            <span>{t("lunar.title")}</span>
          </h2>
          <span class="lunar-tz-badge">{t("lunar.tzBadge")}</span>
        </div>
        <button
          type="button"
          class="lunar-close-btn"
          aria-label={t("lunar.closeAria")}
          title={t("lunar.closeTitle")}
          onclick={onClose}
        >
          ✕
        </button>
      </header>

      <div class="lunar-body">
        <!-- Mode Switcher -->
        <div class="lunar-mode-bar" role="tablist" aria-label={t("lunar.conversionDirectionAria")}>
          <button
            type="button"
            role="tab"
            class={["lunar-mode-tab", { active: mode === "solar-to-lunar" }]}
            aria-selected={mode === "solar-to-lunar"}
            onclick={() => switchMode("solar-to-lunar")}
          >
            {t("lunar.modeSolarToLunar")}
          </button>
          <button
            type="button"
            role="tab"
            class={["lunar-mode-tab", { active: mode === "lunar-to-solar" }]}
            aria-selected={mode === "lunar-to-solar"}
            onclick={() => switchMode("lunar-to-solar")}
          >
            {t("lunar.modeLunarToSolar")}
          </button>
        </div>

        <!-- Input Controls -->
        {#if mode === "solar-to-lunar"}
          <div class="lunar-input-row">
            <label class="lunar-field-label" for="lunar-solar-date-input">
              <span>{t("lunar.solarDate")}</span>
              <div class="lunar-date-picker">
                <span class="lunar-date-display" aria-hidden="true">{formattedSolarInput}</span>
                <span class="lunar-date-icon" aria-hidden="true">▾</span>
                <input
                  id="lunar-solar-date-input"
                  type="date"
                  class="lunar-date-input"
                  lang={htmlLang}
                  value={solarInput}
                  onclick={(e) => openSolarDatePicker(e.currentTarget)}
                  oninput={(e) => {
                    const val = (e.currentTarget as HTMLInputElement).value
                    if (val) seedDate(val)
                  }}
                />
              </div>
            </label>
            <div class="lunar-step-group" role="group" aria-label={t("lunar.stepDateAria")}>
              <button
                type="button"
                class="lunar-step-btn"
                title={t("lunar.prevDay")}
                onclick={() => stepSolarDays(-1)}
              >
                {t("lunar.prev")}
              </button>
              <button
                type="button"
                class="lunar-step-btn"
                disabled={solarInput === todayDateStr}
                onclick={() => seedDate(todayDateStr)}
              >
                {t("lunar.today")}
              </button>
              <button
                type="button"
                class="lunar-step-btn"
                title={t("lunar.nextDay")}
                onclick={() => stepSolarDays(1)}
              >
                {t("lunar.next")}
              </button>
            </div>
          </div>
        {:else}
          <div class="lunar-reverse-controls">
            <div class="lunar-reverse-fields">
              <div class="lunar-field-label">
                <span id="lunar-year-label">{t("lunar.lunarYear")}</span>
                <Popover
                  bind:open={yearPickerOpen}
                  onOpenChange={handleYearPickerOpenChange}
                  presentation="auto"
                >
                  <PopoverTrigger
                    id="lunar-year-trigger"
                    class="lunar-year-trigger"
                    aria-labelledby="lunar-year-label"
                  >
                    <span>{formatLunarYearLabel(lunarYearInput)}</span>
                    <span class="lunar-year-trigger-icon" aria-hidden="true">▾</span>
                  </PopoverTrigger>
                  <PopoverContent
                    class="lunar-year-popover"
                    side="bottom"
                    align="start"
                    sideOffset={6}
                    collisionPadding={12}
                  >
                    <div class="lunar-year-popover-head">
                      {#if yearPickerLayer === "year"}
                        <button
                          type="button"
                          class="lunar-year-back"
                          onclick={() => showYearDecades()}
                        >
                          {t("lunar.backToDecades")}
                        </button>
                      {/if}
                      <PopoverTitle class="lunar-year-popover-title">
                        {yearPickerLayer === "decade"
                          ? t("lunar.pickDecade")
                          : formatDecadeLabel(
                              yearPickerDecade,
                              Math.min(yearPickerDecade + 9, LUNAR_MAX_YEAR),
                            )}
                      </PopoverTitle>
                    </div>
                    {#if yearPickerLayer === "decade"}
                      <div class="lunar-year-grid lunar-year-grid-decades">
                        {#each lunarYearDecades as decade (decade.start)}
                          <button
                            type="button"
                            class={[
                              "lunar-year-choice",
                              {
                                current:
                                  lunarYearInput >= decade.start && lunarYearInput <= decade.end,
                              },
                            ]}
                            onclick={() => openYearDecade(decade.start)}
                          >
                            {formatDecadeLabel(decade.start, decade.end)}
                          </button>
                        {/each}
                      </div>
                    {:else}
                      <div class="lunar-year-grid lunar-year-grid-years">
                        {#each yearsInSelectedDecade as year (year)}
                          <button
                            type="button"
                            class={["lunar-year-choice", { current: year === lunarYearInput }]}
                            onclick={() => selectLunarYear(year)}
                          >
                            {formatLunarYearLabel(year)}
                          </button>
                        {/each}
                      </div>
                    {/if}
                  </PopoverContent>
                </Popover>
              </div>

              <label class="lunar-field-label" for="lunar-month-select">
                <span>{t("lunar.lunarMonth")}</span>
                <select
                  id="lunar-month-select"
                  class="lunar-select"
                  value={lunarMonthInput}
                  onchange={(e) =>
                    handleLunarMonthChange(
                      Number.parseInt((e.currentTarget as HTMLSelectElement).value, 10),
                    )}
                >
                  {#each lunarMonthOptions as opt (opt.value)}
                    <option value={opt.value}>{opt.label}</option>
                  {/each}
                </select>
              </label>

              <label class="lunar-field-label" for="lunar-day-select">
                <span>{t("lunar.lunarDay")}</span>
                <select
                  id="lunar-day-select"
                  class="lunar-select"
                  value={lunarDayInput}
                  onchange={(e) => {
                    lunarDayInput = Number.parseInt((e.currentTarget as HTMLSelectElement).value, 10)
                  }}
                >
                  {#each lunarDayOptions as opt (opt.value)}
                    <option value={opt.value}>{opt.label}</option>
                  {/each}
                </select>
              </label>
            </div>

            <div class="lunar-leap-row">
              <label class={["lunar-leap-checkbox", { disabled: !canToggleLeapMonth }]}>
                <input
                  type="checkbox"
                  checked={effectiveLunarLeap}
                  disabled={!canToggleLeapMonth}
                  onchange={(e) => {
                    lunarLeapInput = (e.currentTarget as HTMLInputElement).checked
                  }}
                />
                <span>{t("lunar.leapMonth")}</span>
              </label>
              <span class="lunar-leap-hint">
                {#if lunarYearInput >= LUNAR_MIN_YEAR && lunarYearInput <= LUNAR_MAX_YEAR}
                  {#if leapMonthForSelectedYear !== null}
                    {t("lunar.leapHint", { year: lunarYearInput, month: leapMonthForSelectedYear })}
                  {:else}
                    {t("lunar.noLeapHint", { year: lunarYearInput })}
                  {/if}
                {/if}
              </span>
            </div>

            {#if lunarInputError}
              <div class="lunar-error-banner" role="alert">
                <span>{lunarInputError}</span>
                {#if selectedLunarMonthLength === 29 && lunarDayInput === 30}
                  <button
                    type="button"
                    class="lunar-fix-btn"
                    onclick={() => {
                      lunarDayInput = 29
                    }}
                  >
                    {t("lunar.chooseDay29")}
                  </button>
                {/if}
              </div>
            {/if}
          </div>
        {/if}

        <!-- Day Almanac Card -->
        {#if almanac}
          <section class="lunar-almanac-card" aria-label={t("lunar.almanacAria")}>
            <div class="almanac-split">
              <div class="almanac-col">
                <span class="almanac-eyebrow">{t("lunar.solarEyebrow")}</span>
                <div class="almanac-primary">{formattedSolarLong}</div>
                <div class="almanac-sub-row">
                  <span class="almanac-iso">{almanac.solarDateStr}</span>
                  {#if relativeDaysLabel}
                    <span class="almanac-rel-pill" data-today={isRelativeToday || undefined}>
                      {relativeDaysLabel}
                    </span>
                  {/if}
                </div>
              </div>

              <div class="almanac-col almanac-col-lunar">
                <span class="almanac-eyebrow">{t("lunar.lunarEyebrow")}</span>
                <div class="almanac-primary almanac-lunar-primary">
                  {formatLunarDateLabel(almanac.lunarDay, almanac.lunarMonth)}
                  {t("lunar.lunarAbbr")}
                  {#if almanac.isLeapMonth}
                    <span class="almanac-tag-pill">{t("lunar.leapTag")}</span>
                  {/if}
                  {#if almanac.isMung1}
                    <span class="almanac-tag-pill accent">{t("lunar.mung1")}</span>
                  {:else if almanac.isRam}
                    <span class="almanac-tag-pill accent">{t("lunar.ram")}</span>
                  {/if}
                </div>
                <div class="almanac-sub-row">
                  <span>{localizedLunarMonthLabel}{formatMonthLength(lunarMonthLengthLabel)}</span>
                  <span>·</span>
                  <span>{t("lunar.yearOf", { name: localizedCanChiYear })}</span>
                </div>
              </div>
            </div>

            {#if localizedHoliday}
              <div class="almanac-holiday-bar">
                <span aria-hidden="true">🏮</span>
                <span>{localizedHoliday}</span>
              </div>
            {/if}

            <div class="almanac-detail">
              <div class="almanac-meta-strip">
                <span><strong>{t("lunar.dayCanChi")}</strong> {localizedCanChiDay}</span>
                <span><strong>{t("lunar.monthCanChi")}</strong> {localizedCanChiMonth}</span>
                <span><strong>{t("lunar.tietKhi")}</strong> {localizedTietKhi}</span>
              </div>

              {#if sunTimes?.sunrise && sunTimes.sunset}
                <div class="almanac-sun-strip">
                  <div class="almanac-sun-times">
                    <span><strong>{t("lunar.sunrise")}</strong> {sunTimes.sunrise}</span>
                    <span><strong>{t("lunar.sunset")}</strong> {sunTimes.sunset}</span>
                  </div>
                  <span class="almanac-sun-place">{t("lunar.sunPlace")}</span>
                </div>
              {/if}

              <div class="almanac-hoang-dao">
                <button
                  type="button"
                  class="hoang-dao-toggle"
                  aria-expanded={showHoangDao}
                  onclick={() => (showHoangDao = !showHoangDao)}
                >
                  <span class={["hoang-dao-chevron", { open: showHoangDao }]}>▸</span>
                  <span>{t("lunar.hoangDao")}</span>
                </button>
                {#if showHoangDao}
                  <div class="hoang-dao-grid">
                    {#each almanac.hoangDaoHours as slot (slot.chi)}
                      <span class="hoang-dao-chip">
                        <strong>{localizeChi(slot.chi)}</strong> {slot.timeRange}
                      </span>
                    {/each}
                  </div>
                {/if}
              </div>
            </div>
          </section>
        {:else}
          <section class="lunar-almanac-card lunar-almanac-empty" aria-label={t("lunar.almanacAria")}>
            <p class="lunar-ref-empty">{t("lunar.invalidDate")}</p>
          </section>
        {/if}

        <!-- Two-Column Reference Grid: Upcoming Milestones & Next 5 Years -->
        <div class="lunar-ref-grid">
          <section class="lunar-ref-panel" aria-label={t("lunar.upcomingAria")}>
            <h3 class="lunar-ref-heading">{t("lunar.upcomingHeading")}</h3>
            <ul class="lunar-ref-list">
              {#each upcomingMilestones as item (item.solarDateStr)}
                <li class="lunar-ref-item">
                  <button
                    type="button"
                    class={["lunar-ref-select-btn", { selected: activeSolarDateStr === item.solarDateStr }]}
                    onclick={() => selectSolarDate(item.solarDateStr)}
                  >
                    <span class="ref-main">
                      <span class="ref-title" title={formatMilestoneTitle(item)}>
                        {#if item.kind === "holiday"}
                          🏮
                        {:else if item.kind === "mung1"}
                          🌑
                        {:else}
                          🌕
                        {/if}
                        {formatMilestoneTitle(item)}
                      </span>
                      <span class="ref-sub">{formatMilestoneLunarLabel(item)} → {item.solarDateStr}</span>
                    </span>
                    <span class="ref-countdown">{formatMilestoneCountdown(item.daysUntil)}</span>
                  </button>
                  <button
                    type="button"
                    class="lunar-ref-jump-btn"
                    title={t("lunar.jumpCalendarTitle", { date: item.solarDateStr })}
                    aria-label={t("lunar.openInCalendarAria", { title: formatMilestoneTitle(item) })}
                    onclick={() => onOpenInCalendar(item.solarDateStr)}
                  >
                    {t("lunar.calJump")}
                  </button>
                </li>
              {/each}
            </ul>
          </section>

          <section class="lunar-ref-panel" aria-label={t("lunar.nextYearsAria")}>
            <h3 class="lunar-ref-heading">
              {almanac
                ? t("lunar.nextYearsHeading", { label: recurrenceBadgeLabel })
                : t("lunar.nextYearsAria")}
            </h3>
            {#if nextFiveYearsOccurrences.length === 0}
              <p class="lunar-ref-empty">{t("lunar.selectValidDate")}</p>
            {:else}
              <ul class="lunar-ref-list">
                {#each nextFiveYearsOccurrences as occ (occ.lunarYear)}
                  <li class="lunar-ref-item">
                    <button
                      type="button"
                      class={["lunar-ref-select-btn", { selected: activeSolarDateStr === occ.solarDateStr }]}
                      onclick={() => selectSolarDate(occ.solarDateStr)}
                    >
                      <span class="ref-main">
                        <span class="ref-title">
                          {occ.lunarYear} · {localizeCanChi(occ.canChiYear)}
                          {#if occ.adjustedTo29}
                            <span class="ref-adjusted-tag">{t("lunar.adjustedDay")}</span>
                          {/if}
                        </span>
                        <span class="ref-sub">
                          {formatShortSolar(occ.solarDateStr)}
                        </span>
                      </span>
                      {#if occ.isWeekend}
                        <span class="ref-weekend-pill">{t("lunar.weekend")}</span>
                      {/if}
                    </button>
                  </li>
                {/each}
              </ul>
            {/if}
          </section>
        </div>
      </div>

      <footer class="lunar-footer">
        <div class="lunar-footer-links">
          <button
            type="button"
            class="lunar-secondary-btn"
            disabled={!activeSolarDateStr}
            onclick={() => {
              if (activeSolarDateStr) onOpenInCalendar(activeSolarDateStr)
            }}
          >
            {t("lunar.openInCalendar")}
          </button>
          <button
            type="button"
            class="lunar-secondary-btn"
            disabled={!activeSolarDateStr}
            onclick={() => {
              if (activeSolarDateStr) onOpenInTimeline(activeSolarDateStr)
            }}
          >
            {t("lunar.openInTimeline")}
          </button>
        </div>
        <button
          type="button"
          class="lunar-primary-btn"
          disabled={!activeSolarDateStr || !almanac}
          onclick={handleCreateNoteClick}
        >
          {t("lunar.createNote")}
        </button>
      </footer>
    </div>
  </div>
{/if}

<style>
  .lunar-backdrop {
    position: fixed;
    inset: 0;
    background: rgba(25, 25, 24, 0.48);
    backdrop-filter: blur(3px);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 1rem;
    z-index: 1250;
  }

  .lunar-modal {
    width: min(760px, 100%);
    max-height: min(88vh, 840px);
    display: flex;
    flex-direction: column;
    background: var(--color-surface, #ffffff);
    color: var(--color-primary, #191918);
    border: 1px solid var(--color-border-strong, rgba(101, 93, 83, 0.3));
    border-radius: var(--radius-xl, 14px);
    box-shadow: var(--shadow-modal, 0 20px 60px rgba(0, 0, 0, 0.2));
    overflow: hidden;
  }

  :global(html[data-theme="dark"]) .lunar-modal,
  :global(html.dark) .lunar-modal {
    background: #18181b;
    color: #f4f4f5;
    border-color: rgba(255, 255, 255, 0.12);
  }

  .lunar-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    padding: 0.9rem 1.2rem;
    border-bottom: 1px solid var(--color-border, rgba(101, 93, 83, 0.2));
    background: var(--color-surface-subtle, #faf8f4);
  }

  :global(html[data-theme="dark"]) .lunar-header,
  :global(html.dark) .lunar-header {
    background: #1f1f23;
    border-bottom-color: rgba(255, 255, 255, 0.08);
  }

  .lunar-header-title-wrap {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    flex-wrap: wrap;
    min-width: 0;
  }

  .lunar-title {
    margin: 0;
    font-size: 1rem;
    font-weight: 700;
    display: inline-flex;
    align-items: center;
    gap: 0.45rem;
  }

  .lunar-tz-badge {
    font-size: 0.72rem;
    font-weight: 600;
    padding: 0.14rem 0.5rem;
    border-radius: 9999px;
    background: color-mix(in srgb, var(--color-secondary, #706a60) 12%, transparent);
    color: var(--color-secondary, #706a60);
  }

  .lunar-close-btn {
    box-sizing: border-box;
    width: 30px;
    height: 30px;
    padding: 0;
    border-radius: 7px;
    border: 1px solid var(--color-border, rgba(101, 93, 83, 0.22));
    background: var(--color-surface, #ffffff);
    color: var(--color-secondary, #706a60);
    font-size: 0.85rem;
    line-height: 1;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }

  .lunar-close-btn:hover {
    color: var(--color-primary, #191918);
    background: var(--color-surface-hover, #f0ebe1);
  }

  :global(html[data-theme="dark"]) .lunar-close-btn,
  :global(html.dark) .lunar-close-btn {
    background: #27272a;
    color: #d4d4d8;
    border-color: rgba(255, 255, 255, 0.12);
  }

  .lunar-body {
    flex: 1;
    overflow-y: auto;
    padding: 1rem 1.2rem;
    display: flex;
    flex-direction: column;
    gap: 0.9rem;
  }

  .lunar-mode-bar {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.3rem;
    padding: 0.25rem;
    border-radius: 9px;
    background: var(--color-neutral, #f5f2eb);
    border: 1px solid var(--color-border, rgba(101, 93, 83, 0.18));
  }

  :global(html[data-theme="dark"]) .lunar-mode-bar,
  :global(html.dark) .lunar-mode-bar {
    background: #27272a;
    border-color: rgba(255, 255, 255, 0.08);
  }

  .lunar-mode-tab {
    border: none;
    border-radius: 6px;
    padding: 0.45rem 0.7rem;
    font-size: 0.82rem;
    font-weight: 600;
    background: transparent;
    color: var(--color-secondary, #706a60);
    cursor: pointer;
    justify-content: center;
    text-align: center;
    transition: background-color 140ms ease, color 140ms ease;
  }

  .lunar-mode-tab.active {
    background: var(--color-surface, #ffffff);
    color: var(--color-primary, #191918);
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.07);
  }

  :global(html[data-theme="dark"]) .lunar-mode-tab.active,
  :global(html.dark) .lunar-mode-tab.active {
    background: #18181b;
    color: #f8fafc;
  }

  .lunar-input-row {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 0.75rem;
    flex-wrap: wrap;
  }

  .lunar-field-label {
    display: flex;
    flex-direction: column;
    gap: 0.28rem;
    margin: 0;
    font-size: 0.74rem;
    font-weight: 600;
    color: var(--color-secondary, #706a60);
    flex: 1;
    min-width: 140px;
    align-self: flex-end;
  }

  .lunar-field-label > span {
    text-transform: uppercase;
    letter-spacing: var(--letter-spacing-label, 0.02em);
  }

  .lunar-date-picker,
  .lunar-select {
    height: 36px;
    padding: 0 0.65rem;
    border-radius: 7px;
    border: 1px solid var(--color-border-strong, rgba(101, 93, 83, 0.3));
    background: var(--color-surface, #ffffff);
    color: var(--color-primary, #191918);
    font-size: 0.86rem;
    font-weight: 600;
    font-family: inherit;
  }

  :global(.lunar-year-trigger) {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.4rem;
    width: 100%;
    height: 36px;
    padding: 0 0.65rem;
    border-radius: 7px;
    border: 1px solid var(--color-border-strong, rgba(101, 93, 83, 0.3));
    background: var(--color-surface, #ffffff);
    color: var(--color-primary, #191918);
    font-size: 0.86rem;
    font-weight: 600;
    font-family: inherit;
    cursor: pointer;
    text-align: left;
  }

  .lunar-year-trigger-icon {
    color: var(--color-secondary, #706a60);
    font-size: 0.72rem;
  }

  .lunar-date-picker {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    min-width: 0;
  }

  .lunar-date-picker:focus-within {
    outline: 2px solid color-mix(in srgb, var(--color-tertiary, #c84b31) 55%, transparent);
    outline-offset: 1px;
  }

  .lunar-date-display {
    font-variant-numeric: tabular-nums;
    pointer-events: none;
  }

  .lunar-date-icon {
    color: var(--color-secondary, #706a60);
    font-size: 0.72rem;
    pointer-events: none;
  }

  .lunar-date-input {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    margin: 0;
    padding: 0;
    border: 0;
    opacity: 0;
    cursor: pointer;
    font: inherit;
  }

  :global(html[data-theme="dark"]) .lunar-date-picker,
  :global(html[data-theme="dark"]) .lunar-select,
  :global(html.dark) .lunar-date-picker,
  :global(html.dark) .lunar-select {
    background: #27272a;
    color: #f4f4f5;
    border-color: rgba(255, 255, 255, 0.14);
  }

  :global(html[data-theme="dark"] .lunar-year-trigger),
  :global(html.dark .lunar-year-trigger) {
    background: #27272a;
    color: #f4f4f5;
    border-color: rgba(255, 255, 255, 0.14);
  }

  :global(.lunar-year-popover) {
    width: min(22rem, calc(100vw - 1.5rem));
    padding: 0.75rem;
    border: 1px solid var(--color-border-strong, rgba(101, 93, 83, 0.3));
    border-radius: 10px;
    background: var(--color-surface, #ffffff);
    color: var(--color-primary, #191918);
    box-shadow: var(--shadow-modal, 0 16px 40px rgba(0, 0, 0, 0.16));
  }

  @media (max-width: 679px) {
    :global(.lunar-year-popover[data-presentation="popover"]) {
      width: calc(100vw - 1.5rem);
      max-width: calc(100vw - 1.5rem);
    }

    :global(.lunar-year-popover[data-presentation="sheet"]) {
      width: 100%;
      max-width: 100%;
    }
  }

  :global(html[data-theme="dark"] .lunar-year-popover),
  :global(html.dark .lunar-year-popover) {
    background: #18181b;
    color: #f4f4f5;
    border-color: rgba(255, 255, 255, 0.12);
  }

  .lunar-year-popover-head {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    margin-bottom: 0.6rem;
  }

  :global(.lunar-year-popover-title) {
    margin: 0;
    font-size: 0.78rem;
    font-weight: 700;
  }

  .lunar-year-back {
    border: 1px solid var(--color-border, rgba(101, 93, 83, 0.22));
    background: transparent;
    color: var(--color-secondary, #706a60);
    border-radius: 6px;
    padding: 0.2rem 0.45rem;
    font-size: 0.72rem;
    font-weight: 600;
    cursor: pointer;
  }

  .lunar-year-grid {
    display: grid;
    gap: 0.35rem;
  }

  .lunar-year-grid-decades {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }

  .lunar-year-grid-years {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .lunar-year-choice {
    min-height: 36px;
    padding: 0.35rem 0.45rem;
    border-radius: 7px;
    border: 1px solid var(--color-border, rgba(101, 93, 83, 0.18));
    background: var(--color-surface-subtle, #faf8f4);
    color: inherit;
    font-size: 0.76rem;
    font-weight: 600;
    cursor: pointer;
    justify-content: center;
    text-align: center;
  }

  .lunar-year-choice:hover {
    background: var(--color-surface-hover, #f0ebe1);
  }

  .lunar-year-choice.current {
    border-color: color-mix(in srgb, var(--color-tertiary, #c84b31) 40%, transparent);
    background: var(--color-tertiary-soft, rgba(200, 75, 49, 0.1));
  }

  .lunar-step-group {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
  }

  .lunar-step-btn {
    height: 36px;
    padding: 0 0.75rem;
    border-radius: 7px;
    border: 1px solid var(--color-border, rgba(101, 93, 83, 0.22));
    background: var(--color-surface, #ffffff);
    color: var(--color-primary, #191918);
    font-size: 0.8rem;
    font-weight: 600;
    cursor: pointer;
  }

  .lunar-step-btn:hover:not(:disabled) {
    background: var(--color-surface-hover, #f0ebe1);
  }

  .lunar-step-btn:disabled {
    opacity: 0.45;
    cursor: default;
  }

  :global(html[data-theme="dark"]) .lunar-step-btn,
  :global(html.dark) .lunar-step-btn {
    background: #27272a;
    color: #e4e4e7;
    border-color: rgba(255, 255, 255, 0.12);
  }

  .lunar-reverse-controls {
    display: flex;
    flex-direction: column;
    gap: 0.55rem;
  }

  .lunar-reverse-fields {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 0.6rem;
  }

  .lunar-leap-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    flex-wrap: wrap;
    font-size: 0.8rem;
  }

  .lunar-leap-checkbox {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    font-weight: 600;
    cursor: pointer;
  }

  .lunar-leap-checkbox.disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  .lunar-leap-hint {
    color: var(--color-secondary, #706a60);
    font-size: 0.76rem;
  }

  .lunar-error-banner {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    padding: 0.55rem 0.75rem;
    border-radius: 8px;
    background: color-mix(in srgb, var(--color-tertiary, #c84b31) 12%, transparent);
    border: 1px solid color-mix(in srgb, var(--color-tertiary, #c84b31) 32%, transparent);
    color: var(--color-tertiary, #c84b31);
    font-size: 0.8rem;
    font-weight: 500;
  }

  .lunar-fix-btn {
    border: 1px solid var(--color-tertiary, #c84b31);
    background: var(--color-surface, #ffffff);
    color: var(--color-tertiary, #c84b31);
    border-radius: 6px;
    padding: 0.25rem 0.55rem;
    font-size: 0.76rem;
    font-weight: 600;
    cursor: pointer;
    flex-shrink: 0;
  }

  /* Almanac Card */
  .lunar-almanac-card {
    border: 1px solid var(--color-border, rgba(101, 93, 83, 0.2));
    border-radius: 10px;
    background: var(--color-surface-subtle, #faf8f4);
    padding: 0.85rem 1rem;
    display: flex;
    flex-direction: column;
    gap: 0.65rem;
  }

  :global(html[data-theme="dark"]) .lunar-almanac-card,
  :global(html.dark) .lunar-almanac-card {
    background: #222226;
    border-color: rgba(255, 255, 255, 0.09);
  }

  .almanac-split {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.85rem;
  }

  .almanac-col {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
    min-width: 0;
  }

  .almanac-col-lunar {
    padding-left: 0.85rem;
    border-left: 1px solid var(--color-border, rgba(101, 93, 83, 0.18));
  }

  .almanac-eyebrow {
    font-size: 0.68rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--color-secondary, #706a60);
  }

  .almanac-primary {
    font-size: 0.98rem;
    font-weight: 700;
    line-height: 1.3;
  }

  .almanac-lunar-primary {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    flex-wrap: wrap;
    color: var(--color-tertiary, #c84b31);
  }

  .almanac-sub-row {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    flex-wrap: wrap;
    font-size: 0.78rem;
    color: var(--color-secondary, #706a60);
  }

  .almanac-iso {
    font-variant-numeric: tabular-nums;
  }

  .almanac-rel-pill,
  .almanac-tag-pill {
    font-size: 0.69rem;
    font-weight: 700;
    padding: 0.08rem 0.42rem;
    border-radius: 9999px;
    background: color-mix(in srgb, var(--color-secondary, #706a60) 14%, transparent);
    color: var(--color-primary, #191918);
  }

  .almanac-rel-pill[data-today="true"],
  .almanac-tag-pill.accent {
    background: var(--color-tertiary, #c84b31);
    color: var(--color-on-primary, #ffffff);
  }

  :global(html[data-theme="dark"]) .almanac-rel-pill,
  :global(html[data-theme="dark"]) .almanac-tag-pill,
  :global(html.dark) .almanac-rel-pill,
  :global(html.dark) .almanac-tag-pill {
    color: #f4f4f5;
  }

  .almanac-holiday-bar {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    padding: 0.32rem 0.6rem;
    border-radius: 6px;
    background: var(--color-tertiary-soft, rgba(200, 75, 49, 0.1));
    color: var(--color-tertiary, #c84b31);
    font-size: 0.8rem;
    font-weight: 700;
    align-self: flex-start;
  }

  .almanac-detail {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: 0.45rem 0.85rem;
    padding-top: 0.45rem;
    border-top: 1px solid var(--color-border, rgba(101, 93, 83, 0.14));
    align-items: start;
  }

  .almanac-meta-strip {
    display: flex;
    align-items: center;
    gap: 0.9rem;
    flex-wrap: wrap;
    font-size: 0.79rem;
    color: var(--color-secondary, #706a60);
    grid-column: 1;
  }

  .almanac-meta-strip strong {
    color: var(--color-primary, #191918);
    font-weight: 600;
  }

  :global(html[data-theme="dark"]) .almanac-meta-strip strong,
  :global(html.dark) .almanac-meta-strip strong {
    color: #f4f4f5;
  }

  .almanac-sun-strip {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 0.12rem;
    font-size: 0.79rem;
    color: var(--color-secondary, #706a60);
    grid-column: 2;
    grid-row: 1 / span 2;
    padding-left: 0.85rem;
    border-left: 1px solid var(--color-border, rgba(101, 93, 83, 0.18));
  }

  .almanac-sun-times {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 0.9rem;
    flex-wrap: wrap;
  }

  .almanac-sun-strip strong {
    color: var(--color-primary, #191918);
    font-weight: 600;
  }

  .almanac-sun-place {
    font-size: 0.9rem;
    font-weight: 700;
    color: var(--color-primary, #191918);
    letter-spacing: 0.01em;
  }

  :global(html[data-theme="dark"]) .almanac-sun-place,
  :global(html.dark) .almanac-sun-place {
    color: #f4f4f5;
  }

  :global(html[data-theme="dark"]) .almanac-sun-strip strong,
  :global(html.dark) .almanac-sun-strip strong {
    color: #f4f4f5;
  }

  .almanac-hoang-dao {
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
    grid-column: 1;
  }

  .hoang-dao-toggle {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    border: none;
    background: transparent;
    padding: 0;
    font-size: 0.77rem;
    font-weight: 600;
    color: var(--color-secondary, #706a60);
    cursor: pointer;
    align-self: flex-start;
  }

  .hoang-dao-toggle:hover {
    color: var(--color-primary, #191918);
  }

  .hoang-dao-chevron {
    display: inline-block;
    transition: transform 140ms ease;
  }

  .hoang-dao-chevron.open {
    transform: rotate(90deg);
  }

  .hoang-dao-grid {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }

  .hoang-dao-chip {
    font-size: 0.73rem;
    padding: 0.18rem 0.5rem;
    border-radius: 6px;
    border: 1px solid var(--color-border, rgba(101, 93, 83, 0.18));
    background: var(--color-surface, #ffffff);
    color: var(--color-secondary, #706a60);
    font-variant-numeric: tabular-nums;
  }

  .hoang-dao-chip strong {
    color: var(--color-primary, #191918);
  }

  :global(html[data-theme="dark"]) .hoang-dao-chip,
  :global(html.dark) .hoang-dao-chip {
    background: #18181b;
    border-color: rgba(255, 255, 255, 0.1);
    color: #d4d4d8;
  }

  :global(html[data-theme="dark"]) .hoang-dao-chip strong,
  :global(html.dark) .hoang-dao-chip strong {
    color: #f8fafc;
  }

  /* Two-Column Reference Panels */
  .lunar-ref-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.85rem;
  }

  .lunar-ref-panel {
    border: 1px solid var(--color-border, rgba(101, 93, 83, 0.18));
    border-radius: 10px;
    padding: 0.7rem 0.8rem;
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
    min-width: 0;
  }

  .lunar-ref-heading {
    margin: 0;
    font-size: 0.74rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--color-secondary, #706a60);
  }

  .lunar-ref-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }

  .lunar-ref-item {
    display: flex;
    align-items: center;
    gap: 0.3rem;
  }

  .lunar-ref-select-btn {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    text-align: left;
    padding: 0.38rem 0.5rem;
    border-radius: 7px;
    border: 1px solid transparent;
    background: transparent;
    color: inherit;
    cursor: pointer;
    transition: background-color 140ms ease, border-color 140ms ease;
  }

  .lunar-ref-select-btn:hover {
    background: var(--color-surface-hover, #f0ebe1);
  }

  .lunar-ref-select-btn.selected {
    background: var(--color-tertiary-soft, rgba(200, 75, 49, 0.1));
    border-color: color-mix(in srgb, var(--color-tertiary, #c84b31) 30%, transparent);
  }

  :global(html[data-theme="dark"]) .lunar-ref-select-btn:hover,
  :global(html.dark) .lunar-ref-select-btn:hover {
    background: rgba(255, 255, 255, 0.06);
  }

  .ref-main {
    display: flex;
    flex-direction: column;
    gap: 0.08rem;
    min-width: 0;
  }

  .ref-title {
    font-size: 0.79rem;
    font-weight: 600;
    white-space: normal;
    overflow-wrap: anywhere;
  }

  .lunar-almanac-empty {
    min-height: 5.5rem;
    justify-content: center;
  }

  .ref-sub {
    font-size: 0.71rem;
    color: var(--color-secondary, #706a60);
    font-variant-numeric: tabular-nums;
  }

  .ref-countdown,
  .ref-weekend-pill,
  .ref-adjusted-tag {
    font-size: 0.68rem;
    font-weight: 700;
    padding: 0.1rem 0.4rem;
    border-radius: 9999px;
    background: color-mix(in srgb, var(--color-secondary, #706a60) 12%, transparent);
    color: var(--color-secondary, #706a60);
    flex-shrink: 0;
  }

  .ref-weekend-pill {
    background: var(--color-tertiary-soft, rgba(200, 75, 49, 0.12));
    color: var(--color-tertiary, #c84b31);
  }

  .ref-adjusted-tag {
    margin-left: 0.25rem;
  }

  .lunar-ref-jump-btn {
    border: 1px solid var(--color-border, rgba(101, 93, 83, 0.2));
    background: transparent;
    color: var(--color-secondary, #706a60);
    border-radius: 6px;
    padding: 0.28rem 0.42rem;
    font-size: 0.7rem;
    font-weight: 600;
    cursor: pointer;
    flex-shrink: 0;
  }

  .lunar-ref-jump-btn:hover {
    color: var(--color-primary, #191918);
    background: var(--color-surface-hover, #f0ebe1);
  }

  .lunar-ref-empty {
    margin: 0.25rem 0;
    font-size: 0.78rem;
    color: var(--color-secondary, #706a60);
  }

  /* Footer */
  .lunar-footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.65rem;
    flex-wrap: wrap;
    padding: 0.8rem 1.2rem;
    border-top: 1px solid var(--color-border, rgba(101, 93, 83, 0.18));
    background: var(--color-surface-subtle, #faf8f4);
  }

  :global(html[data-theme="dark"]) .lunar-footer,
  :global(html.dark) .lunar-footer {
    background: #1f1f23;
    border-top-color: rgba(255, 255, 255, 0.08);
  }

  .lunar-footer-links {
    display: inline-flex;
    align-items: center;
    gap: 0.45rem;
    flex-wrap: wrap;
  }

  .lunar-secondary-btn,
  .lunar-primary-btn {
    height: 34px;
    padding: 0 0.85rem;
    border-radius: 7px;
    font-size: 0.8rem;
    font-weight: 600;
    cursor: pointer;
    transition: background-color 140ms ease, opacity 140ms ease;
  }

  .lunar-secondary-btn {
    border: 1px solid var(--color-border-strong, rgba(101, 93, 83, 0.28));
    background: var(--color-surface, #ffffff);
    color: var(--color-primary, #191918);
  }

  .lunar-secondary-btn:hover:not(:disabled) {
    background: var(--color-surface-hover, #f0ebe1);
  }

  :global(html[data-theme="dark"]) .lunar-secondary-btn,
  :global(html.dark) .lunar-secondary-btn {
    background: #27272a;
    color: #f4f4f5;
    border-color: rgba(255, 255, 255, 0.14);
  }

  .lunar-primary-btn {
    border: none;
    background: var(--color-tertiary, #c84b31);
    color: var(--color-on-primary, #ffffff);
  }

  .lunar-primary-btn:hover:not(:disabled) {
    background: var(--color-tertiary-hover, #b03e26);
  }

  .lunar-secondary-btn:disabled,
  .lunar-primary-btn:disabled {
    opacity: 0.45;
    cursor: default;
  }

  @media (max-width: 679px) {
    .lunar-backdrop {
      padding: 0;
    }

    .lunar-modal {
      width: 100%;
      max-width: 100%;
      height: 100dvh;
      max-height: 100dvh;
      border: none;
      border-radius: 0;
      box-shadow: none;
    }

    .lunar-header {
      padding-top: max(0.9rem, env(safe-area-inset-top, 0px));
      padding-left: max(1rem, env(safe-area-inset-left, 0px));
      padding-right: max(1rem, env(safe-area-inset-right, 0px));
    }

    .lunar-body {
      flex: 1 1 auto;
      min-height: 0;
      overscroll-behavior: contain;
      padding: 0.9rem max(1rem, env(safe-area-inset-right, 0px)) 0.9rem max(1rem, env(safe-area-inset-left, 0px));
    }

    .almanac-split,
    .almanac-detail,
    .lunar-ref-grid,
    .lunar-reverse-fields {
      grid-template-columns: 1fr;
    }

    .almanac-col-lunar {
      padding-left: 0;
      padding-top: 0.65rem;
      border-left: none;
      border-top: 1px solid var(--color-border, rgba(101, 93, 83, 0.18));
    }

    .almanac-sun-strip {
      grid-column: 1;
      grid-row: auto;
      padding-left: 0;
      border-left: none;
    }

    .almanac-hoang-dao {
      grid-column: 1;
    }

    .lunar-footer {
      flex-direction: column;
      align-items: stretch;
      padding-left: max(1rem, env(safe-area-inset-left, 0px));
      padding-right: max(1rem, env(safe-area-inset-right, 0px));
      padding-bottom: max(0.8rem, env(safe-area-inset-bottom, 0px));
    }

    .lunar-footer-links {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }

  @media (pointer: coarse) {
    .lunar-date-picker,
    .lunar-select {
      font-size: 16px;
    }

    :global(.lunar-year-trigger) {
      font-size: 16px;
    }
  }
</style>
