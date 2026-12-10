import {
  formatIsoDateParts,
  getDaysInSolarMonth,
  jdFromDate,
  jdToDate,
  parseIsoDateParts,
  weekdayFromJd,
} from "../lunar/vietnameseLunar"

export const JOURNAL_HORIZONS = ["day", "week", "month", "quarter", "year"] as const
export type JournalHorizon = (typeof JOURNAL_HORIZONS)[number]

export interface ResolvedJournalPeriod {
  horizon: JournalHorizon
  periodKey: string
  startDateStr: string
  endDateStr: string
  title: string
  subtitle: string
  childHorizon: JournalHorizon | null
  parentHorizon: JournalHorizon | null
  parentPeriodKey: string | null
  parentShortLabel: string | null
}

export interface PastEchoTarget {
  label: string
  horizon: JournalHorizon
  periodKey: string
}

export const JOURNAL_HORIZON_META: Record<
  JournalHorizon,
  { label: string; shortLabel: string; headlinePlaceholder: string; editorPlaceholder: string }
> = {
  day: {
    label: "Daily Diary",
    shortLabel: "Day",
    headlinePlaceholder: "1-line storyworthy highlight of today...",
    editorPlaceholder: "Write freely about today — moments, thoughts, gratitude, or lessons...",
  },
  week: {
    label: "Weekly Reflection",
    shortLabel: "Week",
    headlinePlaceholder: "Theme or headline of this week...",
    editorPlaceholder:
      "Review your daily highlights on the right, then reflect on wins, friction, and next week's focus...",
  },
  month: {
    label: "Monthly Reflection",
    shortLabel: "Month",
    headlinePlaceholder: "Theme or milestone of this month...",
    editorPlaceholder:
      "Zoom out across the month's weeks, relationships, energy, and what to keep, stop, or start...",
  },
  quarter: {
    label: "Quarterly Reflection",
    shortLabel: "Quarter",
    headlinePlaceholder: "Defining headline of this quarter...",
    editorPlaceholder:
      "Evaluate what compounded vs what drained you this quarter, and set your bet for the next quarter...",
  },
  year: {
    label: "Yearly Reflection",
    shortLabel: "Year",
    headlinePlaceholder: "Defining chapter title of the year...",
    editorPlaceholder:
      "Look back across the year's chapters, people who shaped you, hardest lessons, and your North Star...",
  },
}

export const MOOD_OPTIONS: ReadonlyArray<{
  value: 1 | 2 | 3 | 4 | 5
  icon: string
  label: string
}> = [
  { value: 1, icon: "🌧️", label: "Drained" },
  { value: 2, icon: "🌥️", label: "Low" },
  { value: 3, icon: "⛅", label: "Steady" },
  { value: 4, icon: "🌤️", label: "Good" },
  { value: 5, icon: "☀️", label: "Energized" },
]

export const JOURNAL_TEMPLATES: Record<JournalHorizon, string> = {
  day: `### Highlight / Storyworthy Moment
- 

### Grateful For
- 

### Reflections & Notes
`,
  week: `### 1. Wins & What Gave Me Energy
- 

### 2. Friction & Where I Got Stuck
- 

### 3. Relationships & People
- 

### 4. Top Focus for Next Week
- [ ] 
`,
  month: `### 1. Month Highlights & Milestones
- 

### 2. Keep / Stop / Start
- **Keep:** 
- **Stop:** 
- **Start:** 

### 3. Relationships, Health & Energy Check
- 

### 4. Priorities for Next Month
- [ ] 
`,
  quarter: `### 1. Quarter Scorecard & Big Lessons
- 

### 2. What Compounded vs What Drained Me
- **Compounded:** 
- **Drained:** 

### 3. Key Relationships & Memorable Moments
- 

### 4. Theme & Bet for Next Quarter
- 
`,
  year: `### 1. Defining Chapters of the Year
- 

### 2. Most Grateful For & People Who Shaped My Year
- 

### 3. Hardest Lessons & What I Let Go Of
- 

### 4. North Star & Direction for the New Year
- 
`,
}

const WEEKDAY_LONG = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const

const MONTH_LONG = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const

const MONTH_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const

const WEEK_KEY_RE = /^(\d{4})-W(\d{2})$/
const MONTH_KEY_RE = /^(\d{4})-(\d{2})$/
const QUARTER_KEY_RE = /^(\d{4})-Q([1-4])$/
const YEAR_KEY_RE = /^(\d{4})$/

export function isJournalHorizon(value: unknown): value is JournalHorizon {
  return typeof value === "string" && (JOURNAL_HORIZONS as readonly string[]).includes(value)
}

export function getMoodMeta(mood: number | null | undefined) {
  if (!mood) return null
  return MOOD_OPTIONS.find((m) => m.value === mood) ?? null
}

