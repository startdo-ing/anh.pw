import type {
  LifeActivitySummary,
  LifeChapterColor,
  LifeChapterDto,
  LifeGoalSnapshot,
  LifeJournalSnapshot,
  LifeMilestoneDto,
  LifePersonSnapshot,
} from "./types"

export type LifeBlockState = "past" | "current" | "future"

export interface LifeStats {
  birthDateStr: string
  todayDateStr: string
  estimatedEndDateStr: string
  expectedLifespanYears: number
  ageYears: number
  ageMonths: number
  ageDays: number
  ageExact: number
  totalYears: number
  yearsLived: number
  yearsRemaining: number
  totalMonths: number
  monthsLived: number
  monthsRemaining: number
  totalWeeks: number
  weeksLived: number
  weeksRemaining: number
  totalDays: number
  daysLived: number
  daysRemaining: number
  percentLived: number
  currentYearIndex: number
  currentMonthIndex: number
  currentWeekIndex: number
}

export interface LifeYearBlock {
  index: number // 0 .. N-1 (age)
  age: number
  calendarYear: number
  startDateStr: string
  endDateStr: string
  state: LifeBlockState
  chapterColor: LifeChapterColor | null
  chapterTitle: string | null
  milestoneCount: number
  topMilestoneIcon: string | null
  memoCount: number
  journalCount: number
}

export interface LifeMonthBlock {
  index: number // 0 .. N*12 - 1
  yearIndex: number
  monthInLifeYear: number // 0..11
  calendarYear: number
  calendarMonth: number // 1..12
  monthKey: string // YYYY-MM
  label: string // e.g. "Jan"
  startDateStr: string
  endDateStr: string
  state: LifeBlockState
  chapterColor: LifeChapterColor | null
  chapterTitle: string | null
  milestoneCount: number
  topMilestoneIcon: string | null
  memoCount: number
  journalCount: number
  avgMood: number | null
}

export interface LifeWeekCell {
  index: number // 0 .. N*52 - 1
  yearIndex: number // 0 .. N-1 (row)
  weekInYear: number // 0 .. 51 (col)
  startDateStr: string
  endDateStr: string
  state: LifeBlockState
  chapterColor: LifeChapterColor | null
  hasMilestone: boolean
  milestoneCount: number
  memoCount: number
  hasJournal: boolean
}

export interface LifeDayBlock {
  dateStr: string
  dayOfMonth: number
  weekdayIndex: number // 0=Mon .. 6=Sun
  dayOfLife: number // 1-based; <=0 if before birth
  state: LifeBlockState
  isBeforeBirth: boolean
  chapterColor: LifeChapterColor | null
  chapterTitle: string | null
  milestones: LifeMilestoneDto[]
  memoCount: number
  journalEntry: LifeJournalSnapshot | null
}

export interface LifeAllDayCell {
  index: number
  dateStr: string
  dayOfLife: number
  ageYear: number
  state: LifeBlockState
  chapterColor: LifeChapterColor | null
  hasMilestone: boolean
  milestoneCount: number
  memoCount: number
  hasJournal: boolean
}

export interface PeriodInspectionResult {
  title: string
  subtitle: string
  startDateStr: string
  endDateStr: string
  state: LifeBlockState
  chapters: LifeChapterDto[]
  milestones: LifeMilestoneDto[]
  journalEntries: LifeJournalSnapshot[]
  goals: LifeGoalSnapshot[]
  memoCount: number
  jumpDateStr: string
  journalHorizon: "year" | "month" | "week" | "day"
  journalPeriodKey: string | null
}

export interface PersonLifeEstimate {
  person: LifePersonSnapshot
  ageYears: number
  assumedLifespanYears: number
  remainingYears: number
  remainingWeeks: number
  remainingDays: number
  percentLived: number
  cadenceDays: number
  cadenceSource: "custom" | "circle"
  estimatedRemainingVisits: number
  isPastAssumedLifespan: boolean
}

