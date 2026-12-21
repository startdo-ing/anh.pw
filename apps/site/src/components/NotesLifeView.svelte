<script lang="ts">
  import {
    SegmentedControl,
    SegmentedControlIndicator,
    SegmentedControlItem,
  } from "@ui-sdk/svelte/segmented-control"
  import { createTranslator, type Locale, localeToDateLocale } from "../lib/i18n"
  import { periodKeyForDate } from "../lib/journal/periods"
  import {
    buildLifeCalendarSvg,
    downloadSvgAsPng,
    downloadSvgString,
  } from "../lib/life/exportGrid"
  import {
    buildAllDayMatrix,
    buildAllMonthBlocks,
    buildDayBlocksForMonth,
    buildMonthBlocksForCalendarYear,
    buildWeekMatrix,
    buildYearBlocks,
    computeLifeStats,
    computePeopleTimeline,
    inspectPeriodRange,
    type LifeAllDayCell,
    type LifeBlockState,
    type LifeDayBlock,
    type LifeMonthBlock,
    type LifeWeekCell,
    type LifeYearBlock,
    type PeriodInspectionResult,
  } from "../lib/life/lifeCalendar"
  import {
    LIFE_CHAPTER_COLORS,
    LIFE_CHAPTER_PALETTE,
    LIFE_MILESTONE_CATEGORIES,
    LIFE_MILESTONE_CATEGORY_META,
    type LifeCalendarWorkspace,
    type LifeChapterColor,
    type LifeChapterDto,
    type LifeDefaultZoom,
    type LifeMilestoneCategory,
    type LifeMilestoneDto,
    type LifeProfileDto,
    type LifeZoomLevel,
  } from "../lib/life/types"
  import { toast } from "../lib/toast"
  import LifeMatrixCanvas, { type MatrixCellInput } from "./LifeMatrixCanvas.svelte"
  import VirtualWindow from "./VirtualWindow.svelte"

  interface Props {
    workspace: LifeCalendarWorkspace | null
    todayDateStr: string
    isLoading: boolean
    locale: Locale
    onWorkspaceChange: (next: LifeCalendarWorkspace) => void
    onOpenTimelineDate: (dateStr: string) => void
    onOpenReflection: (horizon: "day" | "week" | "month" | "quarter" | "year", periodKey: string) => void
    onOpenPerson: (personId: string) => void
    onOpenGoal: (goalId: string) => void
    onOpenPeopleView: () => void
    onOpenGoalsView: () => void
  }

  const {
    workspace,
    todayDateStr,
    isLoading,
    locale,
    onWorkspaceChange,
    onOpenTimelineDate,
    onOpenReflection,
    onOpenPerson,
    onOpenGoal,
    onOpenPeopleView,
    onOpenGoalsView,
  }: Props = $props()

  const translator = $derived(createTranslator(locale))
  const t = $derived(translator.t)
  const dateLocale = $derived(localeToDateLocale(locale))

  type LifeSection = "grid" | "story" | "bucket" | "people"
  type MonthsDisplayMode = "all" | "year"
  type DaysDisplayMode = "all" | "month"

  let activeSection = $state<LifeSection>("grid")
  let zoomLevel = $state<LifeZoomLevel>("weeks")
  let hasInitializedZoom = $state(false)
  let monthsDisplayMode = $state<MonthsDisplayMode>("all")
  let daysDisplayMode = $state<DaysDisplayMode>("all")
  let focusedYear = $state<number>(Number(todayDateStr.slice(0, 4)) || 2026)
  let focusedMonth = $state<number>(Number(todayDateStr.slice(5, 7)) || 1)
  let showActivityOverlay = $state(false)
  let now = $state(new Date())
  let selectedMatrixIndex = $state<number | null>(null)
  let selectedInspection = $state.raw<PeriodInspectionResult | null>(null)

  // Settings form state
  let showSettings = $state(false)
  let settingsBirthDate = $state("1995-01-01")
  let settingsLifespan = $state(80)
  let settingsDefaultZoom = $state<LifeDefaultZoom>("weeks")
  let settingsMotto = $state("")
  let isSavingProfile = $state(false)

  // Chapter form state
  let editingChapterId = $state<string | null>(null)
  let chapterTitle = $state("")
  let chapterStart = $state("")
  let chapterEnd = $state("")
  let chapterColor = $state<LifeChapterColor>("indigo")
  let chapterDescription = $state("")
  let isSavingChapter = $state(false)

  // Milestone form state
  let showQuickMilestoneForm = $state(false)
  let editingMilestoneId = $state<string | null>(null)
  let milestoneTitle = $state("")
  let milestoneDate = $state("")
  let milestoneCategory = $state<LifeMilestoneCategory>("personal")
  let milestoneIcon = $state("★")
  let milestoneNote = $state("")
  let isSavingMilestone = $state(false)

  // Bucket list form & filter
  let bucketFilterCategory = $state<"all" | LifeMilestoneCategory>("all")
  let bucketTitle = $state("")
  let bucketCategory = $state<LifeMilestoneCategory>("travel")
  let bucketNote = $state("")
  let isSavingBucket = $state(false)

  // People timeline controls
  let peopleAssumedLifespan = $state(82)
  let peopleCircleFilter = $state<"all" | "family" | "inner" | "close" | "work" | "acquaintance">("all")

  // Export busy state
  let isExporting = $state(false)
  let viewportWidth = $state(1200)
  const isDesktop = $derived(viewportWidth >= 900)

  const profile = $derived(workspace?.profile ?? null)
  const fitGridViewport = $derived(isDesktop && Boolean(profile) && !isLoading && activeSection === "grid")
  const chapters = $derived(workspace?.chapters ?? [])
  const milestones = $derived(workspace?.milestones ?? [])
  const activity = $derived(
    workspace?.activity ?? {
      memoCountsByYear: {},
      memoCountsByMonth: {},
      memoCountsByDay: {},
      journalEntries: [],
      goals: [],
    },
  )
  const peopleList = $derived(workspace?.people ?? [])

  $effect(() => {
    const timer = setInterval(() => {
      now = new Date()
    }, 1000)
    return () => clearInterval(timer)
  })

  const ageHours = $derived(String(now.getHours()).padStart(2, "0"))
  const ageMinutes = $derived(String(now.getMinutes()).padStart(2, "0"))
  const ageSeconds = $derived(String(now.getSeconds()).padStart(2, "0"))

  $effect(() => {
    if (profile && !hasInitializedZoom) {
      zoomLevel = profile.defaultZoom
      hasInitializedZoom = true
    }
  })

  const stats = $derived.by(() => {
    if (!profile) return null
    return computeLifeStats(profile.birthDateStr, profile.expectedLifespanYears, todayDateStr)
  })

  const birthYear = $derived(profile ? Number(profile.birthDateStr.slice(0, 4)) : 1995)

  const yearBlocks = $derived.by(() => {
    if (!profile) return []
    return buildYearBlocks(
      profile.birthDateStr,
      profile.expectedLifespanYears,
      todayDateStr,
      chapters,
      milestones,
      activity,
    )
  })

  const focusedYearMonths = $derived.by(() => {
    if (!profile || zoomLevel !== "months" || monthsDisplayMode !== "year") return []
    return buildMonthBlocksForCalendarYear(
      focusedYear,
      profile.birthDateStr,
      todayDateStr,
      chapters,
      milestones,
      activity,
    )
  })

  const allLifeMonths = $derived.by(() => {
    if (!profile || zoomLevel !== "months" || monthsDisplayMode !== "all") return []
    return buildAllMonthBlocks(
      profile.birthDateStr,
      profile.expectedLifespanYears,
      todayDateStr,
      chapters,
      milestones,
      activity,
    )
  })

  const allMonthMatrixCells = $derived.by((): MatrixCellInput[] => {
    return allLifeMonths.map((b) => ({
      index: b.index,
      state: b.state,
      chapterColor: b.chapterColor,
      hasMilestone: b.milestoneCount > 0,
      milestoneCount: b.milestoneCount,
      memoCount: b.memoCount,
      hasJournal: b.journalCount > 0,
      tooltipTitle: `${monthShort(b.calendarMonth)} ${b.calendarYear}`,
      tooltipBadge: t("life.ageLabel", { age: b.yearIndex }),
      tooltipDates: `${b.startDateStr} → ${b.endDateStr}`,
    }))
  })

  const weekCells = $derived.by(() => {
    if (!profile) return []
    return buildWeekMatrix(
      profile.birthDateStr,
      profile.expectedLifespanYears,
      todayDateStr,
      chapters,
      milestones,
      activity,
    )
  })

  const weekMatrixCells = $derived.by((): MatrixCellInput[] => {
    return weekCells.map((w) => ({
      index: w.index,
      state: w.state,
      chapterColor: w.chapterColor,
      hasMilestone: w.hasMilestone,
      milestoneCount: w.milestoneCount,
      memoCount: w.memoCount,
      hasJournal: w.hasJournal,
      tooltipTitle: `${t("life.ageLabel", { age: w.yearIndex })} · W${w.weekInYear + 1}`,
      tooltipBadge: String(birthYear + w.yearIndex),
      tooltipDates: `${w.startDateStr} → ${w.endDateStr}`,
    }))
  })

  const allLifeDays = $derived.by(() => {
    if (!profile || zoomLevel !== "days" || daysDisplayMode !== "all") return []
    return buildAllDayMatrix(
      profile.birthDateStr,
      profile.expectedLifespanYears,
      todayDateStr,
      chapters,
      milestones,
      activity,
    )
  })

  const allDayMatrixCells = $derived.by((): MatrixCellInput[] => {
    return allLifeDays.map((d) => ({
      index: d.index,
      state: d.state,
      chapterColor: d.chapterColor,
      hasMilestone: d.hasMilestone,
      milestoneCount: d.milestoneCount,
      memoCount: d.memoCount,
      hasJournal: d.hasJournal,
      tooltipTitle: d.dateStr,
      tooltipBadge: `#${d.dayOfLife.toLocaleString(dateLocale)}`,
      tooltipDates: t("life.ageLabel", { age: d.ageYear }),
    }))
  })

  const focusedMonthDays = $derived.by(() => {
    if (!profile || zoomLevel !== "days" || daysDisplayMode !== "month") return []
    return buildDayBlocksForMonth(
      profile.birthDateStr,
      focusedYear,
      focusedMonth,
      todayDateStr,
      chapters,
      milestones,
      activity,
    )
  })

  const pinnedMilestones = $derived(
    milestones
      .filter((m) => m.kind === "milestone")
      .sort((a, b) => (a.dateStr ?? "").localeCompare(b.dateStr ?? "")),
  )

  const bucketItems = $derived(milestones.filter((m) => m.kind === "bucket"))

  const filteredBucketItems = $derived.by(() => {
    const filtered =
      bucketFilterCategory === "all"
        ? bucketItems
        : bucketItems.filter((item) => item.category === bucketFilterCategory)
    return [...filtered].sort((a, b) => Number(a.isDone) - Number(b.isDone))
  })

  const bucketDoneCount = $derived(bucketItems.filter((b) => b.isDone).length)

  const peopleEstimates = $derived.by(() => {
    const all = computePeopleTimeline(peopleList, todayDateStr, peopleAssumedLifespan)
    if (peopleCircleFilter === "all") return all
    return all.filter((e) => e.person.circle === peopleCircleFilter)
  })

  function monthLong(monthNum: number): string {
    return new Intl.DateTimeFormat(dateLocale, { month: "long", timeZone: "UTC" }).format(
      new Date(Date.UTC(2026, monthNum - 1, 1)),
    )
  }

  function monthShort(monthNum: number): string {
    return new Intl.DateTimeFormat(dateLocale, { month: "short", timeZone: "UTC" }).format(
      new Date(Date.UTC(2026, monthNum - 1, 1)),
    )
  }

  const weekdayHeaders = $derived.by(() => {
    const fmt = new Intl.DateTimeFormat(dateLocale, { weekday: "short", timeZone: "UTC" })
    // 2026-01-05 is a Monday
    return Array.from({ length: 7 }, (_, i) => fmt.format(new Date(Date.UTC(2026, 0, 5 + i))))
  })

  function categoryLabel(cat: LifeMilestoneCategory): string {
    switch (cat) {
      case "education":
        return t("life.catEducation")
      case "career":
        return t("life.catCareer")
      case "family":
        return t("life.catFamily")
      case "travel":
        return t("life.catTravel")
      case "health":
        return t("life.catHealth")
      case "creative":
        return t("life.catCreative")
      default:
        return t("life.catPersonal")
    }
  }

  function stateLabel(state: LifeBlockState): string {
    if (state === "past") return t("life.statePast")
    if (state === "current") return t("life.stateCurrent")
    return t("life.stateFuture")
  }

  function openSettingsPanel() {
    if (profile) {
      settingsBirthDate = profile.birthDateStr
      settingsLifespan = profile.expectedLifespanYears
      settingsDefaultZoom = profile.defaultZoom
      settingsMotto = profile.motto
    }
    showSettings = true
  }

  async function saveProfile(e?: SubmitEvent) {
    e?.preventDefault()
    if (!settingsBirthDate.trim()) {
      toast.error("Please enter your birth date.")
      return
    }
    isSavingProfile = true
    try {
      const res = await fetch("/api/notes/life/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          birthDateStr: settingsBirthDate.trim(),
          expectedLifespanYears: Number(settingsLifespan) || 80,
          defaultZoom: settingsDefaultZoom,
          motto: settingsMotto.trim(),
        }),
      })
      const data = (await res.json()) as { ok?: boolean; profile?: LifeProfileDto; error?: string }
      if (!res.ok || !data.profile) {
        throw new Error(data.error || "Failed to save profile.")
      }
      const base: LifeCalendarWorkspace = workspace ?? {
        profile: null,
        chapters: [],
        milestones: [],
        activity: {
          memoCountsByYear: {},
          memoCountsByMonth: {},
          memoCountsByDay: {},
          journalEntries: [],
          goals: [],
        },
        people: [],
      }
      onWorkspaceChange({ ...base, profile: data.profile })
      zoomLevel = data.profile.defaultZoom
      showSettings = false
      toast.success("Life Calendar profile saved.")
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to save profile.")
    } finally {
      isSavingProfile = false
    }
  }

  function selectYearBlock(block: LifeYearBlock) {
    selectedMatrixIndex = null
    selectedInspection = inspectPeriodRange({
      title: `${t("life.ageLabel", { age: block.age })} (${block.calendarYear})`,
      subtitle: `${block.startDateStr} → ${block.endDateStr}`,
      startDateStr: block.startDateStr,
      endDateStr: block.endDateStr,
      todayDateStr,
      chapters,
      milestones,
      activity,
      journalHorizon: "year",
      journalPeriodKey: String(block.calendarYear),
    })
  }

  function drillIntoYear(calendarYear: number) {
    focusedYear = calendarYear
    monthsDisplayMode = "year"
    zoomLevel = "months"
    selectedMatrixIndex = null
  }

  function selectMonthBlock(block: LifeMonthBlock, matrixIdx?: number) {
    selectedMatrixIndex = matrixIdx ?? null
    selectedInspection = inspectPeriodRange({
      title: `${monthLong(block.calendarMonth)} ${block.calendarYear}`,
      subtitle: t("life.monthOfLife", {
        age: block.yearIndex,
        month: block.index + 1,
      }),
      startDateStr: block.startDateStr,
      endDateStr: block.endDateStr,
      todayDateStr,
      chapters,
      milestones,
      activity,
      journalHorizon: "month",
      journalPeriodKey: block.monthKey,
    })
  }

  function drillIntoMonth(calendarYear: number, calendarMonth: number) {
    focusedYear = calendarYear
    focusedMonth = calendarMonth
    daysDisplayMode = "month"
    zoomLevel = "days"
    selectedMatrixIndex = null
  }

  function selectWeekCell(cell: LifeWeekCell) {
    selectedMatrixIndex = cell.index
    const weekPeriodKey = periodKeyForDate("week", cell.startDateStr)
    selectedInspection = inspectPeriodRange({
      title: `${t("life.ageLabel", { age: cell.yearIndex })} · W${cell.weekInYear + 1}`,
      subtitle: t("life.weekOfLife", {
        week: (cell.index + 1).toLocaleString(dateLocale),
        start: cell.startDateStr,
        end: cell.endDateStr,
      }),
      startDateStr: cell.startDateStr,
      endDateStr: cell.endDateStr,
      todayDateStr,
      chapters,
      milestones,
      activity,
      journalHorizon: "week",
      journalPeriodKey: weekPeriodKey,
    })
  }

  function drillDownWeekCell(cell: LifeWeekCell) {
    const y = Number(cell.startDateStr.slice(0, 4))
    const m = Number(cell.startDateStr.slice(5, 7))
    if (Number.isFinite(y) && Number.isFinite(m)) {
      drillIntoMonth(y, m)
    }
  }

  function selectAllDayCell(cell: LifeAllDayCell) {
    selectedMatrixIndex = cell.index
    selectedInspection = inspectPeriodRange({
      title: cell.dateStr,
      subtitle: t("life.dayOfLife", { day: cell.dayOfLife.toLocaleString(dateLocale) }),
      startDateStr: cell.dateStr,
      endDateStr: cell.dateStr,
      todayDateStr,
      chapters,
      milestones,
      activity,
      journalHorizon: "day",
      journalPeriodKey: cell.dateStr,
    })
  }

  function drillDownAllDayCell(cell: LifeAllDayCell) {
    const y = Number(cell.dateStr.slice(0, 4))
    const m = Number(cell.dateStr.slice(5, 7))
    if (Number.isFinite(y) && Number.isFinite(m)) {
      drillIntoMonth(y, m)
    }
  }

  function selectDayBlock(day: LifeDayBlock) {
    selectedMatrixIndex = null
    selectedInspection = inspectPeriodRange({
      title: day.dateStr,
      subtitle: day.isBeforeBirth
        ? t("life.beforeBirth")
        : t("life.dayOfLife", { day: day.dayOfLife.toLocaleString(dateLocale) }),
      startDateStr: day.dateStr,
      endDateStr: day.dateStr,
      todayDateStr,
      chapters,
      milestones,
      activity,
      journalHorizon: "day",
      journalPeriodKey: day.dateStr,
    })
  }

  function stepFocusedMonth(delta: number) {
    const next = focusedMonth + delta
    if (next < 1) {
      focusedYear -= 1
      focusedMonth = 12
    } else if (next > 12) {
      focusedYear += 1
      focusedMonth = 1
    } else {
      focusedMonth = next
    }
  }

  function resetChapterForm() {
    editingChapterId = null
    chapterTitle = ""
    chapterStart = ""
    chapterEnd = ""
    chapterColor = "indigo"
    chapterDescription = ""
  }

  function startEditChapter(ch: LifeChapterDto) {
    editingChapterId = ch.id
    chapterTitle = ch.title
    chapterStart = ch.startDateStr
    chapterEnd = ch.endDateStr ?? ""
    chapterColor = ch.color
    chapterDescription = ch.description
  }

  async function submitChapter(e: SubmitEvent) {
    e.preventDefault()
    if (!workspace) return
    if (!chapterTitle.trim() || !chapterStart.trim()) {
      toast.error("Chapter title and start date are required.")
      return
    }
    isSavingChapter = true
    try {
      const payload = {
        title: chapterTitle.trim(),
        startDateStr: chapterStart.trim(),
        endDateStr: chapterEnd.trim() || null,
        color: chapterColor,
        description: chapterDescription.trim(),
      }
      const url = editingChapterId
        ? `/api/notes/life/chapters/${editingChapterId}`
        : "/api/notes/life/chapters"
      const method = editingChapterId ? "PATCH" : "POST"
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      })
      const data = (await res.json()) as { ok?: boolean; chapter?: LifeChapterDto; error?: string }
      if (!res.ok || !data.chapter) throw new Error(data.error || "Failed to save chapter.")

      const nextChapters = editingChapterId
        ? workspace.chapters.map((c) => (c.id === data.chapter?.id ? data.chapter : c))
        : [...workspace.chapters, data.chapter]
      nextChapters.sort((a, b) => a.startDateStr.localeCompare(b.startDateStr))
      onWorkspaceChange({ ...workspace, chapters: nextChapters })
      toast.success(editingChapterId ? "Chapter updated." : "Chapter added.")
      resetChapterForm()
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to save chapter.")
    } finally {
      isSavingChapter = false
    }
  }

  async function removeChapter(ch: LifeChapterDto) {
    if (!workspace) return
    try {
      const res = await fetch(`/api/notes/life/chapters/${ch.id}`, { method: "DELETE" })
      if (!res.ok) throw new Error("Failed to delete chapter.")
      onWorkspaceChange({
        ...workspace,
        chapters: workspace.chapters.filter((c) => c.id !== ch.id),
      })
      if (editingChapterId === ch.id) resetChapterForm()
      toast.success("Chapter removed.")
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to delete chapter.")
    }
  }

  function resetMilestoneForm() {
    editingMilestoneId = null
    milestoneTitle = ""
    milestoneDate = todayDateStr
    milestoneCategory = "personal"
    milestoneIcon = "★"
    milestoneNote = ""
    showQuickMilestoneForm = false
  }

  function openQuickMilestoneForDate(dateStr: string) {
    editingMilestoneId = null
    milestoneTitle = ""
    milestoneDate = dateStr
    milestoneCategory = "personal"
    milestoneIcon = "★"
    milestoneNote = ""
    showQuickMilestoneForm = true
  }

  function startEditMilestone(m: LifeMilestoneDto) {
    editingMilestoneId = m.id
    milestoneTitle = m.title
    milestoneDate = m.dateStr ?? todayDateStr
    milestoneCategory = m.category
    milestoneIcon = m.icon || "★"
    milestoneNote = m.note
    activeSection = "story"
  }

  async function submitMilestone(e: SubmitEvent) {
    e.preventDefault()
    if (!workspace) return
    if (!milestoneTitle.trim() || !milestoneDate.trim()) {
      toast.error("Milestone title and date are required.")
      return
    }
    isSavingMilestone = true
    try {
      const payload = {
        title: milestoneTitle.trim(),
        kind: "milestone" as const,
        dateStr: milestoneDate.trim(),
        category: milestoneCategory,
        icon: milestoneIcon.trim() || LIFE_MILESTONE_CATEGORY_META[milestoneCategory].defaultIcon,
        note: milestoneNote.trim(),
      }
      const url = editingMilestoneId
        ? `/api/notes/life/milestones/${editingMilestoneId}`
        : "/api/notes/life/milestones"
      const method = editingMilestoneId ? "PATCH" : "POST"
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      })
      const data = (await res.json()) as {
        ok?: boolean
        milestone?: LifeMilestoneDto
        error?: string
      }
      if (!res.ok || !data.milestone) throw new Error(data.error || "Failed to save milestone.")

      const nextMilestones = editingMilestoneId
        ? workspace.milestones.map((m) => (m.id === data.milestone?.id ? data.milestone : m))
        : [...workspace.milestones, data.milestone]
      onWorkspaceChange({ ...workspace, milestones: nextMilestones })
      toast.success(editingMilestoneId ? "Milestone updated." : "Milestone pinned.")
      resetMilestoneForm()
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to save milestone.")
    } finally {
      isSavingMilestone = false
    }
  }

  async function submitBucketItem(e: SubmitEvent) {
    e.preventDefault()
    if (!workspace) return
    if (!bucketTitle.trim()) {
      toast.error("Enter something for your bucket list.")
      return
    }
    isSavingBucket = true
    try {
      const res = await fetch("/api/notes/life/milestones", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: bucketTitle.trim(),
          kind: "bucket",
          category: bucketCategory,
          icon: LIFE_MILESTONE_CATEGORY_META[bucketCategory].defaultIcon,
          note: bucketNote.trim(),
          isDone: false,
        }),
      })
      const data = (await res.json()) as {
        ok?: boolean
        milestone?: LifeMilestoneDto
        error?: string
      }
      if (!res.ok || !data.milestone) throw new Error(data.error || "Failed to add item.")
      onWorkspaceChange({
        ...workspace,
        milestones: [...workspace.milestones, data.milestone],
      })
      bucketTitle = ""
      bucketNote = ""
      toast.success("Added to bucket list.")
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to add bucket list item.")
    } finally {
      isSavingBucket = false
    }
  }

  async function toggleBucketDone(item: LifeMilestoneDto) {
    if (!workspace) return
    const nextDone = !item.isDone
    try {
      const res = await fetch(`/api/notes/life/milestones/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          isDone: nextDone,
          completedDateStr: nextDone ? todayDateStr : null,
        }),
      })
      const data = (await res.json()) as {
        ok?: boolean
        milestone?: LifeMilestoneDto
        error?: string
      }
      if (!res.ok || !data.milestone) throw new Error(data.error || "Failed to update item.")
      onWorkspaceChange({
        ...workspace,
        milestones: workspace.milestones.map((m) => (m.id === data.milestone?.id ? data.milestone : m)),
      })
      if (nextDone) toast.success("Completed & pinned to your Life Grid!")
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to update item.")
    }
  }

  async function removeMilestone(item: LifeMilestoneDto) {
    if (!workspace) return
    try {
      const res = await fetch(`/api/notes/life/milestones/${item.id}`, { method: "DELETE" })
      if (!res.ok) throw new Error("Failed to delete item.")
      onWorkspaceChange({
        ...workspace,
        milestones: workspace.milestones.filter((m) => m.id !== item.id),
      })
      toast.success("Deleted.")
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to delete item.")
    }
  }

  async function handleExport(format: "svg" | "png") {
    if (!stats || !profile) return
    isExporting = true
    try {
      const dark =
        typeof document !== "undefined" &&
        (document.documentElement.classList.contains("dark") ||
          document.documentElement.dataset.theme === "dark")
      const exportMode = zoomLevel === "years" ? "years" : "weeks"
      const svg = buildLifeCalendarSvg({
        stats,
        mode: exportMode,
        yearBlocks,
        weekCells,
        chapters,
        motto: profile.motto,
        dark,
      })
      const baseName = `life-calendar-${exportMode}-${todayDateStr}`
      if (format === "svg") {
        downloadSvgString(svg, `${baseName}.svg`)
        toast.success("Exported SVG poster.")
      } else {
        await downloadSvgAsPng(svg, `${baseName}.png`, 2)
        toast.success("Exported 2× PNG poster.")
      }
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Export failed.")
    } finally {
      isExporting = false
    }
  }
</script>

<svelte:window bind:innerWidth={viewportWidth} />

<div class="life-view" data-fit-viewport={fitGridViewport}>
  {#if isLoading && !workspace}
    <div class="life-loading">{t("life.loading")}</div>
  {:else if !profile || showSettings}
    <section class="life-setup-card" aria-label={t("life.settingsTitle")}>
      <div class="life-setup-head">
        <div>
          <p class="life-eyebrow">{t("life.eyebrow")}</p>
          <h2 class="life-setup-title">
            {profile ? t("life.settingsTitle") : t("life.setupTitle")}
          </h2>
          <p class="life-setup-sub">{t("life.setupSub")}</p>
        </div>
        {#if profile}
          <button type="button" class="life-btn-ghost" onclick={() => (showSettings = false)}>
            {t("life.close")}
          </button>
        {/if}
      </div>

      <form class="life-form-grid" onsubmit={saveProfile}>
        <label class="life-field">
          <span>{t("life.birthDate")}</span>
          <input type="date" bind:value={settingsBirthDate} required max={todayDateStr} />
        </label>

        <label class="life-field">
          <span>{t("life.expectedLifespan")}</span>
          <input type="number" min="40" max="120" bind:value={settingsLifespan} required />
        </label>

        <label class="life-field">
          <span>{t("life.defaultZoom")}</span>
          <select bind:value={settingsDefaultZoom}>
            <option value="weeks">{t("life.zoomWeeksOption", { count: settingsLifespan * 52 })}</option>
            <option value="years">{t("life.zoomYearsOption", { count: settingsLifespan })}</option>
            <option value="months">{t("life.zoomMonthsOption", { count: settingsLifespan * 12 })}</option>
          </select>
        </label>

        <label class="life-field life-field-wide">
          <span>{t("life.mottoLabel")}</span>
          <input
            type="text"
            placeholder={t("life.mottoPlaceholder")}
            maxlength="280"
            bind:value={settingsMotto}
          />
        </label>

        <div class="life-form-actions life-field-wide">
          <button type="submit" class="life-btn-primary" disabled={isSavingProfile}>
            {isSavingProfile
              ? t("life.saving")
              : profile
                ? t("life.saveChanges")
                : t("life.createCalendar")}
          </button>
        </div>
      </form>
    </section>
  {:else if stats}
    <!-- Top Header + Stats Strip -->
    <header class="life-header">
      <div class="life-header-top">
        <div>
          <div class="life-title-row">
            <h1 class="life-title">{t("life.title")}</h1>
            <span class="life-span-pill">
              {stats.birthDateStr} → {stats.estimatedEndDateStr}
            </span>
          </div>
          {#if profile.motto}
            <p class="life-motto">“{profile.motto}”</p>
          {/if}
        </div>

        <div class="life-header-actions">
          {#if activeSection === "grid"}
            <label class="life-toggle-chip">
              <input type="checkbox" bind:checked={showActivityOverlay} />
              <span>{t("life.heatToggle")}</span>
            </label>
            <button
              type="button"
              class="life-btn-primary life-btn-sm"
              onclick={() => openQuickMilestoneForDate(selectedInspection?.jumpDateStr ?? todayDateStr)}
            >
              {t("life.addMilestoneBtn")}
            </button>
          {/if}
          <button
            type="button"
            class="life-btn-ghost"
            disabled={isExporting}
            onclick={() => void handleExport("svg")}
          >
            {t("life.exportSvg")}
          </button>
          <button
            type="button"
            class="life-btn-ghost"
            disabled={isExporting}
            onclick={() => void handleExport("png")}
          >
            {t("life.exportPng")}
          </button>
          <button type="button" class="life-btn-ghost" onclick={openSettingsPanel}>
            {t("life.settings")}
          </button>
        </div>
      </div>

      <!-- Progress Bar -->
      <div class="life-progress-wrap">
        <div class="life-progress-labels">
          <span>
            <strong>{stats.percentLived.toFixed(1)}%</strong> {t("life.lived")}
          </span>
          <span>
            <strong>{(100 - stats.percentLived).toFixed(1)}%</strong> {t("life.ahead")} ({t("life.yearsLeft", { count: stats.yearsRemaining })})
          </span>
        </div>
        <div
          class="life-progress-track"
          role="progressbar"
          aria-valuenow={Math.round(stats.percentLived)}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div class="life-progress-fill" style:width="{stats.percentLived.toFixed(2)}%"></div>
        </div>
      </div>

      <!-- 4 Stat Cards -->
      <div class="life-stats-grid">
        <div class="life-stat-card">
          <span class="life-stat-label">{t("life.currentAge")}</span>
          <strong class="life-stat-value life-stat-clock">
            <span>{stats.ageYears}y {stats.ageMonths}m {stats.ageDays}d</span>
            <span class="life-stat-hms">{ageHours}h {ageMinutes}m {ageSeconds}s</span>
          </strong>
          <span class="life-stat-sub">{t("life.ofYears", { count: stats.totalYears })}</span>
        </div>
        <div class="life-stat-card">
          <span class="life-stat-label">{t("life.weeks")}</span>
          <strong class="life-stat-value">{stats.weeksLived.toLocaleString(dateLocale)}</strong>
          <span class="life-stat-sub">{t("life.remaining", { count: stats.weeksRemaining.toLocaleString(dateLocale) })}</span>
        </div>
        <div class="life-stat-card">
          <span class="life-stat-label">{t("life.days")}</span>
          <strong class="life-stat-value">{stats.daysLived.toLocaleString(dateLocale)}</strong>
          <span class="life-stat-sub">{t("life.remaining", { count: stats.daysRemaining.toLocaleString(dateLocale) })}</span>
        </div>
        <div class="life-stat-card">
          <span class="life-stat-label">{t("life.storyAndBucket")}</span>
          <strong class="life-stat-value">
            {pinnedMilestones.length} ★ · {bucketDoneCount}/{bucketItems.length}
          </strong>
          <span class="life-stat-sub">
            {t("life.chaptersCount", { count: chapters.length })} · {t("life.peopleCount", { count: peopleList.length })}
          </span>
        </div>
      </div>
    </header>

    <!-- Primary Section Switcher -->
    <div class="life-section-bar">
      <SegmentedControl
        aria-label={t("life.title")}
        value={activeSection}
        onValueChange={(v) => {
          if (v === "grid" || v === "story" || v === "bucket" || v === "people") {
            activeSection = v
          }
        }}
        class="life-segmented"
      >
        <SegmentedControlIndicator />
        <SegmentedControlItem value="grid">{t("life.tabGrid")}</SegmentedControlItem>
        <SegmentedControlItem value="story">{t("life.tabStory")}</SegmentedControlItem>
        <SegmentedControlItem value="bucket">{t("life.tabBucket")}</SegmentedControlItem>
        <SegmentedControlItem value="people">{t("life.tabPeople")}</SegmentedControlItem>
      </SegmentedControl>
    </div>

    <!-- SECTION 1: LIFE TIMELINE EXPLORER GRID -->
    {#if activeSection === "grid"}
      <div class="life-grid-toolbar">
        <div class="life-zoom-controls">
          <SegmentedControl
            aria-label="Zoom level"
            value={zoomLevel}
            onValueChange={(v) => {
              if (v === "years" || v === "months" || v === "weeks" || v === "days") {
                zoomLevel = v
                selectedMatrixIndex = null
              }
            }}
            class="life-segmented life-segmented-sm"
          >
            <SegmentedControlIndicator />
            <SegmentedControlItem value="years">
              {t("life.zoomYears", { count: stats.totalYears })}
            </SegmentedControlItem>
            <SegmentedControlItem value="months">
              {t("life.zoomMonths", { count: stats.totalMonths.toLocaleString(dateLocale) })}
            </SegmentedControlItem>
            <SegmentedControlItem value="weeks">
              {t("life.zoomWeeks", { count: stats.totalWeeks.toLocaleString(dateLocale) })}
            </SegmentedControlItem>
            <SegmentedControlItem value="days">
              {t("life.zoomDays", { count: stats.totalDays.toLocaleString(dateLocale) })}
            </SegmentedControlItem>
          </SegmentedControl>

          <!-- Drill-down Breadcrumb -->
          <nav class="life-breadcrumb" aria-label="Zoom breadcrumb">
            <button
              type="button"
              class="life-crumb"
              data-active={
                zoomLevel === "years" ||
                zoomLevel === "weeks" ||
                (zoomLevel === "months" && monthsDisplayMode === "all") ||
                (zoomLevel === "days" && daysDisplayMode === "all")
              }
              onclick={() => {
                monthsDisplayMode = "all"
                daysDisplayMode = "all"
                zoomLevel = "years"
              }}
            >
              {t("life.crumbLife", { count: stats.totalYears })}
            </button>
            {#if (zoomLevel === "months" && monthsDisplayMode === "year") || (zoomLevel === "days" && daysDisplayMode === "month")}
              <span class="life-crumb-sep">/</span>
              <button
                type="button"
                class="life-crumb"
                data-active={zoomLevel === "months"}
                onclick={() => {
                  monthsDisplayMode = "year"
                  zoomLevel = "months"
                }}
              >
                {focusedYear} ({t("life.ageLabel", { age: Math.max(0, focusedYear - birthYear) })})
              </button>
            {/if}
            {#if zoomLevel === "days" && daysDisplayMode === "month"}
              <span class="life-crumb-sep">/</span>
              <span class="life-crumb" data-active="true">
                {monthLong(focusedMonth)}
              </span>
            {/if}
          </nav>
        </div>
      </div>

      {#if showQuickMilestoneForm}
        <form class="life-inline-card" onsubmit={submitMilestone}>
          <div class="life-inline-card-head">
            <strong>{t("life.pinMilestoneTitle")}</strong>
            <button type="button" class="life-btn-ghost life-btn-sm" onclick={resetMilestoneForm}>
              {t("life.cancel")}
            </button>
          </div>
          <div class="life-form-row">
            <input
              type="text"
              placeholder={t("life.milestonePlaceholder")}
              bind:value={milestoneTitle}
              required
              class="life-input-grow"
            />
            <input type="date" bind:value={milestoneDate} required />
            <select bind:value={milestoneCategory}>
              {#each LIFE_MILESTONE_CATEGORIES as cat (cat)}
                <option value={cat}>{categoryLabel(cat)}</option>
              {/each}
            </select>
            <input
              type="text"
              bind:value={milestoneIcon}
              maxlength="4"
              class="life-input-icon"
              aria-label="Icon"
            />
            <button type="submit" class="life-btn-primary life-btn-sm" disabled={isSavingMilestone}>
              {isSavingMilestone ? t("life.saving") : t("life.pin")}
            </button>
          </div>
        </form>
      {/if}

      <div class="life-workspace-split" data-has-inspector={Boolean(selectedInspection)}>
        <div class="life-grid-surface">
          <!-- Legend -->
          <div class="life-legend-row">
            <span class="life-legend-item"><i class="dot dot-past"></i> {t("life.legendPast")}</span>
            <span class="life-legend-item"><i class="dot dot-current"></i> {t("life.legendPresent")}</span>
            <span class="life-legend-item"><i class="dot dot-future"></i> {t("life.legendFuture")}</span>
            <span class="life-legend-item"><i class="dot dot-milestone"></i> {t("life.legendMilestone")}</span>
            {#if showActivityOverlay}
              <span class="life-legend-item"><i class="dot dot-activity"></i> {t("life.legendActivity")}</span>
            {/if}
            {#each chapters.slice(0, 6) as ch (ch.id)}
              <span class="life-legend-item">
                <i class="dot" style:background={LIFE_CHAPTER_PALETTE[ch.color].fill}></i>
                {ch.title}
              </span>
            {/each}
          </div>

          <!-- LEVEL 1: YEARS (All N years, 100% width) -->
          {#if zoomLevel === "years"}
            <div class="years-grid" role="grid" aria-label={t("life.zoomYears", { count: stats.totalYears })}>
              {#each yearBlocks as block (block.index)}
                {@const palette = block.chapterColor ? LIFE_CHAPTER_PALETTE[block.chapterColor] : null}
                <button
                  type="button"
                  class="year-cell"
                  data-state={block.state}
                  data-has-activity={showActivityOverlay && (block.memoCount > 0 || block.journalCount > 0)}
                  style:--ch-fill={palette?.fill ?? ""}
                  onclick={() => selectYearBlock(block)}
                  ondblclick={() => drillIntoYear(block.calendarYear)}
                  title="{t('life.ageLabel', { age: block.age })} ({block.calendarYear}){block.chapterTitle ? ` · ${block.chapterTitle}` : ''}"
                >
                  <span class="year-cell-age">{block.age}</span>
                  <strong class="year-cell-cal">{block.calendarYear}</strong>
                  <div class="year-cell-badges">
                    {#if block.topMilestoneIcon}
                      <span class="cell-star">{block.topMilestoneIcon}</span>
                    {/if}
                    {#if block.memoCount > 0}
                      <span class="cell-count">{block.memoCount}</span>
                    {/if}
                  </div>
                </button>
              {/each}
            </div>
            <p class="life-grid-hint">{t("life.hintYears")}</p>

          <!-- LEVEL 2: MONTHS (Full Life 960 blocks by default, 100% width) -->
          {:else if zoomLevel === "months"}
            <div class="months-subbar">
              <div class="months-nav">
                {#if monthsDisplayMode === "year"}
                  <button
                    type="button"
                    class="life-btn-ghost life-btn-sm"
                    onclick={() => (focusedYear -= 1)}
                  >
                    ← {focusedYear - 1}
                  </button>
                  <strong class="months-focus-title">
                    {focusedYear} · {t("life.ageLabel", { age: Math.max(0, focusedYear - birthYear) })}
                  </strong>
                  <button
                    type="button"
                    class="life-btn-ghost life-btn-sm"
                    onclick={() => (focusedYear += 1)}
                  >
                    {focusedYear + 1} →
                  </button>
                {:else}
                  <strong class="months-focus-title">
                    {t("life.modeAll", { count: stats.totalMonths.toLocaleString(dateLocale) })}
                  </strong>
                {/if}
              </div>

              <div class="months-mode-toggle">
                <button
                  type="button"
                  class="life-pill-btn"
                  data-active={monthsDisplayMode === "all"}
                  onclick={() => (monthsDisplayMode = "all")}
                >
                  {t("life.modeAll", { count: stats.totalMonths.toLocaleString(dateLocale) })}
                </button>
                <button
                  type="button"
                  class="life-pill-btn"
                  data-active={monthsDisplayMode === "year"}
                  onclick={() => (monthsDisplayMode = "year")}
                >
                  {t("life.modeFocusedYear")}
                </button>
              </div>
            </div>

            {#if monthsDisplayMode === "all"}
              <LifeMatrixCanvas
                cells={allMonthMatrixCells}
                cols={24}
                rowAxisStep={5}
                rowAxisMultiplier={2}
                colRulerMarks={[1, 6, 12, 18, 24]}
                selectedIndex={selectedMatrixIndex}
                {showActivityOverlay}
                fitHeight={fitGridViewport}
                notesLabel={t("life.notesCount", { count: "" }).replace("()", "").trim()}
                journalLabel={t("life.journalHeading")}
                ariaLabel={t("life.zoomMonths", { count: stats.totalMonths })}
                onSelectCell={(idx) => {
                  const block = allLifeMonths[idx]
                  if (block) selectMonthBlock(block, idx)
                }}
                onDrillDownCell={(idx) => {
                  const block = allLifeMonths[idx]
                  if (block) drillIntoMonth(block.calendarYear, block.calendarMonth)
                }}
              />
              <p class="life-grid-hint">{t("life.hintMonths")}</p>
            {:else}
              <div class="months-year-grid">
                {#each focusedYearMonths as block (block.monthKey)}
                  {@const palette = block.chapterColor ? LIFE_CHAPTER_PALETTE[block.chapterColor] : null}
                  <button
                    type="button"
                    class="month-card"
                    data-state={block.state}
                    data-has-activity={showActivityOverlay && (block.memoCount > 0 || block.journalCount > 0)}
                    style:--ch-fill={palette?.fill ?? ""}
                    onclick={() => selectMonthBlock(block)}
                    ondblclick={() => drillIntoMonth(block.calendarYear, block.calendarMonth)}
                  >
                    <div class="month-card-head">
                      <strong>{monthShort(block.calendarMonth)}</strong>
                      <span class="month-card-num">{String(block.calendarMonth).padStart(2, "0")}</span>
                    </div>
                    {#if block.chapterTitle}
                      <span class="month-card-chapter">{block.chapterTitle}</span>
                    {/if}
                    <div class="month-card-meta">
                      {#if block.topMilestoneIcon}
                        <span>{block.topMilestoneIcon} {block.milestoneCount}</span>
                      {/if}
                      {#if block.memoCount > 0}
                        <span>{t("life.notesCount", { count: block.memoCount })}</span>
                      {/if}
                      {#if block.avgMood !== null}
                        <span>Mood {block.avgMood}/5</span>
                      {/if}
                    </div>
                  </button>
                {/each}
              </div>
              <p class="life-grid-hint">{t("life.hintMonths")}</p>
            {/if}

          <!-- LEVEL 3: WEEKS (All ~4,160 blocks, 100% width) -->
          {:else if zoomLevel === "weeks"}
            <LifeMatrixCanvas
              cells={weekMatrixCells}
              cols={52}
              rowAxisStep={5}
              rowAxisMultiplier={1}
              colRulerMarks={[1, 10, 20, 30, 40, 52]}
              selectedIndex={selectedMatrixIndex}
              {showActivityOverlay}
              fitHeight={fitGridViewport}
              notesLabel={t("life.notesCount", { count: "" }).replace("()", "").trim()}
              journalLabel={t("life.journalHeading")}
              ariaLabel={t("life.zoomWeeks", { count: stats.totalWeeks })}
              onSelectCell={(idx) => {
                const cell = weekCells[idx]
                if (cell) selectWeekCell(cell)
              }}
              onDrillDownCell={(idx) => {
                const cell = weekCells[idx]
                if (cell) drillDownWeekCell(cell)
              }}
            />
            <p class="life-grid-hint">{t("life.hintWeeks")}</p>

          <!-- LEVEL 4: DAYS (Full Life ~29,220 blocks by default, 100% width) -->
          {:else}
            <div class="months-subbar">
              <div class="months-nav">
                {#if daysDisplayMode === "month"}
                  <button
                    type="button"
                    class="life-btn-ghost life-btn-sm"
                    onclick={() => stepFocusedMonth(-1)}
                  >
                    {t("life.prev")}
                  </button>
                  <strong class="months-focus-title">
                    {monthLong(focusedMonth)} {focusedYear}
                  </strong>
                  <button
                    type="button"
                    class="life-btn-ghost life-btn-sm"
                    onclick={() => stepFocusedMonth(1)}
                  >
                    {t("life.next")}
                  </button>
                  <button
                    type="button"
                    class="life-pill-btn"
                    onclick={() => {
                      focusedYear = Number(todayDateStr.slice(0, 4))
                      focusedMonth = Number(todayDateStr.slice(5, 7))
                    }}
                  >
                    {t("life.jumpToday")}
                  </button>
                {:else}
                  <strong class="months-focus-title">
                    {t("life.modeAll", { count: stats.totalDays.toLocaleString(dateLocale) })}
                  </strong>
                {/if}
              </div>

              <div class="months-mode-toggle">
                <button
                  type="button"
                  class="life-pill-btn"
                  data-active={daysDisplayMode === "all"}
                  onclick={() => (daysDisplayMode = "all")}
                >
                  {t("life.modeAll", { count: stats.totalDays.toLocaleString(dateLocale) })}
                </button>
                <button
                  type="button"
                  class="life-pill-btn"
                  data-active={daysDisplayMode === "month"}
                  onclick={() => (daysDisplayMode = "month")}
                >
                  {t("life.modeFocusedMonth")}
                </button>
              </div>
            </div>

            {#if daysDisplayMode === "all"}
              <LifeMatrixCanvas
                cells={allDayMatrixCells}
                cols={180}
                rowAxisStep={10}
                rowAxisMultiplier={1}
                colRulerMarks={[]}
                selectedIndex={selectedMatrixIndex}
                {showActivityOverlay}
                fitHeight={fitGridViewport}
                notesLabel={t("life.notesCount", { count: "" }).replace("()", "").trim()}
                journalLabel={t("life.journalHeading")}
                ariaLabel={t("life.zoomDays", { count: stats.totalDays })}
                onSelectCell={(idx) => {
                  const cell = allLifeDays[idx]
                  if (cell) selectAllDayCell(cell)
                }}
                onDrillDownCell={(idx) => {
                  const cell = allLifeDays[idx]
                  if (cell) drillDownAllDayCell(cell)
                }}
              />
              <p class="life-grid-hint">{t("life.hintDays")}</p>
            {:else}
              <div class="days-weekdays">
                {#each weekdayHeaders as wd (wd)}
                  <span>{wd}</span>
                {/each}
              </div>

              <div class="days-grid">
                {#if focusedMonthDays.length > 0}
                  {#each Array(focusedMonthDays[0].weekdayIndex) as _, idx (idx)}
                    <div class="day-spacer"></div>
                  {/each}
                {/if}
                {#each focusedMonthDays as day (day.dateStr)}
                  {@const palette = day.chapterColor ? LIFE_CHAPTER_PALETTE[day.chapterColor] : null}
                  <button
                    type="button"
                    class="day-cell"
                    data-state={day.state}
                    data-before={day.isBeforeBirth}
                    data-has-activity={showActivityOverlay && (day.memoCount > 0 || Boolean(day.journalEntry))}
                    style:--ch-fill={palette?.fill ?? ""}
                    onclick={() => selectDayBlock(day)}
                  >
                    <div class="day-cell-top">
                      <strong>{day.dayOfMonth}</strong>
                      {#if !day.isBeforeBirth}
                        <span class="day-life-num">#{day.dayOfLife.toLocaleString(dateLocale)}</span>
                      {/if}
                    </div>
                    <div class="day-cell-bottom">
                      {#if day.milestones.length > 0}
                        <span class="cell-star">{day.milestones[0].icon}</span>
                      {/if}
                      {#if day.memoCount > 0}
                        <span class="cell-count">{day.memoCount}</span>
                      {/if}
                      {#if day.journalEntry}
                        <span class="day-journal-dot" title={day.journalEntry.headline || t("life.journalHeading")}>●</span>
                      {/if}
                    </div>
                  </button>
                {/each}
              </div>
            {/if}
          {/if}
        </div>

        <!-- Period Inspector Panel -->
        {#if selectedInspection}
          <aside class="life-inspector" aria-label="Selected period details">
            <div class="inspector-head">
              <div>
                <span class="inspector-state" data-state={selectedInspection.state}>
                  {stateLabel(selectedInspection.state)}
                </span>
                <h3>{selectedInspection.title}</h3>
                <p class="inspector-sub">{selectedInspection.subtitle}</p>
              </div>
              <button
                type="button"
                class="life-btn-ghost life-btn-sm"
                onclick={() => {
                  selectedInspection = null
                  selectedMatrixIndex = null
                }}
              >
                ✕
              </button>
            </div>

            <div class="inspector-actions">
              {#if zoomLevel === "years"}
                <button
                  type="button"
                  class="life-btn-primary life-btn-sm"
                  onclick={() => drillIntoYear(Number(selectedInspection?.startDateStr.slice(0, 4)) || focusedYear)}
                >
                  {t("life.zoomIntoMonths")}
                </button>
              {:else if zoomLevel === "months" || zoomLevel === "weeks"}
                <button
                  type="button"
                  class="life-btn-primary life-btn-sm"
                  onclick={() =>
                    drillIntoMonth(
                      Number(selectedInspection?.startDateStr.slice(0, 4)) || focusedYear,
                      Number(selectedInspection?.startDateStr.slice(5, 7)) || focusedMonth,
                    )}
                >
                  {t("life.zoomIntoDays")}
                </button>
              {/if}

              <button
                type="button"
                class="life-btn-ghost life-btn-sm"
                onclick={() => onOpenTimelineDate(selectedInspection!.jumpDateStr)}
              >
                {t("life.notesCount", { count: selectedInspection.memoCount })}
              </button>

              {#if selectedInspection.journalPeriodKey}
                <button
                  type="button"
                  class="life-btn-ghost life-btn-sm"
                  onclick={() =>
                    onOpenReflection(
                      selectedInspection!.journalHorizon,
                      selectedInspection!.journalPeriodKey!,
                    )}
                >
                  {t("life.openJournal")}
                </button>
              {/if}
            </div>

            {#if selectedInspection.chapters.length > 0}
              <div class="inspector-block">
                <h4>{t("life.chaptersHeading")}</h4>
                <div class="inspector-chips">
                  {#each selectedInspection.chapters as ch (ch.id)}
                    <span
                      class="chapter-pill"
                      style:--pill-color={LIFE_CHAPTER_PALETTE[ch.color].fill}
                    >
                      {ch.title}
                    </span>
                  {/each}
                </div>
              </div>
            {/if}

            <div class="inspector-block">
              <div class="inspector-block-head">
                <h4>{t("life.milestonesHeading", { count: selectedInspection.milestones.length })}</h4>
                <button
                  type="button"
                  class="life-link-btn"
                  onclick={() => openQuickMilestoneForDate(selectedInspection!.jumpDateStr)}
                >
                  {t("life.pinHere")}
                </button>
              </div>
              {#if selectedInspection.milestones.length === 0}
                <p class="inspector-empty">{t("life.noMilestonesPeriod")}</p>
              {:else}
                <ul class="inspector-list">
                  {#each selectedInspection.milestones as m (m.id)}
                    <li>
                      <span class="m-icon">{m.icon}</span>
                      <div>
                        <strong>{m.title}</strong>
                        <span class="m-date">{m.completedDateStr ?? m.dateStr}</span>
                      </div>
                    </li>
                  {/each}
                </ul>
              {/if}
            </div>

            {#if selectedInspection.journalEntries.length > 0}
              <div class="inspector-block">
                <h4>{t("life.journalHeading")}</h4>
                <ul class="inspector-list">
                  {#each selectedInspection.journalEntries as j (j.id)}
                    <li>
                      <button
                        type="button"
                        class="inspector-nav-item"
                        onclick={() => onOpenReflection(j.horizon, j.periodKey)}
                      >
                        <span class="j-badge">{j.horizon}</span>
                        <span>{j.headline || j.periodKey}</span>
                      </button>
                    </li>
                  {/each}
                </ul>
              </div>
            {/if}

            {#if selectedInspection.goals.length > 0}
              <div class="inspector-block">
                <h4>{t("life.goalsHeading")}</h4>
                <ul class="inspector-list">
                  {#each selectedInspection.goals as g (g.id)}
                    <li>
                      <button
                        type="button"
                        class="inspector-nav-item"
                        onclick={() => onOpenGoal(g.id)}
                      >
                        <span class="j-badge">{g.pillar}</span>
                        <span>{g.title}</span>
                      </button>
                    </li>
                  {/each}
                </ul>
              </div>
            {/if}
          </aside>
        {/if}
      </div>

    <!-- SECTION 2: CHAPTERS & MILESTONES -->
    {:else if activeSection === "story"}
      <div class="life-story-grid">
        <section class="life-panel">
          <div class="life-panel-head">
            <div>
              <h2>{t("life.chaptersHeading")}</h2>
              <p>{t("life.chaptersDesc")}</p>
            </div>
          </div>

          <form class="life-stack-form" onsubmit={submitChapter}>
            <input
              type="text"
              placeholder={t("life.chapterTitlePlaceholder")}
              bind:value={chapterTitle}
              required
            />
            <div class="life-form-two">
              <label class="life-field-mini">
                <span>{t("life.start")}</span>
                <input type="date" bind:value={chapterStart} required />
              </label>
              <label class="life-field-mini">
                <span>{t("life.endBlankOngoing")}</span>
                <input type="date" bind:value={chapterEnd} />
              </label>
            </div>
            <div class="color-swatches" role="radiogroup" aria-label="Chapter color">
              {#each LIFE_CHAPTER_COLORS as c (c)}
                <button
                  type="button"
                  class="color-swatch"
                  data-selected={chapterColor === c}
                  style:background={LIFE_CHAPTER_PALETTE[c].fill}
                  title={LIFE_CHAPTER_PALETTE[c].label}
                  aria-label={LIFE_CHAPTER_PALETTE[c].label}
                  onclick={() => (chapterColor = c)}
                ></button>
              {/each}
            </div>
            <input
              type="text"
              placeholder={t("life.chapterDescPlaceholder")}
              bind:value={chapterDescription}
            />
            <div class="life-form-actions">
              <button type="submit" class="life-btn-primary life-btn-sm" disabled={isSavingChapter}>
                {isSavingChapter
                  ? t("life.saving")
                  : editingChapterId
                    ? t("life.updateChapter")
                    : t("life.addChapter")}
              </button>
              {#if editingChapterId}
                <button type="button" class="life-btn-ghost life-btn-sm" onclick={resetChapterForm}>
                  {t("life.cancel")}
                </button>
              {/if}
            </div>
          </form>

          <div class="life-item-list">
            {#if chapters.length === 0}
              <p class="life-empty-copy">{t("life.noChapters")}</p>
            {:else}
              <VirtualWindow
                items={chapters}
                getKey={(ch) => ch.id}
                layout="list"
                estimateSize={88}
                gap={8}
              >
                {#snippet item(ch)}
                <article class="life-list-card">
                  <span
                    class="chapter-stripe"
                    style:background={LIFE_CHAPTER_PALETTE[ch.color].fill}
                  ></span>
                  <div class="life-list-body">
                    <strong>{ch.title}</strong>
                    <span class="life-list-dates">
                      {ch.startDateStr} → {ch.endDateStr ?? t("life.present")}
                    </span>
                    {#if ch.description}
                      <p class="life-list-note">{ch.description}</p>
                    {/if}
                  </div>
                  <div class="life-list-actions">
                    <button type="button" class="life-link-btn" onclick={() => startEditChapter(ch)}>
                      {t("life.edit")}
                    </button>
                    <button
                      type="button"
                      class="life-link-btn life-link-danger"
                      onclick={() => void removeChapter(ch)}
                    >
                      {t("life.delete")}
                    </button>
                  </div>
                </article>
                {/snippet}
              </VirtualWindow>
            {/if}
          </div>
        </section>

        <section class="life-panel">
          <div class="life-panel-head">
            <div>
              <h2>{t("life.milestonesHeading", { count: pinnedMilestones.length })}</h2>
              <p>{t("life.milestonesDesc")}</p>
            </div>
          </div>

          <form class="life-stack-form" onsubmit={submitMilestone}>
            <div class="life-form-row">
              <input
                type="text"
                bind:value={milestoneIcon}
                maxlength="4"
                class="life-input-icon"
                aria-label="Milestone icon"
              />
              <input
                type="text"
                placeholder={t("life.milestoneTitlePlaceholder")}
                bind:value={milestoneTitle}
                required
                class="life-input-grow"
              />
            </div>
            <div class="life-form-two">
              <label class="life-field-mini">
                <span>{t("life.date")}</span>
                <input type="date" bind:value={milestoneDate} required />
              </label>
              <label class="life-field-mini">
                <span>{t("life.category")}</span>
                <select
                  bind:value={milestoneCategory}
                  onchange={() => {
                    milestoneIcon = LIFE_MILESTONE_CATEGORY_META[milestoneCategory].defaultIcon
                  }}
                >
                  {#each LIFE_MILESTONE_CATEGORIES as cat (cat)}
                    <option value={cat}>{categoryLabel(cat)}</option>
                  {/each}
                </select>
              </label>
            </div>
            <input
              type="text"
              placeholder={t("life.notePlaceholder")}
              bind:value={milestoneNote}
            />
            <div class="life-form-actions">
              <button type="submit" class="life-btn-primary life-btn-sm" disabled={isSavingMilestone}>
                {isSavingMilestone
                  ? t("life.saving")
                  : editingMilestoneId
                    ? t("life.updateMilestone")
                    : t("life.pinMilestone")}
              </button>
              {#if editingMilestoneId}
                <button type="button" class="life-btn-ghost life-btn-sm" onclick={resetMilestoneForm}>
                  {t("life.cancel")}
                </button>
              {/if}
            </div>
          </form>

          <div class="life-item-list">
            {#if pinnedMilestones.length === 0}
              <p class="life-empty-copy">{t("life.noMilestones")}</p>
            {:else}
              <VirtualWindow
                items={pinnedMilestones}
                getKey={(m) => m.id}
                layout="list"
                estimateSize={88}
                gap={8}
              >
                {#snippet item(m)}
                <article class="life-list-card">
                  <span class="milestone-icon-box">{m.icon}</span>
                  <div class="life-list-body">
                    <strong>{m.title}</strong>
                    <span class="life-list-dates">
                      {m.dateStr} · {categoryLabel(m.category)}
                    </span>
                    {#if m.note}
                      <p class="life-list-note">{m.note}</p>
                    {/if}
                  </div>
                  <div class="life-list-actions">
                    <button type="button" class="life-link-btn" onclick={() => startEditMilestone(m)}>
                      {t("life.edit")}
                    </button>
                    <button
                      type="button"
                      class="life-link-btn life-link-danger"
                      onclick={() => void removeMilestone(m)}
                    >
                      {t("life.delete")}
                    </button>
                  </div>
                </article>
                {/snippet}
              </VirtualWindow>
            {/if}
          </div>
        </section>
      </div>

    <!-- SECTION 3: BUCKET LIST -->
    {:else if activeSection === "bucket"}
      <section class="life-panel">
        <div class="life-panel-head">
          <div>
            <h2>{t("life.bucketTitle")}</h2>
            <p>{t("life.bucketDesc")}</p>
          </div>
          <button type="button" class="life-btn-ghost life-btn-sm" onclick={onOpenGoalsView}>
            {t("life.openActiveGoals")}
          </button>
        </div>

        <form class="life-form-row bucket-add-form" onsubmit={submitBucketItem}>
          <input
            type="text"
            placeholder={t("life.bucketPlaceholder")}
            bind:value={bucketTitle}
            required
            class="life-input-grow"
          />
          <select bind:value={bucketCategory}>
            {#each LIFE_MILESTONE_CATEGORIES as cat (cat)}
              <option value={cat}>{categoryLabel(cat)}</option>
            {/each}
          </select>
          <button type="submit" class="life-btn-primary life-btn-sm" disabled={isSavingBucket}>
            {isSavingBucket ? t("life.adding") : t("life.add")}
          </button>
        </form>

        <div class="life-filter-chips">
          <button
            type="button"
            class="life-pill-btn"
            data-active={bucketFilterCategory === "all"}
            onclick={() => (bucketFilterCategory = "all")}
          >
            {t("life.all")} ({bucketItems.length})
          </button>
          {#each LIFE_MILESTONE_CATEGORIES as cat (cat)}
            <button
              type="button"
              class="life-pill-btn"
              data-active={bucketFilterCategory === cat}
              onclick={() => (bucketFilterCategory = cat)}
            >
              {LIFE_MILESTONE_CATEGORY_META[cat].defaultIcon} {categoryLabel(cat)}
            </button>
          {/each}
        </div>

        <div class="life-item-list">
          {#if filteredBucketItems.length === 0}
            <p class="life-empty-copy">{t("life.noBucketItems")}</p>
          {:else}
            <VirtualWindow
              items={filteredBucketItems}
              getKey={(item) => item.id}
              layout="list"
              estimateSize={80}
              gap={8}
            >
              {#snippet item(item)}
              <article class="life-list-card bucket-card" data-done={item.isDone}>
                <input
                  type="checkbox"
                  checked={item.isDone}
                  onchange={() => void toggleBucketDone(item)}
                  aria-label={item.title}
                />
                <span class="milestone-icon-box">{item.icon}</span>
                <div class="life-list-body">
                  <strong class:bucket-done-title={item.isDone}>{item.title}</strong>
                  <span class="life-list-dates">
                    {categoryLabel(item.category)}
                    {#if item.isDone && item.completedDateStr}
                      · {t("life.completedOn", { date: item.completedDateStr })}
                    {/if}
                  </span>
                </div>
                <button
                  type="button"
                  class="life-link-btn life-link-danger"
                  onclick={() => void removeMilestone(item)}
                >
                  {t("life.delete")}
                </button>
              </article>
              {/snippet}
            </VirtualWindow>
          {/if}
        </div>
      </section>

    <!-- SECTION 4: PEOPLE TIMELINE -->
    {:else if activeSection === "people"}
      <section class="life-panel">
        <div class="life-panel-head">
          <div>
            <h2>{t("life.peopleTitle")}</h2>
            <p>{t("life.peopleDesc")}</p>
          </div>
          <button type="button" class="life-btn-ghost life-btn-sm" onclick={onOpenPeopleView}>
            {t("life.managePeople")}
          </button>
        </div>

        <div class="people-controls">
          <div class="life-filter-chips">
            {#each ["all", "family", "inner", "close", "work", "acquaintance"] as circle (circle)}
              <button
                type="button"
                class="life-pill-btn"
                data-active={peopleCircleFilter === circle}
                onclick={() => (peopleCircleFilter = circle as typeof peopleCircleFilter)}
              >
                {circle === "all" ? t("life.allCircles") : circle}
              </button>
            {/each}
          </div>

          <label class="lifespan-slider-label">
            <span>{t("life.assumedLifespan")} <strong>{peopleAssumedLifespan}y</strong></span>
            <input type="range" min="70" max="95" step="1" bind:value={peopleAssumedLifespan} />
          </label>
        </div>

        {#if peopleEstimates.length === 0}
          <div class="life-empty-box">
            <p>{t("life.noPeople")}</p>
            <button type="button" class="life-btn-primary life-btn-sm" onclick={onOpenPeopleView}>
              {t("life.goPeopleHub")}
            </button>
          </div>
        {:else}
          <VirtualWindow
            items={peopleEstimates}
            getKey={(est) => est.person.id}
            layout="grid"
            minColumnWidth={270}
            estimateSize={160}
            gap={12}
            class="people-cards-grid"
          >
            {#snippet item(est)}
              <button
                type="button"
                class="person-life-card"
                onclick={() => onOpenPerson(est.person.id)}
              >
                <div class="person-card-top">
                  <div>
                    <strong>{est.person.name}</strong>
                    <span class="person-circle-badge">{est.person.circle}</span>
                  </div>
                  <span class="person-age-tag">{t("life.ageLabel", { age: est.ageYears })}</span>
                </div>

                <div class="life-progress-track person-bar">
                  <div class="life-progress-fill" style:width="{est.percentLived.toFixed(1)}%"></div>
                </div>

                <div class="person-metrics">
                  <div>
                    <strong>{est.remainingYears.toFixed(1)}y</strong>
                    <span>{t("life.yearsLeftLabel")}</span>
                  </div>
                  <div>
                    <strong>{est.remainingWeeks.toLocaleString(dateLocale)}</strong>
                    <span>{t("life.weeksLeftLabel")}</span>
                  </div>
                  <div>
                    <strong>~{est.estimatedRemainingVisits.toLocaleString(dateLocale)}</strong>
                    <span>{t("life.visitsLabel", { days: est.cadenceDays })}</span>
                  </div>
                </div>
              </button>
            {/snippet}
          </VirtualWindow>
        {/if}
      </section>
    {/if}
  {/if}
</div>

<style>
  .life-view {
    display: flex;
    flex-direction: column;
    gap: 16px;
    padding: 0 0 40px;
    width: 100%;
    min-width: 0;
  }

  .life-loading {
    padding: 48px 16px;
    text-align: center;
    color: var(--color-secondary);
    font-size: 0.9rem;
  }

  .life-setup-card,
  .life-header,
  .life-panel,
  .life-grid-surface,
  .life-inspector {
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg);
    padding: 18px 20px;
    box-shadow: var(--shadow-card);
  }

  .life-setup-head,
  .life-header-top,
  .life-panel-head {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 12px;
    flex-wrap: wrap;
  }

  .life-eyebrow {
    font-size: 0.72rem;
    text-transform: uppercase;
    letter-spacing: 0.08em;
    color: var(--color-tertiary);
    font-weight: 600;
    margin: 0 0 4px;
  }

  .life-setup-title,
  .life-title {
    font-size: 1.4rem;
    font-weight: 700;
    letter-spacing: -0.02em;
    color: var(--color-primary);
    margin: 0;
  }

  .life-setup-sub,
  .life-panel-head p {
    color: var(--color-secondary);
    font-size: 0.85rem;
    margin: 4px 0 0;
  }

  .life-panel-head h2 {
    font-size: 1.05rem;
    font-weight: 700;
    margin: 0;
    color: var(--color-primary);
  }

  .life-title-row {
    display: flex;
    align-items: center;
    gap: 10px;
    flex-wrap: wrap;
  }

  .life-span-pill {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 0.74rem;
    color: var(--color-secondary);
    background: var(--color-surface-subtle);
    border: 1px solid var(--color-border);
    border-radius: 999px;
    padding: 3px 10px;
  }

  .life-motto {
    font-style: italic;
    color: var(--color-secondary);
    font-size: 0.88rem;
    margin: 6px 0 0;
  }

  .life-header-actions {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }

  .life-progress-wrap {
    margin-top: 14px;
  }

  .life-progress-labels {
    display: flex;
    justify-content: space-between;
    font-size: 0.78rem;
    color: var(--color-secondary);
    margin-bottom: 6px;
  }

  .life-progress-labels strong {
    color: var(--color-primary);
  }

  .life-progress-track {
    height: 8px;
    border-radius: 999px;
    background: var(--color-surface-hover);
    overflow: hidden;
  }

  .life-progress-fill {
    height: 100%;
    border-radius: 999px;
    background: linear-gradient(90deg, var(--color-primary), var(--color-tertiary));
    transition: width 300ms var(--ease-out);
  }

  .life-stats-grid {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 12px;
    margin-top: 16px;
  }

  .life-stat-card {
    background: var(--color-surface-subtle);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
    padding: 14px 16px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: 6px;
  }

  .life-stat-label {
    font-size: 0.72rem;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--color-secondary);
    font-weight: 600;
  }

  .life-stat-value {
    font-size: clamp(1.35rem, 2vw, 1.7rem);
    font-weight: 800;
    letter-spacing: -0.025em;
    line-height: 1.15;
    color: var(--color-primary);
    font-variant-numeric: tabular-nums;
  }

  .life-stat-clock {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 2px 8px;
  }

  .life-stat-hms {
    font-size: 0.72em;
    font-weight: 600;
    color: var(--color-secondary);
    font-variant-numeric: tabular-nums;
    letter-spacing: -0.01em;
  }

  .life-stat-sub {
    font-size: 0.78rem;
    color: var(--color-secondary);
    line-height: 1.35;
  }

  .life-section-bar {
    width: 100%;
  }

  :global([data-slot="segmented-control"].life-segmented) {
    position: relative;
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    width: 100%;
    isolation: isolate;
    background: var(--color-surface-subtle);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg);
    padding: 4px;
    gap: 4px;
    box-shadow: var(--shadow-card);
  }

  :global([data-slot="segmented-control"].life-segmented.life-segmented-sm) {
    display: inline-flex;
    width: auto;
    grid-template-columns: none;
    border-radius: var(--radius-md);
    padding: 3px;
    gap: 2px;
    box-shadow: none;
  }

  :global(.life-segmented [data-slot="segmented-control-item"]) {
    position: relative;
    z-index: 1;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 100%;
    background: transparent;
    color: var(--color-secondary);
    border: none;
    border-radius: var(--radius-md);
    padding: 8px 14px;
    font-size: 0.85rem;
    font-weight: 500;
    line-height: 1.25;
    text-align: center;
    cursor: pointer;
    transition: color 150ms ease;
  }

  :global(.life-segmented.life-segmented-sm [data-slot="segmented-control-item"]) {
    width: auto;
    padding: 5px 11px;
    font-size: 0.78rem;
    border-radius: calc(var(--radius-md) - 2px);
  }

  :global(.life-segmented [data-slot="segmented-control-item"]:hover) {
    color: var(--color-primary);
    opacity: 1;
  }

  :global(.life-segmented [data-slot="segmented-control-item"][data-checked]) {
    color: var(--color-primary);
    font-weight: 600;
  }

  :global(.life-segmented [data-slot="segmented-control-indicator"]) {
    position: absolute;
    z-index: 0;
    top: var(--segmented-control-indicator-top);
    left: var(--segmented-control-indicator-left);
    width: var(--segmented-control-indicator-width);
    height: var(--segmented-control-indicator-height);
    border-radius: var(--radius-md);
    background: var(--color-surface);
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.08), inset 0 0 0 1px var(--color-border);
    pointer-events: none;
    transition-property: top, left, width, height;
    transition-duration: 180ms;
    transition-timing-function: var(--ease-out);
  }

  :global(.life-segmented.life-segmented-sm [data-slot="segmented-control-indicator"]) {
    border-radius: calc(var(--radius-md) - 2px);
  }

  :global(.life-segmented [data-slot="segmented-control-indicator"]:not([data-visible])) {
    opacity: 0;
  }

  :global(.life-segmented [data-slot="segmented-control-indicator"][data-activation-direction="none"]) {
    transition: none;
  }

  .life-grid-toolbar {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
    flex-wrap: wrap;
    width: 100%;
  }

  .life-zoom-controls {
    display: flex;
    align-items: center;
    gap: 12px;
    flex-wrap: wrap;
  }

  .life-grid-right-tools {
    display: flex;
    align-items: center;
    gap: 10px;
    flex-wrap: wrap;
  }

  .life-breadcrumb {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 0.8rem;
  }

  .life-crumb {
    background: none;
    border: none;
    padding: 2px 6px;
    border-radius: var(--radius-sm);
    color: var(--color-secondary);
    cursor: pointer;
    font-size: 0.8rem;
  }

  .life-crumb[data-active="true"] {
    color: var(--color-primary);
    font-weight: 600;
    background: var(--color-surface-hover);
  }

  .life-crumb-sep {
    color: var(--color-secondary);
    opacity: 0.6;
  }

  .life-toggle-chip {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    height: 34px;
    box-sizing: border-box;
    margin: 0;
    font-size: 0.78rem;
    font-weight: 500;
    line-height: 1;
    letter-spacing: normal;
    text-transform: none;
    color: var(--color-secondary);
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    padding: 0 12px;
    border-radius: 999px;
    cursor: pointer;
    user-select: none;
  }

  .life-toggle-chip input[type="checkbox"] {
    margin: 0;
    width: 14px;
    height: 14px;
    accent-color: var(--color-primary);
    flex-shrink: 0;
  }

  .life-btn-primary,
  .life-btn-ghost,
  .life-pill-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    box-sizing: border-box;
    border-radius: var(--radius-md);
    font-size: 0.82rem;
    font-weight: 500;
    line-height: 1;
    padding: 8px 13px;
    cursor: pointer;
    transition: background 140ms ease, border-color 140ms ease, opacity 140ms ease;
  }

  .life-header-actions .life-btn-ghost,
  .life-header-actions .life-btn-primary {
    height: 34px;
    padding: 0 12px;
  }

  .life-btn-sm {
    height: 34px;
    padding: 0 12px;
    font-size: 0.78rem;
  }

  .life-btn-primary {
    background: var(--color-primary);
    color: var(--color-on-primary);
    border: 1px solid var(--color-primary);
  }

  .life-btn-primary:hover {
    opacity: 0.9;
  }

  .life-btn-ghost {
    background: var(--color-surface);
    color: var(--color-primary);
    border: 1px solid var(--color-border-strong);
  }

  .life-btn-ghost:hover {
    background: var(--color-surface-hover);
  }

  .life-pill-btn {
    background: var(--color-surface-subtle);
    color: var(--color-secondary);
    border: 1px solid var(--color-border);
    border-radius: 999px;
    padding: 4px 11px;
    font-size: 0.76rem;
  }

  .life-pill-btn[data-active="true"] {
    background: var(--color-primary);
    color: var(--color-on-primary);
    border-color: var(--color-primary);
  }

  .life-link-btn {
    background: none;
    border: none;
    color: var(--color-secondary);
    font-size: 0.76rem;
    cursor: pointer;
    padding: 2px 4px;
  }

  .life-link-btn:hover {
    color: var(--color-primary);
    text-decoration: underline;
  }

  .life-link-danger:hover {
    color: var(--color-accent-rose);
  }

  .life-workspace-split {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 16px;
    align-items: start;
    width: 100%;
  }

  .life-workspace-split[data-has-inspector="true"] {
    grid-template-columns: minmax(0, 1fr) 310px;
  }

  .life-legend-row {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
    font-size: 0.74rem;
    color: var(--color-secondary);
    margin-bottom: 14px;
    padding-bottom: 10px;
    border-bottom: 1px solid var(--color-border);
  }

  .life-legend-item {
    display: inline-flex;
    align-items: center;
    gap: 5px;
  }

  .dot {
    width: 9px;
    height: 9px;
    border-radius: 2px;
    display: inline-block;
  }

  .dot-past {
    background: var(--color-primary);
    opacity: 0.75;
  }

  .dot-current {
    background: var(--color-tertiary);
  }

  .dot-future {
    background: var(--color-surface-hover);
    border: 1px solid var(--color-border-strong);
  }

  .dot-milestone {
    background: #f59e0b;
    border-radius: 50%;
  }

  .dot-activity {
    background: #16a34a;
  }

  .life-grid-hint {
    margin: 12px 0 0;
    font-size: 0.76rem;
    color: var(--color-secondary);
  }

  /* Level 1: Years Grid */
  .years-grid {
    display: grid;
    grid-template-columns: repeat(10, minmax(0, 1fr));
    gap: 8px;
    width: 100%;
  }

  .year-cell {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    justify-content: space-between;
    min-height: 64px;
    padding: 8px 10px;
    border-radius: var(--radius-md);
    border: 1px solid var(--color-border);
    background: var(--color-surface-subtle);
    color: var(--color-primary);
    cursor: pointer;
    text-align: left;
    transition: transform 120ms ease, border-color 120ms ease, box-shadow 120ms ease;
  }

  .year-cell:hover {
    transform: translateY(-1px);
    border-color: var(--color-border-strong);
    box-shadow: var(--shadow-card);
  }

  .year-cell[data-state="past"] {
    background: color-mix(in oklab, var(--ch-fill, var(--color-primary)) 18%, var(--color-surface));
    border-color: color-mix(in oklab, var(--ch-fill, var(--color-primary)) 42%, transparent);
  }

  .year-cell[data-state="current"] {
    background: var(--color-tertiary);
    border-color: var(--color-tertiary);
    color: #ffffff;
  }

  .year-cell[data-state="current"] .year-cell-age {
    color: rgba(255, 255, 255, 0.82);
  }

  .year-cell[data-state="future"] {
    opacity: 0.72;
  }

  .year-cell[data-has-activity="true"] {
    box-shadow: inset 0 0 0 2px #16a34a;
  }

  .year-cell-age {
    font-size: 0.66rem;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    color: var(--color-secondary);
  }

  .year-cell-cal {
    font-size: 0.88rem;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }

  .year-cell-badges {
    display: flex;
    align-items: center;
    gap: 4px;
    font-size: 0.68rem;
  }

  .cell-star {
    color: #d97706;
  }

  .cell-count {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 0.65rem;
    padding: 0 4px;
    border-radius: 4px;
    background: color-mix(in oklab, var(--color-primary) 10%, transparent);
  }

  /* Level 2 & 4 subbar */
  .months-subbar {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 10px;
    flex-wrap: wrap;
    margin-bottom: 14px;
  }

  .months-nav {
    display: flex;
    align-items: center;
    gap: 10px;
    flex-wrap: wrap;
  }

  .months-focus-title {
    font-size: 0.95rem;
    color: var(--color-primary);
  }

  .months-mode-toggle {
    display: flex;
    gap: 6px;
  }

  .months-year-grid {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 10px;
  }

  .month-card {
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: 6px;
    min-height: 92px;
    padding: 12px;
    border-radius: var(--radius-md);
    border: 1px solid var(--color-border);
    background: var(--color-surface-subtle);
    color: var(--color-primary);
    text-align: left;
    cursor: pointer;
    transition: transform 120ms ease, border-color 120ms ease;
  }

  .month-card:hover {
    transform: translateY(-1px);
    border-color: var(--color-border-strong);
  }

  .month-card[data-state="past"] {
    background: color-mix(in oklab, var(--ch-fill, var(--color-primary)) 14%, var(--color-surface));
  }

  .month-card[data-state="current"] {
    border-color: var(--color-tertiary);
    box-shadow: inset 0 0 0 1.5px var(--color-tertiary);
  }

  .month-card[data-has-activity="true"] {
    box-shadow: inset 0 0 0 2px #16a34a;
  }

  .month-card-head {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
  }

  .month-card-num {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 0.72rem;
    color: var(--color-secondary);
  }

  .month-card-chapter {
    font-size: 0.72rem;
    color: var(--color-secondary);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .month-card-meta {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
    font-size: 0.72rem;
    color: var(--color-secondary);
  }

  /* Focused Month Days Grid */
  .days-weekdays,
  .days-grid {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    gap: 6px;
  }

  .days-weekdays {
    margin-bottom: 6px;
    font-size: 0.72rem;
    font-weight: 600;
    color: var(--color-secondary);
    text-align: center;
  }

  .day-cell {
    min-height: 68px;
    padding: 7px 8px;
    border-radius: var(--radius-md);
    border: 1px solid var(--color-border);
    background: var(--color-surface-subtle);
    color: var(--color-primary);
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    text-align: left;
    cursor: pointer;
  }

  .day-cell[data-state="past"] {
    background: color-mix(in oklab, var(--ch-fill, var(--color-primary)) 12%, var(--color-surface));
  }

  .day-cell[data-state="current"] {
    background: var(--color-tertiary);
    border-color: var(--color-tertiary);
    color: #ffffff;
  }

  .day-cell[data-state="current"] .day-life-num {
    color: rgba(255, 255, 255, 0.85);
  }

  .day-cell[data-before="true"] {
    opacity: 0.38;
  }

  .day-cell[data-has-activity="true"] {
    box-shadow: inset 0 0 0 2px #16a34a;
  }

  .day-cell-top {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 4px;
  }

  .day-life-num {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 0.64rem;
    color: var(--color-secondary);
  }

  .day-cell-bottom {
    display: flex;
    align-items: center;
    gap: 5px;
    font-size: 0.72rem;
  }

  .day-journal-dot {
    color: var(--color-accent-cobalt);
    font-size: 0.65rem;
  }

  /* Inspector */
  .life-inspector {
    display: flex;
    flex-direction: column;
    gap: 14px;
    position: sticky;
    top: 12px;
  }

  .inspector-head {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 8px;
  }

  .inspector-head h3 {
    margin: 4px 0 2px;
    font-size: 1rem;
    font-weight: 700;
  }

  .inspector-sub {
    margin: 0;
    font-size: 0.76rem;
    color: var(--color-secondary);
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  }

  .inspector-state {
    display: inline-block;
    font-size: 0.66rem;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    font-weight: 700;
    padding: 2px 7px;
    border-radius: 999px;
    background: var(--color-surface-hover);
    color: var(--color-secondary);
  }

  .inspector-state[data-state="current"] {
    background: var(--color-tertiary);
    color: #ffffff;
  }

  .inspector-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .inspector-block {
    border-top: 1px solid var(--color-border);
    padding-top: 10px;
  }

  .inspector-block h4 {
    margin: 0 0 6px;
    font-size: 0.76rem;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--color-secondary);
  }

  .inspector-block-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 6px;
  }

  .inspector-block-head h4 {
    margin: 0;
  }

  .inspector-empty {
    margin: 0;
    font-size: 0.78rem;
    color: var(--color-secondary);
  }

  .inspector-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .chapter-pill {
    font-size: 0.74rem;
    font-weight: 600;
    padding: 2px 9px;
    border-radius: 999px;
    background: color-mix(in oklab, var(--pill-color) 16%, transparent);
    color: var(--color-primary);
    border: 1px solid color-mix(in oklab, var(--pill-color) 40%, transparent);
  }

  .inspector-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .inspector-list li {
    display: flex;
    align-items: flex-start;
    gap: 8px;
    font-size: 0.8rem;
  }

  .m-date {
    display: block;
    font-size: 0.7rem;
    color: var(--color-secondary);
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  }

  .inspector-nav-item {
    display: flex;
    align-items: center;
    gap: 6px;
    width: 100%;
    text-align: left;
    background: var(--color-surface-subtle);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-sm);
    padding: 5px 8px;
    font-size: 0.78rem;
    color: var(--color-primary);
    cursor: pointer;
  }

  .inspector-nav-item:hover {
    background: var(--color-surface-hover);
  }

  .j-badge {
    font-size: 0.65rem;
    text-transform: uppercase;
    padding: 1px 5px;
    border-radius: 4px;
    background: var(--color-surface-hover);
    color: var(--color-secondary);
    font-weight: 600;
  }

  /* Forms & Lists */
  .life-form-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 12px;
    margin-top: 16px;
  }

  .life-field,
  .life-field-mini {
    display: flex;
    flex-direction: column;
    gap: 5px;
    font-size: 0.78rem;
    color: var(--color-secondary);
    font-weight: 500;
  }

  .life-field-wide {
    grid-column: 1 / -1;
  }

  .life-view input[type="text"],
  .life-view input[type="date"],
  .life-view input[type="number"],
  .life-view select {
    padding: 7px 10px;
    border-radius: var(--radius-md);
    border: 1px solid var(--color-border-strong);
    background: var(--color-surface-subtle);
    color: var(--color-primary);
    font-size: 0.84rem;
  }

  .life-inline-card {
    background: var(--color-surface);
    border: 1px solid var(--color-border-strong);
    border-radius: var(--radius-lg);
    padding: 12px 14px;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .life-inline-card-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    font-size: 0.84rem;
  }

  .life-form-row {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
    align-items: center;
  }

  .life-input-grow {
    flex: 1 1 220px;
  }

  .life-input-icon {
    width: 48px;
    text-align: center;
  }

  .life-form-two {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
  }

  .life-stack-form {
    display: flex;
    flex-direction: column;
    gap: 10px;
    margin: 14px 0;
    padding-bottom: 14px;
    border-bottom: 1px solid var(--color-border);
  }

  .life-form-actions {
    display: flex;
    gap: 8px;
  }

  .color-swatches {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
  }

  .color-swatch {
    width: 22px;
    height: 22px;
    border-radius: 50%;
    border: 2px solid transparent;
    cursor: pointer;
    padding: 0;
  }

  .color-swatch[data-selected="true"] {
    outline: 2px solid var(--color-primary);
    outline-offset: 2px;
  }

  .life-story-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 16px;
    align-items: start;
  }

  .life-item-list {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .life-list-card {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 10px 12px;
    border-radius: var(--radius-md);
    border: 1px solid var(--color-border);
    background: var(--color-surface-subtle);
  }

  .chapter-stripe {
    width: 6px;
    align-self: stretch;
    border-radius: 999px;
    flex-shrink: 0;
  }

  .milestone-icon-box {
    width: 28px;
    height: 28px;
    border-radius: var(--radius-sm);
    background: var(--color-surface-hover);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: 0.9rem;
    flex-shrink: 0;
  }

  .life-list-body {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .life-list-body strong {
    font-size: 0.86rem;
    color: var(--color-primary);
  }

  .life-list-dates {
    font-size: 0.74rem;
    color: var(--color-secondary);
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  }

  .life-list-note {
    margin: 2px 0 0;
    font-size: 0.78rem;
    color: var(--color-secondary);
  }

  .life-list-actions {
    display: flex;
    gap: 6px;
  }

  .life-empty-copy {
    color: var(--color-secondary);
    font-size: 0.84rem;
    margin: 8px 0;
  }

  .bucket-add-form {
    margin: 14px 0 12px;
  }

  .life-filter-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-bottom: 14px;
  }

  .bucket-card[data-done="true"] {
    opacity: 0.72;
  }

  .bucket-done-title {
    text-decoration: line-through;
  }

  .people-controls {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
    flex-wrap: wrap;
    margin: 14px 0;
  }

  .lifespan-slider-label {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    font-size: 0.8rem;
    color: var(--color-secondary);
  }

  :global(.people-cards-grid) {
    display: grid;
    gap: 12px;
  }

  .person-life-card {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 14px;
    border-radius: var(--radius-md);
    border: 1px solid var(--color-border);
    background: var(--color-surface-subtle);
    text-align: left;
    cursor: pointer;
    color: var(--color-primary);
    transition: border-color 140ms ease, transform 140ms ease;
  }

  .person-life-card:hover {
    border-color: var(--color-border-strong);
    transform: translateY(-1px);
  }

  .person-card-top {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 8px;
  }

  .person-circle-badge {
    margin-left: 6px;
    font-size: 0.68rem;
    text-transform: capitalize;
    padding: 1px 7px;
    border-radius: 999px;
    background: var(--color-surface-hover);
    color: var(--color-secondary);
  }

  .person-age-tag {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 0.76rem;
    color: var(--color-secondary);
  }

  .person-bar {
    height: 6px;
  }

  .person-metrics {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 6px;
  }

  .person-metrics div {
    display: flex;
    flex-direction: column;
  }

  .person-metrics strong {
    font-size: 0.92rem;
    font-variant-numeric: tabular-nums;
  }

  .person-metrics span {
    font-size: 0.68rem;
    color: var(--color-secondary);
  }

  .life-empty-box {
    padding: 28px 18px;
    text-align: center;
    border: 1px dashed var(--color-border-strong);
    border-radius: var(--radius-md);
    color: var(--color-secondary);
    font-size: 0.86rem;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 12px;
  }

  @media (min-width: 900px) {
    .life-view[data-fit-viewport="true"] {
      flex: 1;
      height: 100%;
      min-height: 0;
      padding-bottom: 0;
      overflow: hidden;
    }

    .life-view[data-fit-viewport="true"] .life-workspace-split {
      flex: 1;
      min-height: 0;
      align-items: stretch;
    }

    .life-view[data-fit-viewport="true"] .life-grid-surface {
      display: flex;
      flex-direction: column;
      height: 100%;
      min-height: 0;
      overflow: hidden;
    }

    .life-view[data-fit-viewport="true"] .life-inspector {
      max-height: 100%;
      overflow-y: auto;
    }

    .life-view[data-fit-viewport="true"] .years-grid {
      flex: 1;
      min-height: 0;
      grid-auto-rows: minmax(0, 1fr);
    }

    .life-view[data-fit-viewport="true"] .year-cell {
      min-height: 0;
    }

    .life-view[data-fit-viewport="true"] .months-year-grid,
    .life-view[data-fit-viewport="true"] .days-grid {
      flex: 1;
      min-height: 0;
      overflow-y: auto;
    }
  }

  @media (max-width: 960px) {
    :global([data-slot="segmented-control"].life-segmented:not(.life-segmented-sm)) {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    .life-workspace-split[data-has-inspector="true"] {
      grid-template-columns: minmax(0, 1fr);
    }

    .life-stats-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    .life-story-grid {
      grid-template-columns: minmax(0, 1fr);
    }

    .years-grid {
      grid-template-columns: repeat(5, minmax(0, 1fr));
    }

    .months-year-grid {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }

    .life-form-grid {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