function getIsoWeek1MondayJd(isoYear: number): number {
  const jan4Jd = jdFromDate(4, 1, isoYear)
  const jan4IsoDow = ((weekdayFromJd(jan4Jd) + 6) % 7) + 1
  return jan4Jd - (jan4IsoDow - 1)
}

function getIsoWeekFromJd(jd: number): {
  isoYear: number
  week: number
  mondayJd: number
  sundayJd: number
} {
  const isoDow = ((weekdayFromJd(jd) + 6) % 7) + 1
  const mondayJd = jd - (isoDow - 1)
  const thursdayJd = mondayJd + 3
  const isoYear = jdToDate(thursdayJd).year
  const week1MondayJd = getIsoWeek1MondayJd(isoYear)
  const week = Math.floor((mondayJd - week1MondayJd) / 7) + 1
  return { isoYear, week, mondayJd, sundayJd: mondayJd + 6 }
}

function formatDateSpanShort(startDateStr: string, endDateStr: string): string {
  const s = parseIsoDateParts(startDateStr)
  const e = parseIsoDateParts(endDateStr)
  if (!s || !e) return `${startDateStr} – ${endDateStr}`
  const sMon = MONTH_SHORT[s.month - 1]
  const eMon = MONTH_SHORT[e.month - 1]
  if (s.year === e.year && s.month === e.month) {
    return `${sMon} ${s.day}–${e.day}, ${s.year}`
  }
  if (s.year === e.year) {
    return `${sMon} ${s.day} – ${eMon} ${e.day}, ${s.year}`
  }
  return `${sMon} ${s.day}, ${s.year} – ${eMon} ${e.day}, ${e.year}`
}

/** Convert an ISO Solar date ("YYYY-MM-DD") to its canonical periodKey for a horizon. */
export function periodKeyForDate(horizon: JournalHorizon, dateStr: string): string | null {
  const parts = parseIsoDateParts(dateStr)
  if (!parts) return null

  if (horizon === "day") {
    return formatIsoDateParts(parts.year, parts.month, parts.day)
  }
  if (horizon === "week") {
    const jd = jdFromDate(parts.day, parts.month, parts.year)
    const { isoYear, week } = getIsoWeekFromJd(jd)
    return `${String(isoYear).padStart(4, "0")}-W${String(week).padStart(2, "0")}`
  }
  if (horizon === "month") {
    return `${String(parts.year).padStart(4, "0")}-${String(parts.month).padStart(2, "0")}`
  }
  if (horizon === "quarter") {
    const q = Math.floor((parts.month - 1) / 3) + 1
    return `${String(parts.year).padStart(4, "0")}-Q${q}`
  }
  return String(parts.year).padStart(4, "0")
}