const MS_PER_DAY = 86_400_000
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
]

const DEFAULT_CIRCLE_CADENCE_DAYS: Record<LifePersonSnapshot["circle"], number> = {
  family: 21,
  inner: 14,
  close: 45,
  work: 30,
  acquaintance: 180,
}

export function parseIsoDateUtc(dateStr: string): Date {
  const [y, m, d] = dateStr.split("-").map(Number)
  return new Date(Date.UTC(y, (m || 1) - 1, d || 1))
}

export function formatIsoDateUtc(date: Date): string {
  const y = date.getUTCFullYear()
  const m = String(date.getUTCMonth() + 1).padStart(2, "0")
  const d = String(date.getUTCDate()).padStart(2, "0")
  return `${y}-${m}-${d}`
}

export function addDaysUtc(date: Date, days: number): Date {
  return new Date(date.getTime() + days * MS_PER_DAY)
}

export function addYearsIso(dateStr: string, years: number): string {
  const [y, m, d] = dateStr.split("-").map(Number)
  const targetYear = y + years
  const lastDayOfMonth = new Date(Date.UTC(targetYear, m, 0)).getUTCDate()
  const clampedDay = Math.min(d, lastDayOfMonth)
  return `${targetYear}-${String(m).padStart(2, "0")}-${String(clampedDay).padStart(2, "0")}`
}

export function addMonthsIso(dateStr: string, months: number): string {
  const [y, m, d] = dateStr.split("-").map(Number)
  const totalMonths = y * 12 + (m - 1) + months
  const targetYear = Math.floor(totalMonths / 12)
  const targetMonthIndex = ((totalMonths % 12) + 12) % 12
  const lastDay = new Date(Date.UTC(targetYear, targetMonthIndex + 1, 0)).getUTCDate()
  const clampedDay = Math.min(d, lastDay)
  return `${targetYear}-${String(targetMonthIndex + 1).padStart(2, "0")}-${String(clampedDay).padStart(2, "0")}`
}

export function diffDaysIso(startDateStr: string, endDateStr: string): number {
  const a = parseIsoDateUtc(startDateStr).getTime()
  const b = parseIsoDateUtc(endDateStr).getTime()
  return Math.floor((b - a) / MS_PER_DAY)
}

function getBlockState(
  startDateStr: string,
  endDateStr: string,
  todayDateStr: string,
): LifeBlockState {
  if (todayDateStr < startDateStr) return "future"
  if (todayDateStr > endDateStr) return "past"
  return "current"
}

function rangesOverlap(aStart: string, aEnd: string, bStart: string, bEnd: string): boolean {
  return aStart <= bEnd && aEnd >= bStart
}

function findPrimaryChapterForRange(
  chapters: LifeChapterDto[],
  startDateStr: string,
  endDateStr: string,
  todayDateStr: string,
): LifeChapterDto | null {
  let matched: LifeChapterDto | null = null
  for (const ch of chapters) {
    const chEnd = ch.endDateStr ?? todayDateStr
    if (rangesOverlap(ch.startDateStr, chEnd, startDateStr, endDateStr)) {
      matched = ch
    }
  }
  return matched
}