/** Parse and validate `(horizon, periodKey)` into exact date bounds, labels, and parent/child links. */
export function resolveJournalPeriod(
  horizon: JournalHorizon,
  periodKey: string,
): ResolvedJournalPeriod | null {
  const trimmed = periodKey.trim()

  if (horizon === "day") {
    const parts = parseIsoDateParts(trimmed)
    if (!parts || parts.year < 1900 || parts.year > 2100) return null
    const jd = jdFromDate(parts.day, parts.month, parts.year)
    const normalized = formatIsoDateParts(parts.year, parts.month, parts.day)
    const weekday = WEEKDAY_LONG[weekdayFromJd(jd)]
    const monthName = MONTH_LONG[parts.month - 1]
    const weekKey = periodKeyForDate("week", normalized)
    return {
      horizon: "day",
      periodKey: normalized,
      startDateStr: normalized,
      endDateStr: normalized,
      title: `${weekday}, ${monthName} ${parts.day}, ${parts.year}`,
      subtitle: normalized,
      childHorizon: null,
      parentHorizon: "week",
      parentPeriodKey: weekKey,
      parentShortLabel: weekKey ? weekKey.slice(5) : null,
    }
  }

  if (horizon === "week") {
    const match = WEEK_KEY_RE.exec(trimmed)
    if (!match) return null
    const isoYear = Number.parseInt(match[1] ?? "", 10)
    const week = Number.parseInt(match[2] ?? "", 10)
    if (isoYear < 1900 || isoYear > 2100 || week < 1 || week > 53) return null
    const week1MondayJd = getIsoWeek1MondayJd(isoYear)
    const mondayJd = week1MondayJd + (week - 1) * 7
    const thursdayDate = jdToDate(mondayJd + 3)
    if (thursdayDate.year !== isoYear) return null

    const mon = jdToDate(mondayJd)
    const sun = jdToDate(mondayJd + 6)
    const startDateStr = formatIsoDateParts(mon.year, mon.month, mon.day)
    const endDateStr = formatIsoDateParts(sun.year, sun.month, sun.day)
    const parentMonthKey = `${String(thursdayDate.year).padStart(4, "0")}-${String(thursdayDate.month).padStart(2, "0")}`
    return {
      horizon: "week",
      periodKey: `${String(isoYear).padStart(4, "0")}-W${String(week).padStart(2, "0")}`,
      startDateStr,
      endDateStr,
      title: `Week ${week}, ${isoYear}`,
      subtitle: formatDateSpanShort(startDateStr, endDateStr),
      childHorizon: "day",
      parentHorizon: "month",
      parentPeriodKey: parentMonthKey,
      parentShortLabel: MONTH_SHORT[thursdayDate.month - 1] ?? parentMonthKey,
    }
  }

  if (horizon === "month") {
    const match = MONTH_KEY_RE.exec(trimmed)
    if (!match) return null
    const year = Number.parseInt(match[1] ?? "", 10)
    const month = Number.parseInt(match[2] ?? "", 10)
    if (year < 1900 || year > 2100 || month < 1 || month > 12) return null
    const lastDay = getDaysInSolarMonth(year, month)
    const startDateStr = formatIsoDateParts(year, month, 1)
    const endDateStr = formatIsoDateParts(year, month, lastDay)
    const q = Math.floor((month - 1) / 3) + 1
    const parentQuarterKey = `${String(year).padStart(4, "0")}-Q${q}`
    return {
      horizon: "month",
      periodKey: `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}`,
      startDateStr,
      endDateStr,
      title: `${MONTH_LONG[month - 1]} ${year}`,
      subtitle: `${lastDay} days · Q${q} ${year}`,
      childHorizon: "week",
      parentHorizon: "quarter",
      parentPeriodKey: parentQuarterKey,
      parentShortLabel: `Q${q}`,
    }
  }

  if (horizon === "quarter") {
    const match = QUARTER_KEY_RE.exec(trimmed)
    if (!match) return null
    const year = Number.parseInt(match[1] ?? "", 10)
    const q = Number.parseInt(match[2] ?? "", 10)
    if (year < 1900 || year > 2100 || q < 1 || q > 4) return null
    const startMonth = (q - 1) * 3 + 1
    const endMonth = startMonth + 2
    const lastDay = getDaysInSolarMonth(year, endMonth)
    const startDateStr = formatIsoDateParts(year, startMonth, 1)
    const endDateStr = formatIsoDateParts(year, endMonth, lastDay)
    return {
      horizon: "quarter",
      periodKey: `${String(year).padStart(4, "0")}-Q${q}`,
      startDateStr,
      endDateStr,
      title: `Q${q} ${year}`,
      subtitle: `${MONTH_SHORT[startMonth - 1]} – ${MONTH_SHORT[endMonth - 1]} ${year}`,
      childHorizon: "month",
      parentHorizon: "year",
      parentPeriodKey: String(year).padStart(4, "0"),
      parentShortLabel: String(year),
    }
  }

  const match = YEAR_KEY_RE.exec(trimmed)
  if (!match) return null
  const year = Number.parseInt(match[1] ?? "", 10)
  if (year < 1900 || year > 2100) return null
  return {
    horizon: "year",
    periodKey: String(year).padStart(4, "0"),
    startDateStr: formatIsoDateParts(year, 1, 1),
    endDateStr: formatIsoDateParts(year, 12, 31),
    title: `Year ${year}`,
    subtitle: `Jan 1 – Dec 31, ${year}`,
    childHorizon: "quarter",
    parentHorizon: null,
    parentPeriodKey: null,
    parentShortLabel: null,
  }
}