export function computeLifeStats(
  birthDateStr: string,
  expectedLifespanYears: number,
  todayDateStr: string,
): LifeStats {
  const totalYears = Math.min(120, Math.max(40, Math.round(expectedLifespanYears || 80)))
  const estimatedEndDateStr = addYearsIso(birthDateStr, totalYears)

  const totalDays = Math.max(1, diffDaysIso(birthDateStr, estimatedEndDateStr))
  const rawDaysLived = diffDaysIso(birthDateStr, todayDateStr)
  const daysLived = Math.max(0, Math.min(totalDays, rawDaysLived))
  const daysRemaining = Math.max(0, totalDays - daysLived)

  const totalWeeks = totalYears * 52
  const weeksLived = Math.max(0, Math.min(totalWeeks, Math.floor(daysLived / 7)))
  const weeksRemaining = Math.max(0, totalWeeks - weeksLived)

  const totalMonths = totalYears * 12

  const [by, bm, bd] = birthDateStr.split("-").map(Number)
  const [ty, tm, td] = todayDateStr.split("-").map(Number)

  let ageYears = ty - by
  let ageMonths = tm - bm
  let ageDays = td - bd

  if (ageDays < 0) {
    ageMonths -= 1
    const prevMonthLastDay = new Date(Date.UTC(ty, tm - 1, 0)).getUTCDate()
    ageDays += prevMonthLastDay
  }
  if (ageMonths < 0) {
    ageYears -= 1
    ageMonths += 12
  }
  if (ageYears < 0) {
    ageYears = 0
    ageMonths = 0
    ageDays = 0
  }

  const monthsLived = Math.max(0, Math.min(totalMonths, ageYears * 12 + ageMonths))
  const monthsRemaining = Math.max(0, totalMonths - monthsLived)
  const yearsLived = Math.max(0, Math.min(totalYears, ageYears))
  const yearsRemaining = Math.max(0, totalYears - yearsLived)
  const ageExact = Math.max(0, rawDaysLived / 365.2425)
  const percentLived = Math.min(100, Math.max(0, (daysLived / totalDays) * 100))

  const currentYearIndex = Math.min(totalYears - 1, Math.max(0, ageYears))
  const currentMonthIndex = Math.min(totalMonths - 1, Math.max(0, monthsLived))
  const currentWeekIndex = Math.min(totalWeeks - 1, Math.max(0, weeksLived))

  return {
    birthDateStr,
    todayDateStr,
    estimatedEndDateStr,
    expectedLifespanYears: totalYears,
    ageYears,
    ageMonths,
    ageDays,
    ageExact,
    totalYears,
    yearsLived,
    yearsRemaining,
    totalMonths,
    monthsLived,
    monthsRemaining,
    totalWeeks,
    weeksLived,
    weeksRemaining,
    totalDays,
    daysLived,
    daysRemaining,
    percentLived,
    currentYearIndex,
    currentMonthIndex,
    currentWeekIndex,
  }
}

function getPinnedMilestones(milestones: LifeMilestoneDto[]): LifeMilestoneDto[] {
  return milestones.filter(
    (m) =>
      (m.kind === "milestone" && m.dateStr) ||
      (m.kind === "bucket" && m.isDone && (m.completedDateStr || m.dateStr)),
  )
}

function milestoneDate(m: LifeMilestoneDto): string | null {
  if (m.kind === "bucket") return m.completedDateStr ?? m.dateStr
  return m.dateStr
}

export function buildYearBlocks(
  birthDateStr: string,
  expectedLifespanYears: number,
  todayDateStr: string,
  chapters: LifeChapterDto[],
  milestones: LifeMilestoneDto[],
  activity: LifeActivitySummary,
): LifeYearBlock[] {
  const totalYears = Math.min(120, Math.max(40, Math.round(expectedLifespanYears || 80)))
  const birthYear = Number(birthDateStr.slice(0, 4))
  const pinned = getPinnedMilestones(milestones)
  const blocks: LifeYearBlock[] = []

  for (let i = 0; i < totalYears; i++) {
    const startDateStr = addYearsIso(birthDateStr, i)
    const nextStart = addYearsIso(birthDateStr, i + 1)
    const endDateStr = formatIsoDateUtc(addDaysUtc(parseIsoDateUtc(nextStart), -1))
    const calendarYear = birthYear + i
    const state = getBlockState(startDateStr, endDateStr, todayDateStr)
    const chapter = findPrimaryChapterForRange(chapters, startDateStr, endDateStr, todayDateStr)

    let milestoneCount = 0
    let topMilestoneIcon: string | null = null
    for (const m of pinned) {
      const d = milestoneDate(m)
      if (d && d >= startDateStr && d <= endDateStr) {
        milestoneCount++
        if (!topMilestoneIcon) topMilestoneIcon = m.icon || "★"
      }
    }

    const memoCount = activity.memoCountsByYear[String(calendarYear)] ?? 0
    let journalCount = 0
    for (const j of activity.journalEntries) {
      if (rangesOverlap(j.startDateStr, j.endDateStr, startDateStr, endDateStr)) {
        journalCount++
      }
    }

    blocks.push({
      index: i,
      age: i,
      calendarYear,
      startDateStr,
      endDateStr,
      state,
      chapterColor: chapter?.color ?? null,
      chapterTitle: chapter?.title ?? null,
      milestoneCount,
      topMilestoneIcon,
      memoCount,
      journalCount,
    })
  }

  return blocks
}