/** Step forward or backward by `delta` periods within the same horizon. */
export function stepPeriodKey(
  horizon: JournalHorizon,
  periodKey: string,
  delta: number,
): string | null {
  const resolved = resolveJournalPeriod(horizon, periodKey)
  if (!resolved || !Number.isInteger(delta)) return null

  if (horizon === "day") {
    const parts = parseIsoDateParts(resolved.startDateStr)
    if (!parts) return null
    const next = jdToDate(jdFromDate(parts.day, parts.month, parts.year) + delta)
    return formatIsoDateParts(next.year, next.month, next.day)
  }

  if (horizon === "week") {
    const parts = parseIsoDateParts(resolved.startDateStr)
    if (!parts) return null
    const nextMon = jdToDate(jdFromDate(parts.day, parts.month, parts.year) + delta * 7)
    return periodKeyForDate("week", formatIsoDateParts(nextMon.year, nextMon.month, nextMon.day))
  }

  if (horizon === "month") {
    const match = MONTH_KEY_RE.exec(resolved.periodKey)
    if (!match) return null
    const year = Number.parseInt(match[1] ?? "", 10)
    const monthZero = Number.parseInt(match[2] ?? "", 10) - 1
    const totalMonths = year * 12 + monthZero + delta
    const nextYear = Math.floor(totalMonths / 12)
    const nextMonth = (((totalMonths % 12) + 12) % 12) + 1
    return `${String(nextYear).padStart(4, "0")}-${String(nextMonth).padStart(2, "0")}`
  }

  if (horizon === "quarter") {
    const match = QUARTER_KEY_RE.exec(resolved.periodKey)
    if (!match) return null
    const year = Number.parseInt(match[1] ?? "", 10)
    const qZero = Number.parseInt(match[2] ?? "", 10) - 1
    const totalQuarters = year * 4 + qZero + delta
    const nextYear = Math.floor(totalQuarters / 4)
    const nextQ = (((totalQuarters % 4) + 4) % 4) + 1
    return `${String(nextYear).padStart(4, "0")}-Q${nextQ}`
  }

  const nextYear = Number.parseInt(resolved.periodKey, 10) + delta
  if (nextYear < 1900 || nextYear > 2100) return null
  return String(nextYear).padStart(4, "0")
}

/** Switch to another horizon while preserving the currently viewed date/period anchor. */
export function convertHorizonPreservingContext(
  targetHorizon: JournalHorizon,
  currentPeriod: ResolvedJournalPeriod,
  todayDateStr: string,
): string {
  if (todayDateStr >= currentPeriod.startDateStr && todayDateStr <= currentPeriod.endDateStr) {
    return periodKeyForDate(targetHorizon, todayDateStr) ?? todayDateStr
  }

  let anchorDate = currentPeriod.startDateStr
  if (currentPeriod.horizon === "week" && targetHorizon !== "day") {
    const startParts = parseIsoDateParts(currentPeriod.startDateStr)
    if (startParts) {
      const thursday = jdToDate(jdFromDate(startParts.day, startParts.month, startParts.year) + 3)
      anchorDate = formatIsoDateParts(thursday.year, thursday.month, thursday.day)
    }
  }
  return periodKeyForDate(targetHorizon, anchorDate) ?? todayDateStr
}

/** Return historical echo targets (e.g. 1 Year Ago / 1 Month Ago) for "On This Period". */
export function getPastEchoTargets(horizon: JournalHorizon, periodKey: string): PastEchoTarget[] {
  const resolved = resolveJournalPeriod(horizon, periodKey)
  if (!resolved) return []

  if (horizon === "day") {
    const parts = parseIsoDateParts(resolved.periodKey)
    if (!parts) return []
    const targets: PastEchoTarget[] = []

    const prevYear = parts.year - 1
    const prevYearMaxDay = getDaysInSolarMonth(prevYear, parts.month)
    const yearAgoKey = formatIsoDateParts(
      prevYear,
      parts.month,
      Math.min(parts.day, prevYearMaxDay),
    )
    targets.push({ label: "1 Year Ago", horizon: "day", periodKey: yearAgoKey })

    const prevMonthYear = parts.month === 1 ? parts.year - 1 : parts.year
    const prevMonth = parts.month === 1 ? 12 : parts.month - 1
    const prevMonthMaxDay = getDaysInSolarMonth(prevMonthYear, prevMonth)
    const monthAgoKey = formatIsoDateParts(
      prevMonthYear,
      prevMonth,
      Math.min(parts.day, prevMonthMaxDay),
    )
    targets.push({ label: "1 Month Ago", horizon: "day", periodKey: monthAgoKey })
    return targets
  }

  if (horizon === "week") {
    const match = WEEK_KEY_RE.exec(resolved.periodKey)
    if (!match) return []
    const isoYear = Number.parseInt(match[1] ?? "", 10)
    const week = Number.parseInt(match[2] ?? "", 10)
    const candidate = `${String(isoYear - 1).padStart(4, "0")}-W${String(Math.min(week, 52)).padStart(2, "0")}`
    if (resolveJournalPeriod("week", candidate)) {
      return [{ label: "1 Year Ago", horizon: "week", periodKey: candidate }]
    }
    return []
  }

  if (horizon === "month") {
    const prev = stepPeriodKey("month", resolved.periodKey, -12)
    return prev ? [{ label: "1 Year Ago", horizon: "month", periodKey: prev }] : []
  }

  if (horizon === "quarter") {
    const prev = stepPeriodKey("quarter", resolved.periodKey, -4)
    return prev ? [{ label: "1 Year Ago", horizon: "quarter", periodKey: prev }] : []
  }

  const prev = stepPeriodKey("year", resolved.periodKey, -1)
  return prev ? [{ label: "Previous Year", horizon: "year", periodKey: prev }] : []
}