export function buildMonthBlocksForCalendarYear(
  calendarYear: number,
  birthDateStr: string,
  todayDateStr: string,
  chapters: LifeChapterDto[],
  milestones: LifeMilestoneDto[],
  activity: LifeActivitySummary,
): LifeMonthBlock[] {
  const birthYear = Number(birthDateStr.slice(0, 4))
  const yearIndex = Math.max(0, calendarYear - birthYear)
  const pinned = getPinnedMilestones(milestones)
  const blocks: LifeMonthBlock[] = []

  for (let m = 1; m <= 12; m++) {
    const mm = String(m).padStart(2, "0")
    const monthKey = `${calendarYear}-${mm}`
    const startDateStr = `${monthKey}-01`
    const lastDay = new Date(Date.UTC(calendarYear, m, 0)).getUTCDate()
    const endDateStr = `${monthKey}-${String(lastDay).padStart(2, "0")}`
    const state = getBlockState(startDateStr, endDateStr, todayDateStr)
    const chapter = findPrimaryChapterForRange(chapters, startDateStr, endDateStr, todayDateStr)

    let milestoneCount = 0
    let topMilestoneIcon: string | null = null
    for (const item of pinned) {
      const d = milestoneDate(item)
      if (d && d >= startDateStr && d <= endDateStr) {
        milestoneCount++
        if (!topMilestoneIcon) topMilestoneIcon = item.icon || "★"
      }
    }

    const memoCount = activity.memoCountsByMonth[monthKey] ?? 0
    let journalCount = 0
    let moodSum = 0
    let moodCount = 0
    for (const j of activity.journalEntries) {
      if (rangesOverlap(j.startDateStr, j.endDateStr, startDateStr, endDateStr)) {
        journalCount++
        if (typeof j.mood === "number") {
          moodSum += j.mood
          moodCount++
        }
      }
    }

    blocks.push({
      index: yearIndex * 12 + (m - 1),
      yearIndex,
      monthInLifeYear: m - 1,
      calendarYear,
      calendarMonth: m,
      monthKey,
      label: MONTH_SHORT[m - 1],
      startDateStr,
      endDateStr,
      state,
      chapterColor: chapter?.color ?? null,
      chapterTitle: chapter?.title ?? null,
      milestoneCount,
      topMilestoneIcon,
      memoCount,
      journalCount,
      avgMood: moodCount > 0 ? Math.round((moodSum / moodCount) * 10) / 10 : null,
    })
  }

  return blocks
}

export function buildAllMonthBlocks(
  birthDateStr: string,
  expectedLifespanYears: number,
  todayDateStr: string,
  chapters: LifeChapterDto[],
  milestones: LifeMilestoneDto[],
  activity: LifeActivitySummary,
): LifeMonthBlock[] {
  const totalYears = Math.min(120, Math.max(40, Math.round(expectedLifespanYears || 80)))
  const pinned = getPinnedMilestones(milestones)
  const blocks: LifeMonthBlock[] = []

  for (let i = 0; i < totalYears * 12; i++) {
    const startDateStr = addMonthsIso(birthDateStr, i)
    const nextStart = addMonthsIso(birthDateStr, i + 1)
    const endDateStr = formatIsoDateUtc(addDaysUtc(parseIsoDateUtc(nextStart), -1))
    const calendarYear = Number(startDateStr.slice(0, 4))
    const calendarMonth = Number(startDateStr.slice(5, 7))
    const monthKey = startDateStr.slice(0, 7)
    const state = getBlockState(startDateStr, endDateStr, todayDateStr)
    const chapter = findPrimaryChapterForRange(chapters, startDateStr, endDateStr, todayDateStr)

    let milestoneCount = 0
    let topMilestoneIcon: string | null = null
    for (const item of pinned) {
      const d = milestoneDate(item)
      if (d && d >= startDateStr && d <= endDateStr) {
        milestoneCount++
        if (!topMilestoneIcon) topMilestoneIcon = item.icon || "★"
      }
    }

    const memoCount = activity.memoCountsByMonth[monthKey] ?? 0
    let journalCount = 0
    for (const j of activity.journalEntries) {
      if (rangesOverlap(j.startDateStr, j.endDateStr, startDateStr, endDateStr)) {
        journalCount++
      }
    }

    blocks.push({
      index: i,
      yearIndex: Math.floor(i / 12),
      monthInLifeYear: i % 12,
      calendarYear,
      calendarMonth,
      monthKey,
      label: MONTH_SHORT[calendarMonth - 1] ?? "",
      startDateStr,
      endDateStr,
      state,
      chapterColor: chapter?.color ?? null,
      chapterTitle: chapter?.title ?? null,
      milestoneCount,
      topMilestoneIcon,
      memoCount,
      journalCount,
      avgMood: null,
    })
  }

  return blocks
}

export function buildWeekMatrix(
  birthDateStr: string,
  expectedLifespanYears: number,
  todayDateStr: string,
  chapters: LifeChapterDto[],
  milestones: LifeMilestoneDto[],
  activity: LifeActivitySummary,
): LifeWeekCell[] {
  const totalYears = Math.min(120, Math.max(40, Math.round(expectedLifespanYears || 80)))
  const birthMs = parseIsoDateUtc(birthDateStr).getTime()
  const totalWeeks = totalYears * 52

  // Pre-index milestones by week index for O(1) lookup
  const milestoneCountByWeek = new Map<number, number>()
  for (const m of getPinnedMilestones(milestones)) {
    const d = milestoneDate(m)
    if (!d) continue
    const w = Math.floor((parseIsoDateUtc(d).getTime() - birthMs) / (7 * MS_PER_DAY))
    if (w >= 0 && w < totalWeeks) {
      milestoneCountByWeek.set(w, (milestoneCountByWeek.get(w) ?? 0) + 1)
    }
  }

  // Pre-index memos by week index for O(1) lookup
  const memoCountByWeek = new Map<number, number>()
  for (const [dayStr, count] of Object.entries(activity.memoCountsByDay)) {
    if (count <= 0) continue
    const w = Math.floor((parseIsoDateUtc(dayStr).getTime() - birthMs) / (7 * MS_PER_DAY))
    if (w >= 0 && w < totalWeeks) {
      memoCountByWeek.set(w, (memoCountByWeek.get(w) ?? 0) + count)
    }
  }

  // Pre-index journal entries by week index
  const journalWeeks = new Set<number>()
  for (const j of activity.journalEntries) {
    if (j.horizon === "day" || j.horizon === "week") {
      const w = Math.floor((parseIsoDateUtc(j.startDateStr).getTime() - birthMs) / (7 * MS_PER_DAY))
      if (w >= 0 && w < totalWeeks) journalWeeks.add(w)
    }
  }

  // Precompute chapter week intervals
  const chapterIntervals = chapters.map((ch) => {
    const startW = Math.floor(
      (parseIsoDateUtc(ch.startDateStr).getTime() - birthMs) / (7 * MS_PER_DAY),
    )
    const endDate = ch.endDateStr ?? todayDateStr
    const endW = Math.floor((parseIsoDateUtc(endDate).getTime() - birthMs) / (7 * MS_PER_DAY))
    return { startW, endW, color: ch.color }
  })

  const todayWeek = Math.floor(
    (parseIsoDateUtc(todayDateStr).getTime() - birthMs) / (7 * MS_PER_DAY),
  )
  const cells: LifeWeekCell[] = new Array(totalWeeks)

  for (let i = 0; i < totalWeeks; i++) {
    const startMs = birthMs + i * 7 * MS_PER_DAY
    const endMs = startMs + 6 * MS_PER_DAY
    const startDateStr = formatIsoDateUtc(new Date(startMs))
    const endDateStr = formatIsoDateUtc(new Date(endMs))

    let state: LifeBlockState = "future"
    if (i < todayWeek) state = "past"
    else if (i === todayWeek) state = "current"

    let chapterColor: LifeChapterColor | null = null
    for (const ci of chapterIntervals) {
      if (i >= ci.startW && i <= ci.endW) {
        chapterColor = ci.color
      }
    }

    const milestoneCount = milestoneCountByWeek.get(i) ?? 0

    cells[i] = {
      index: i,
      yearIndex: Math.floor(i / 52),
      weekInYear: i % 52,
      startDateStr,
      endDateStr,
      state,
      chapterColor,
      hasMilestone: milestoneCount > 0,
      milestoneCount,
      memoCount: memoCountByWeek.get(i) ?? 0,
      hasJournal: journalWeeks.has(i),
    }
  }

  return cells
}

export function buildAllDayMatrix(
  birthDateStr: string,
  expectedLifespanYears: number,
  todayDateStr: string,
  chapters: LifeChapterDto[],
  milestones: LifeMilestoneDto[],
  activity: LifeActivitySummary,
): LifeAllDayCell[] {
  const totalYears = Math.min(120, Math.max(40, Math.round(expectedLifespanYears || 80)))
  const estimatedEndDateStr = addYearsIso(birthDateStr, totalYears)
  const birthMs = parseIsoDateUtc(birthDateStr).getTime()
  const totalDays = Math.max(1, diffDaysIso(birthDateStr, estimatedEndDateStr))
  const todayDayIndex = Math.floor((parseIsoDateUtc(todayDateStr).getTime() - birthMs) / MS_PER_DAY)

  const milestoneCountByDay = new Map<number, number>()
  for (const m of getPinnedMilestones(milestones)) {
    const d = milestoneDate(m)
    if (!d) continue
    const idx = Math.floor((parseIsoDateUtc(d).getTime() - birthMs) / MS_PER_DAY)
    if (idx >= 0 && idx < totalDays) {
      milestoneCountByDay.set(idx, (milestoneCountByDay.get(idx) ?? 0) + 1)
    }
  }

  const memoCountByDayIdx = new Map<number, number>()
  for (const [dayStr, count] of Object.entries(activity.memoCountsByDay)) {
    if (count <= 0) continue
    const idx = Math.floor((parseIsoDateUtc(dayStr).getTime() - birthMs) / MS_PER_DAY)
    if (idx >= 0 && idx < totalDays) {
      memoCountByDayIdx.set(idx, count)
    }
  }

  const journalDaySet = new Set<number>()
  for (const j of activity.journalEntries) {
    if (j.horizon === "day") {
      const idx = Math.floor((parseIsoDateUtc(j.periodKey).getTime() - birthMs) / MS_PER_DAY)
      if (idx >= 0 && idx < totalDays) journalDaySet.add(idx)
    }
  }

  const chapterIntervals = chapters.map((ch) => {
    const startIdx = Math.floor((parseIsoDateUtc(ch.startDateStr).getTime() - birthMs) / MS_PER_DAY)
    const endDate = ch.endDateStr ?? todayDateStr
    const endIdx = Math.floor((parseIsoDateUtc(endDate).getTime() - birthMs) / MS_PER_DAY)
    return { startIdx, endIdx, color: ch.color }
  })

  const cells: LifeAllDayCell[] = new Array(totalDays)
  const cursor = new Date(birthMs)

  for (let i = 0; i < totalDays; i++) {
    const y = cursor.getUTCFullYear()
    const m = String(cursor.getUTCMonth() + 1).padStart(2, "0")
    const d = String(cursor.getUTCDate()).padStart(2, "0")
    const dateStr = `${y}-${m}-${d}`

    let state: LifeBlockState = "future"
    if (i < todayDayIndex) state = "past"
    else if (i === todayDayIndex) state = "current"

    let chapterColor: LifeChapterColor | null = null
    for (const ci of chapterIntervals) {
      if (i >= ci.startIdx && i <= ci.endIdx) {
        chapterColor = ci.color
      }
    }

    const milestoneCount = milestoneCountByDay.get(i) ?? 0

    cells[i] = {
      index: i,
      dateStr,
      dayOfLife: i + 1,
      ageYear: Math.floor(i / 365.2425),
      state,
      chapterColor,
      hasMilestone: milestoneCount > 0,
      milestoneCount,
      memoCount: memoCountByDayIdx.get(i) ?? 0,
      hasJournal: journalDaySet.has(i),
    }

    cursor.setUTCDate(cursor.getUTCDate() + 1)
  }

  return cells
}

export function buildDayBlocksForMonth(
  birthDateStr: string,
  calendarYear: number,
  calendarMonth: number,
  todayDateStr: string,
  chapters: LifeChapterDto[],
  milestones: LifeMilestoneDto[],
  activity: LifeActivitySummary,
): LifeDayBlock[] {
  const daysInMonth = new Date(Date.UTC(calendarYear, calendarMonth, 0)).getUTCDate()
  const mm = String(calendarMonth).padStart(2, "0")
  const pinned = getPinnedMilestones(milestones)
  const dayJournals = new Map<string, LifeJournalSnapshot>()
  for (const j of activity.journalEntries) {
    if (j.horizon === "day") {
      dayJournals.set(j.periodKey, j)
    }
  }

  const blocks: LifeDayBlock[] = []
  for (let d = 1; d <= daysInMonth; d++) {
    const dateStr = `${calendarYear}-${mm}-${String(d).padStart(2, "0")}`
    const dt = parseIsoDateUtc(dateStr)
    const utcDay = dt.getUTCDay()
    const weekdayIndex = utcDay === 0 ? 6 : utcDay - 1 // Mon=0..Sun=6
    const dayOffset = diffDaysIso(birthDateStr, dateStr)
    const dayOfLife = dayOffset + 1
    const isBeforeBirth = dayOffset < 0
    const state = getBlockState(dateStr, dateStr, todayDateStr)
    const chapter = findPrimaryChapterForRange(chapters, dateStr, dateStr, todayDateStr)

    const dayMilestones = pinned.filter((m) => milestoneDate(m) === dateStr)
    const memoCount = activity.memoCountsByDay[dateStr] ?? 0
    const journalEntry = dayJournals.get(dateStr) ?? null

    blocks.push({
      dateStr,
      dayOfMonth: d,
      weekdayIndex,
      dayOfLife,
      state,
      isBeforeBirth,
      chapterColor: chapter?.color ?? null,
      chapterTitle: chapter?.title ?? null,
      milestones: dayMilestones,
      memoCount,
      journalEntry,
    })
  }

  return blocks
}

export function inspectPeriodRange(params: {
  title: string
  subtitle: string
  startDateStr: string
  endDateStr: string
  todayDateStr: string
  chapters: LifeChapterDto[]
  milestones: LifeMilestoneDto[]
  activity: LifeActivitySummary
  journalHorizon: "year" | "month" | "week" | "day"
  journalPeriodKey: string | null
}): PeriodInspectionResult {
  const {
    title,
    subtitle,
    startDateStr,
    endDateStr,
    todayDateStr,
    chapters,
    milestones,
    activity,
    journalHorizon,
    journalPeriodKey,
  } = params

  const state = getBlockState(startDateStr, endDateStr, todayDateStr)
  const matchingChapters = chapters.filter((ch) =>
    rangesOverlap(ch.startDateStr, ch.endDateStr ?? todayDateStr, startDateStr, endDateStr),
  )

  const matchingMilestones = getPinnedMilestones(milestones).filter((m) => {
    const d = milestoneDate(m)
    return Boolean(d && d >= startDateStr && d <= endDateStr)
  })

  const matchingJournals = activity.journalEntries.filter((j) =>
    rangesOverlap(j.startDateStr, j.endDateStr, startDateStr, endDateStr),
  )

  const matchingGoals = activity.goals.filter((g) =>
    rangesOverlap(g.startDateStr, g.endDateStr, startDateStr, endDateStr),
  )

  let memoCount = 0
  for (const [dayStr, count] of Object.entries(activity.memoCountsByDay)) {
    if (dayStr >= startDateStr && dayStr <= endDateStr) {
      memoCount += count
    }
  }

  const jumpDateStr =
    todayDateStr >= startDateStr && todayDateStr <= endDateStr ? todayDateStr : startDateStr

  return {
    title,
    subtitle,
    startDateStr,
    endDateStr,
    state,
    chapters: matchingChapters,
    milestones: matchingMilestones,
    journalEntries: matchingJournals.slice(0, 8),
    goals: matchingGoals.slice(0, 8),
    memoCount,
    jumpDateStr,
    journalHorizon,
    journalPeriodKey,
  }
}

export function computePeopleTimeline(
  people: LifePersonSnapshot[],
  todayDateStr: string,
  assumedLifespanYears = 82,
): PersonLifeEstimate[] {
  const lifespan = Math.min(110, Math.max(60, Math.round(assumedLifespanYears)))
  const results: PersonLifeEstimate[] = []

  for (const person of people) {
    const month = String(person.birthdayMonth ?? 6).padStart(2, "0")
    const day = String(person.birthdayDay ?? 15).padStart(2, "0")
    const birthDateStr = `${person.birthdayYear}-${month}-${day}`
    const endDateStr = addYearsIso(birthDateStr, lifespan)

    const totalDays = Math.max(1, diffDaysIso(birthDateStr, endDateStr))
    const daysLived = Math.max(0, diffDaysIso(birthDateStr, todayDateStr))
    const remainingDays = Math.max(0, totalDays - daysLived)
    const remainingWeeks = Math.floor(remainingDays / 7)
    const remainingYears = Math.round((remainingDays / 365.2425) * 10) / 10
    const ageYears = Math.max(0, Math.floor(daysLived / 365.2425))
    const percentLived = Math.min(100, Math.max(0, (daysLived / totalDays) * 100))

    const hasCustomCadence = typeof person.cadenceDays === "number" && person.cadenceDays > 0
    const cadenceDays = hasCustomCadence
      ? (person.cadenceDays as number)
      : DEFAULT_CIRCLE_CADENCE_DAYS[person.circle]
    const estimatedRemainingVisits = Math.max(0, Math.floor(remainingDays / cadenceDays))

    results.push({
      person,
      ageYears,
      assumedLifespanYears: lifespan,
      remainingYears,
      remainingWeeks,
      remainingDays,
      percentLived,
      cadenceDays,
      cadenceSource: hasCustomCadence ? "custom" : "circle",
      estimatedRemainingVisits,
      isPastAssumedLifespan: remainingDays === 0,
    })
  }

  // Sort by fewest remaining years first (most precious time at top)
  results.sort((a, b) => a.remainingDays - b.remainingDays)
  return results
}
