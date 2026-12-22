<script lang="ts">
  import {
    Popover,
    PopoverClose,
    PopoverContent,
    PopoverTitle,
    PopoverTrigger,
  } from "@ui-sdk/svelte/popover"
  import {
    Select,
    SelectContent,
    SelectItem,
    SelectItemIndicator,
    SelectLabel,
    SelectTrigger,
    SelectValue,
  } from "@ui-sdk/svelte/select"
  import { onDestroy, tick, untrack } from "svelte"
  import type { Attachment } from "svelte/attachments"
  import { SvelteMap, SvelteSet } from "svelte/reactivity"
  import type { MemoItem } from "../lib/models/memos"
  import { isMemoContentOverflowing } from "../lib/notes/listing"
  import {
    createPendingDoneTimings,
    getPendingDoneRemainingSeconds,
    type PendingDoneState,
    TASK_COMPLETE_GRACE_MS,
    TASK_COMPLETE_GRACE_SECONDS,
  } from "../lib/notes/taskCompletion"
  import {
    analyzeTaskContent,
    type TaskDropPosition,
  } from "../lib/notes/taskList"
  import type { EnrichedTask, TaskViewDisplayMode } from "../lib/notes/taskTable"
  import { attachTaskReorder } from "../lib/notes/taskReorder"
  import NotesTasksTable from "./NotesTasksTable.svelte"
  import VirtualWindow from "./VirtualWindow.svelte"
  import type { NotesViewMode } from "../lib/notes/urlState"
  import {
    addDaysToDateKey,
    buildGeoMapUrl,
    compareTaskMemos,
    formatDateKey,
    formatDueBadgeLabel,
    formatGeoDisplay,
    getCustomMetadataEntries,
    matchesTaskScope,
    type MemoGeoMeta,
    type MemoTaskMeta,
    type MemoTaskSummary,
    resolveMemoTaskSummary,
    TASK_PRIORITY_ICONS,
    TASK_PRIORITY_LABELS,
    TASK_STATUS_ICONS,
    TASK_STATUS_LABELS,
    type TaskAgendaBucket,
    type TaskPriority,
    type TaskScope,
    type TaskStatus,
  } from "../lib/notes/metadata"
  import type { ScheduleAttendeeRef } from "../lib/relationships/peopleHelpers"
  import { toast } from "../lib/toast"
  import { copyToClipboard } from "../lib/ui/overlay"

  interface Props {
    memos: MemoItem[]
    memoPeopleMap?: Record<string, ScheduleAttendeeRef[]>
    onOpenPerson?: (personId: string) => void
    scope: TaskScope
    displayMode?: TaskViewDisplayMode
    priorityFilter: TaskPriority | null
    columnCount?: number
    layoutMode?: NotesViewMode
    isLoading: boolean
    copiedContentNoteId?: string | null
    renderMemoHtml: (content: string) => string
    onScopeChange: (scope: TaskScope) => void
    onDisplayModeChange?: (mode: TaskViewDisplayMode) => void
    onPriorityFilterChange: (priority: TaskPriority | null) => void
    onNewTask: (defaults?: { dueDate?: string; taskStatus?: TaskStatus }) => void
    onToggleTaskComplete: (memo: MemoItem, nextDone: boolean) => Promise<void> | void
    onUpdateTaskMeta: (memo: MemoItem, patch: Partial<MemoTaskMeta>) => Promise<void> | void
    onViewMemo: (memo: MemoItem) => void
    onEditMemo: (memo: MemoItem) => void
    onDeleteMemo?: (memo: MemoItem) => Promise<void> | void
    onCopyMemo?: (memo: MemoItem) => void | Promise<unknown>
    onContentClick?: (e: MouseEvent, memo: MemoItem) => void
    onReorderTask?: (
      memo: MemoItem,
      fromIndex: number,
      targetIndex: number,
      position: TaskDropPosition,
    ) => Promise<void> | void
  }

  const {
    memos,
    memoPeopleMap = {},
    onOpenPerson,
    scope,
    displayMode = "blocks",
    priorityFilter,
    columnCount = 1,
    layoutMode = "auto",
    isLoading,
    copiedContentNoteId = null,
    renderMemoHtml,
    onScopeChange,
    onDisplayModeChange,
    onPriorityFilterChange,
    onNewTask,
    onToggleTaskComplete,
    onUpdateTaskMeta,
    onViewMemo,
    onEditMemo,
    onDeleteMemo,
    onCopyMemo,
    onContentClick,
    onReorderTask,
  }: Props = $props()

  let localDisplayMode = $state<TaskViewDisplayMode>("blocks")
  const activeDisplayMode = $derived(onDisplayModeChange ? displayMode : localDisplayMode)

  function setDisplayMode(next: TaskViewDisplayMode) {
    localDisplayMode = next
    onDisplayModeChange?.(next)
  }

  let sortMode = $state<"agenda" | "priority" | "newest">("agenda")
  let onlyWithGeo = $state(false)
  let smartView = $state(true)
  const overflowingTaskIds = new SvelteSet<string>()

  const taskReorderAttachment = attachTaskReorder({
    enabled: () => Boolean(onReorderTask),
    onReorder: (fromIndex, targetIndex, position, container) => {
      const memoId = container.dataset.memoId
      if (!memoId || !onReorderTask) return
      const targetMemo = memos.find((m) => m.id === memoId)
      if (targetMemo) {
        return onReorderTask(targetMemo, fromIndex, targetIndex, position)
      }
    },
  })

  function setTaskOverflowing(memoId: string, overflowing: boolean) {
    const currentlyOverflowing = untrack(() => overflowingTaskIds.has(memoId))
    if (overflowing === currentlyOverflowing) return
    if (overflowing) {
      overflowingTaskIds.add(memoId)
    } else {
      overflowingTaskIds.delete(memoId)
    }
  }

  function observeTaskCardOverflow(memoId: string): Attachment<HTMLElement> {
    return (clipEl) => {
      const contentEl = clipEl.querySelector<HTMLElement>(".memo-html-content")
      const checkOverflow = () => {
        const naturalHeight = Math.max(
          clipEl.scrollHeight,
          contentEl ? Math.ceil(contentEl.getBoundingClientRect().height) : 0,
        )
        const visibleHeight = clipEl.clientHeight
        setTaskOverflowing(memoId, isMemoContentOverflowing(naturalHeight, visibleHeight))
      }

      let rafId = 0
      const scheduleCheck = () => {
        if (rafId) cancelAnimationFrame(rafId)
        rafId = requestAnimationFrame(() => {
          rafId = 0
          checkOverflow()
        })
      }

      scheduleCheck()

      const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(scheduleCheck) : null
      ro?.observe(clipEl)
      if (contentEl) ro?.observe(contentEl)

      return () => {
        if (rafId) cancelAnimationFrame(rafId)
        ro?.disconnect()
      }
    }
  }

  const effectiveColumnCount = $derived(Math.max(1, Math.min(4, Math.floor(columnCount))))

  // Month sub-calendar navigation (for scope === "month")
  const initNow = new Date()
  let monthViewYear = $state(initNow.getFullYear())
  let monthViewZero = $state(initNow.getMonth())
  let selectedMonthDay = $state<string | null>(null)
  let overdueCollapsed = $state(false)

  function toggleOverdueCollapsed() {
    overdueCollapsed = !overdueCollapsed
  }

  // Shared top-layer reschedule popover
  let reschedulePopoverEl: HTMLDivElement | null = null
  let rescheduleTarget = $state<MemoItem | null>(null)
  let rescheduleCustomDate = $state("")
  let reschedulePos = $state({ top: 120, left: 120 })

  function attachReschedulePopover(el: HTMLDivElement) {
    reschedulePopoverEl = el
    return () => {
      if (reschedulePopoverEl === el) reschedulePopoverEl = null
    }
  }

  // Copy feedback fallback
  let localCopiedId = $state<string | null>(null)
  let localCopyTimer: ReturnType<typeof setTimeout> | undefined

  // Deferred task completion with 10s undo countdown before hiding
  const pendingDoneTasks = new SvelteMap<string, PendingDoneState>()
  let pendingDoneTimer: ReturnType<typeof setInterval> | undefined

  function stopPendingDoneTimerIfEmpty() {
    if (pendingDoneTasks.size === 0 && pendingDoneTimer !== undefined) {
      clearInterval(pendingDoneTimer)
      pendingDoneTimer = undefined
    }
  }

  function ensurePendingDoneTimer() {
    if (pendingDoneTimer !== undefined) return
    pendingDoneTimer = setInterval(() => {
      tickPendingDoneTasks()
    }, 200)
  }

  async function commitPendingDone(memoId: string) {
    const latestMemo = memos.find((m) => m.id === memoId)
    if (!latestMemo) {
      pendingDoneTasks.delete(memoId)
      stopPendingDoneTimerIfEmpty()
      return
    }
    const latestSummary = resolveMemoTaskSummary(latestMemo)
    if (latestSummary.isCompleted) {
      pendingDoneTasks.delete(memoId)
      stopPendingDoneTimerIfEmpty()
      return
    }
    try {
      await onToggleTaskComplete(latestMemo, true)
    } finally {
      pendingDoneTasks.delete(memoId)
      stopPendingDoneTimerIfEmpty()
    }
  }

  function tickPendingDoneTasks(now: number = Date.now()) {
    for (const [memoId, entry] of Array.from(pendingDoneTasks.entries())) {
      if (entry.isCommitting) continue
      const nextRemaining = getPendingDoneRemainingSeconds(entry.expiresAt, now)
      if (now >= entry.hideAt) {
        pendingDoneTasks.set(memoId, {
          ...entry,
          remainingSeconds: 0,
          isHiding: true,
          isCommitting: true,
        })
        void commitPendingDone(memoId)
      } else if (nextRemaining === 0 && !entry.isHiding) {
        pendingDoneTasks.set(memoId, {
          ...entry,
          remainingSeconds: 0,
          isHiding: true,
        })
      } else if (nextRemaining !== entry.remainingSeconds) {
        pendingDoneTasks.set(memoId, {
          ...entry,
          remainingSeconds: nextRemaining,
        })
      }
    }
    stopPendingDoneTimerIfEmpty()
  }

  function startPendingDone(memo: MemoItem) {
    const timings = createPendingDoneTimings(Date.now())
    pendingDoneTasks.set(memo.id, {
      memoId: memo.id,
      ...timings,
      remainingSeconds: TASK_COMPLETE_GRACE_SECONDS,
      isHiding: false,
      isCommitting: false,
    })
    ensurePendingDoneTimer()
  }

  function cancelPendingDone(memoId: string) {
    const entry = pendingDoneTasks.get(memoId)
    if (!entry || entry.isCommitting) return
    pendingDoneTasks.delete(memoId)
    stopPendingDoneTimerIfEmpty()
  }

  function flushAllPendingDone() {
    for (const [memoId, entry] of Array.from(pendingDoneTasks.entries())) {
      if (!entry.isCommitting) {
        pendingDoneTasks.set(memoId, { ...entry, isCommitting: true })
        void commitPendingDone(memoId)
      }
    }
  }

  function handleCompleteToggleClick(memo: MemoItem, summary: MemoTaskSummary) {
    if (pendingDoneTasks.has(memo.id)) {
      cancelPendingDone(memo.id)
      return
    }
    if (summary.isCompleted) {
      void onToggleTaskComplete(memo, false)
      return
    }
    startPendingDone(memo)
  }

  function handleScopeSelect(nextScope: TaskScope) {
    if (nextScope === "completed") {
      flushAllPendingDone()
    }
    onScopeChange(nextScope)
  }

  $effect(() => {
    const currentEnriched = enrichedAll
    const currentScope = scope
    untrack(() => {
      if (pendingDoneTasks.size === 0) return
      const byId = new Map(currentEnriched.map((item) => [item.memo.id, item]))
      for (const [memoId, entry] of Array.from(pendingDoneTasks.entries())) {
        if (entry.isCommitting) continue
        const found = byId.get(memoId)
        if (!found || found.summary.isCompleted) {
          pendingDoneTasks.delete(memoId)
        } else if (currentScope === "completed") {
          pendingDoneTasks.set(memoId, { ...entry, isCommitting: true })
          void commitPendingDone(memoId)
        }
      }
      stopPendingDoneTimerIfEmpty()
    })
  })

  onDestroy(() => {
    if (localCopyTimer) clearTimeout(localCopyTimer)
    if (pendingDoneTimer !== undefined) {
      clearInterval(pendingDoneTimer)
      pendingDoneTimer = undefined
    }
    flushAllPendingDone()
  })

  const todayKey = $derived(formatDateKey(new Date()))
  const tomorrowKey = $derived(addDaysToDateKey(todayKey, 1))
  const activeMonthKey = $derived(
    `${monthViewYear}-${String(monthViewZero + 1).padStart(2, "0")}`,
  )
  const monthTitle = $derived.by(() =>
    new Date(monthViewYear, monthViewZero, 1).toLocaleDateString("en-US", {
      month: "long",
      year: "numeric",
    }),
  )

  const enrichedAll = $derived.by((): EnrichedTask[] => {
    const now = new Date()
    const list: EnrichedTask[] = []
    for (const memo of memos) {
      if (memo.isArchived) continue
      const summary = resolveMemoTaskSummary(memo, { now })
      if (!summary.isTask) continue
      const meta = (memo.metadata || {}) as { geo?: MemoGeoMeta } | null
      const geo = meta?.geo ?? null
      const geoDisplay = formatGeoDisplay(geo)
      const geoMapUrl = buildGeoMapUrl(geo)
      const customEntries = getCustomMetadataEntries(memo.metadata)
      list.push({
        memo,
        summary,
        contentAnalysis: analyzeTaskContent(memo.content),
        geo,
        geoDisplay,
        geoMapUrl,
        customEntries,
      })
    }
    return list
  })

  const filteredBase = $derived.by(() =>
    enrichedAll.filter((item) => {
      if (priorityFilter && item.summary.priority !== priorityFilter) return false
      if (onlyWithGeo && !item.geoDisplay) return false
      return true
    }),
  )

  const scopeCounts = $derived.by(() => {
    const now = new Date()
    let agenda = 0
    let today = 0
    let week = 0
    let month = 0
    let completed = 0
    let all = 0

    for (const item of filteredBase) {
      all++
      if (item.summary.isCompleted) {
        completed++
        continue
      }
      agenda++
      if (matchesTaskScope(item.summary, "today", { now })) today++
      if (matchesTaskScope(item.summary, "week", { now })) week++
      if (matchesTaskScope(item.summary, "month", { now, monthKey: activeMonthKey })) month++
    }
    return { agenda, today, week, month, completed, all }
  })

  const scopedItems = $derived.by(() => {
    const now = new Date()
    const matching = filteredBase.filter((item) =>
      matchesTaskScope(item.summary, scope, { now, monthKey: activeMonthKey }),
    )
    const sorted = [...matching]
    if (sortMode === "newest") {
      sorted.sort((a, b) => {
        const ta = new Date(a.memo.createdAt).getTime()
        const tb = new Date(b.memo.createdAt).getTime()
        return tb - ta || a.memo.id.localeCompare(b.memo.id)
      })
    } else {
      sorted.sort((a, b) =>
        compareTaskMemos(a.memo, b.memo, {
          now,
          mode:
            scope === "completed"
              ? "completed"
              : sortMode === "priority"
                ? "priority"
                : "agenda",
        }),
      )
    }
    return sorted
  })

  interface TaskSectionGroup {
    id: string
    title: string
    icon: string
    tone?: "danger" | "accent" | "muted"
    items: EnrichedTask[]
    emptyHint?: string
  }

  const agendaSections = $derived.by((): TaskSectionGroup[] => {
    const buckets: Record<TaskAgendaBucket, EnrichedTask[]> = {
      overdue: [],
      today: [],
      week: [],
      month: [],
      upcoming: [],
      unscheduled: [],
      completed: [],
    }
    for (const item of scopedItems) {
      buckets[item.summary.bucket].push(item)
    }

    if (scope === "today") {
      const sections: TaskSectionGroup[] = []
      if (buckets.overdue.length > 0) {
        sections.push({
          id: "overdue",
          title: "Overdue",
          icon: "🔥",
          tone: "danger",
          items: buckets.overdue,
        })
      }
      sections.push({
        id: "today",
        title: "Today",
        icon: "☀️",
        tone: "accent",
        items: buckets.today,
        emptyHint: "Nothing else due today.",
      })
      return sections
    }

    if (scope === "agenda") {
      const groups: TaskSectionGroup[] = [
        { id: "overdue", title: "Overdue", icon: "🔥", tone: "danger", items: buckets.overdue },
        { id: "today", title: "Today", icon: "☀️", tone: "accent", items: buckets.today },
        { id: "week", title: "Next 7 Days", icon: "📆", items: buckets.week },
        { id: "month", title: "Later This Month", icon: "🗓️", items: buckets.month },
        { id: "upcoming", title: "Upcoming", icon: "🔭", items: buckets.upcoming },
        {
          id: "unscheduled",
          title: "No Due Date",
          icon: "📥",
          tone: "muted",
          items: buckets.unscheduled,
        },
      ]
      return groups.filter((section) => section.items.length > 0)
    }

    return []
  })

  interface WeekDayGroup {
    dateKey: string
    label: string
    isToday: boolean
    items: EnrichedTask[]
  }

  const weekViewData = $derived.by(() => {
    const overdue: EnrichedTask[] = []
    const days: WeekDayGroup[] = []
    const byDate: Record<string, EnrichedTask[]> = {}

    for (let offset = 0; offset < 7; offset++) {
      const key = addDaysToDateKey(todayKey, offset)
      const [y, m, d] = key.split("-").map(Number)
      const dateObj = new Date(Date.UTC(y, m - 1, d))
      const label =
        offset === 0
          ? "Today"
          : offset === 1
            ? "Tomorrow"
            : dateObj.toLocaleDateString("en-US", {
                timeZone: "UTC",
                weekday: "short",
                month: "short",
                day: "numeric",
              })
      const bucket: EnrichedTask[] = []
      byDate[key] = bucket
      days.push({ dateKey: key, label, isToday: offset === 0, items: bucket })
    }

    for (const item of scopedItems) {
      if (item.summary.isOverdue) {
        overdue.push(item)
        continue
      }
      const key = item.summary.targetDateKey
      if (key && byDate[key]) {
        byDate[key].push(item)
      }
    }

    return { overdue, days }
  })

  interface MonthCalendarCell {
    day: number
    dateKey: string
    isCurrentMonth: boolean
    isToday: boolean
    items: EnrichedTask[]
  }

  const monthViewData = $derived.by(() => {
    const overdue: EnrichedTask[] = []
    const byDate: Record<string, EnrichedTask[]> = {}

    for (const item of filteredBase) {
      if (item.summary.isCompleted) continue
      if (item.summary.isOverdue) {
        overdue.push(item)
      }
      const key = item.summary.targetDateKey
      if (key) {
        if (!byDate[key]) byDate[key] = []
        byDate[key].push(item)
      }
    }

    const firstWeekday = new Date(monthViewYear, monthViewZero, 1).getDay()
    const daysInMonth = new Date(monthViewYear, monthViewZero + 1, 0).getDate()
    const daysInPrev = new Date(monthViewYear, monthViewZero, 0).getDate()
    const cells: MonthCalendarCell[] = []

    const pushCell = (y: number, mZero: number, d: number, isCurrentMonth: boolean) => {
      const dateKey = `${y}-${String(mZero + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`
      cells.push({
        day: d,
        dateKey,
        isCurrentMonth,
        isToday: dateKey === todayKey,
        items: byDate[dateKey] ?? [],
      })
    }

    for (let i = firstWeekday - 1; i >= 0; i--) {
      const prevM = monthViewZero === 0 ? 11 : monthViewZero - 1
      const prevY = monthViewZero === 0 ? monthViewYear - 1 : monthViewYear
      pushCell(prevY, prevM, daysInPrev - i, false)
    }
    for (let d = 1; d <= daysInMonth; d++) {
      pushCell(monthViewYear, monthViewZero, d, true)
    }
    const trailing = (7 - (cells.length % 7)) % 7
    for (let d = 1; d <= trailing; d++) {
      const nextM = monthViewZero === 11 ? 0 : monthViewZero + 1
      const nextY = monthViewZero === 11 ? monthViewYear + 1 : monthViewYear
      pushCell(nextY, nextM, d, false)
    }

    const weekRows = Math.max(1, Math.ceil(cells.length / 7))
    const selectedDayItems = selectedMonthDay ? (byDate[selectedMonthDay] ?? []) : []

    return { overdue, cells, weekRows, selectedDayItems }
  })

  function handleTaskCardClick(e: MouseEvent, memo: MemoItem) {
    if (e.defaultPrevented) return
    const target = e.target as HTMLElement | null
    if (
      !target ||
      window.matchMedia("(max-width: 679px)").matches ||
      target.closest(
        "button, a, input, textarea, select, summary, pre, label, .copy-code-btn, .code-block-wrapper, .task-checkbox",
      )
    ) {
      return
    }
    const selection = window.getSelection()?.toString().trim()
    if (selection) return
    if (window.matchMedia("(hover: hover) and (pointer: fine)").matches) {
      onViewMemo(memo)
    }
  }

  async function handleCopy(memo: MemoItem) {
    if (onCopyMemo) {
      await onCopyMemo(memo)
      return
    }
    const ok = await copyToClipboard(memo.content)
    if (ok) {
      localCopiedId = memo.id
      toast.success("Copied note content!")
      if (localCopyTimer) clearTimeout(localCopyTimer)
      localCopyTimer = setTimeout(() => {
        localCopiedId = null
        localCopyTimer = undefined
      }, 2000)
    }
  }

  async function openReschedulePopover(e: MouseEvent, memo: MemoItem, summary: MemoTaskSummary) {
    e.stopPropagation()
    const trigger = e.currentTarget as HTMLElement
    const rect = trigger.getBoundingClientRect()
    rescheduleTarget = memo
    rescheduleCustomDate = summary.dueDateKey ?? summary.scheduledDateKey ?? todayKey
    const vw = typeof window !== "undefined" ? window.innerWidth : 1024
    const vh = typeof window !== "undefined" ? window.innerHeight : 768
    const popWidth = 240
    const popHeight = 225
    const left = Math.max(12, Math.min(rect.left, vw - popWidth - 12))
    const top =
      rect.bottom + popHeight + 12 <= vh
        ? rect.bottom + 6
        : Math.max(12, rect.top - popHeight - 6)
    reschedulePos = { top, left }

    await tick()
    if (reschedulePopoverEl && typeof reschedulePopoverEl.showPopover === "function") {
      try {
        if (!reschedulePopoverEl.matches(":popover-open")) {
          reschedulePopoverEl.showPopover()
        }
      } catch {
        // Ignore if already open
      }
    }
  }

  function closeReschedulePopover() {
    if (reschedulePopoverEl && typeof reschedulePopoverEl.hidePopover === "function") {
      try {
        if (reschedulePopoverEl.matches(":popover-open")) {
          reschedulePopoverEl.hidePopover()
        }
      } catch {
        // Ignore
      }
    }
    rescheduleTarget = null
  }

  async function applyReschedule(dueAt: string | null) {
    const target = rescheduleTarget
    closeReschedulePopover()
    if (!target) return
    await onUpdateTaskMeta(target, {
      enabled: true,
      dueAt,
      dueHasTime: false,
    })
  }

  function prevMonth() {
    if (monthViewZero === 0) {
      monthViewYear -= 1
      monthViewZero = 11
    } else {
      monthViewZero -= 1
    }
  }

  function nextMonth() {
    if (monthViewZero === 11) {
      monthViewYear += 1
      monthViewZero = 0
    } else {
      monthViewZero += 1
    }
  }

  function goCurrentMonth() {
    const now = new Date()
    monthViewYear = now.getFullYear()
    monthViewZero = now.getMonth()
  }

  const SCOPE_TABS: Array<{ id: TaskScope; label: string; icon: string }> = [
    { id: "agenda", label: "Agenda", icon: "🧭" },
    { id: "today", label: "Today", icon: "☀️" },
    { id: "week", label: "This Week", icon: "📆" },
    { id: "month", label: "This Month", icon: "🗓️" },
    { id: "completed", label: "Completed", icon: "✅" },
    { id: "all", label: "All", icon: "📋" },
  ]

  const SCOPE_SELECT_ITEMS = SCOPE_TABS.map((tab) => ({
    value: tab.id,
    label: tab.label,
  }))

  const activeScopeTab = $derived(
    SCOPE_TABS.find((tab) => tab.id === scope) ?? SCOPE_TABS[0],
  )

  const activeConfigCount = $derived(
    (priorityFilter ? 1 : 0) +
      (onlyWithGeo ? 1 : 0) +
      (!smartView ? 1 : 0) +
      (scope !== "completed" && sortMode !== "agenda" ? 1 : 0),
  )

  function resetMobileTaskControls() {
    onPriorityFilterChange(null)
    onlyWithGeo = false
    smartView = true
    sortMode = "agenda"
  }
</script>

{#snippet taskCard(item: EnrichedTask)}
  {@const memo = item.memo}
  {@const summary = item.summary}
  {@const dueLabel = formatDueBadgeLabel(summary)}
  {@const isCopied = copiedContentNoteId === memo.id || localCopiedId === memo.id}
  {@const isSmartCollapsed = smartView && item.contentAnalysis.hasCheckboxes}
  {@const hasHiddenNonCheckbox = isSmartCollapsed && item.contentAnalysis.hasNonCheckboxContent}
  {@const isTaskOverflowing = overflowingTaskIds.has(memo.id)}
  {@const showFullTaskBtn = hasHiddenNonCheckbox || isTaskOverflowing}
  {@const pendingDone = pendingDoneTasks.get(memo.id)}
  {@const isPendingDone = Boolean(pendingDone)}
  {@const isVisuallyDone = summary.isCompleted || isPendingDone}
  <!-- svelte-ignore a11y_click_events_have_key_events -->
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
  <article
    class={[
      "task-card",
      {
        completed: isVisuallyDone,
        "pending-done": isPendingDone,
        "is-hiding": Boolean(pendingDone?.isHiding),
        overdue: !isVisuallyDone && summary.isOverdue,
        pinned: memo.isPinned,
      },
    ]}
    data-pending-done={isPendingDone ? "true" : undefined}
    style:--pending-done-duration={`${TASK_COMPLETE_GRACE_MS}ms`}
    onclick={(e) => handleTaskCardClick(e, memo)}
  >
    <div class="task-card-main">
      <div class="task-card-body">
        <div class="task-meta-top">
          {#if memo.isPinned}
            <span class="task-badge pin-badge" title="Pinned">📌</span>
          {/if}

          {#if dueLabel}
            <button
              type="button"
              class={[
                "task-badge due-badge",
                {
                  "is-overdue": summary.isOverdue,
                  "is-today": summary.bucket === "today",
                },
              ]}
              title="Click to reschedule"
              onclick={(e) => void openReschedulePopover(e, memo, summary)}
            >
              <span aria-hidden="true">{summary.isOverdue ? "🔥" : "📅"}</span>
              <span>{summary.isOverdue ? `Overdue · ${dueLabel}` : dueLabel}</span>
            </button>
          {/if}

          {#if summary.priority}
            <span class="task-badge prio-badge prio-{summary.priority}">
              {TASK_PRIORITY_ICONS[summary.priority]} {TASK_PRIORITY_LABELS[summary.priority]}
            </span>
          {/if}

          {#if summary.status === "in_progress" || summary.status === "cancelled"}
            <span class="task-badge status-badge status-{summary.status}">
              {TASK_STATUS_ICONS[summary.status]} {TASK_STATUS_LABELS[summary.status]}
            </span>
          {/if}

          {#if item.geoDisplay}
            {#if item.geoMapUrl}
              <a
                href={item.geoMapUrl}
                target="_blank"
                rel="noopener noreferrer"
                class="task-badge geo-badge"
                title="Open location on map"
              >
                📍 {item.geoDisplay}
              </a>
            {:else}
              <span class="task-badge geo-badge">📍 {item.geoDisplay}</span>
            {/if}
          {/if}

          {#if memo.space}
            <span class="task-badge space-badge">📁 {memo.space}</span>
          {/if}

          {#if (memoPeopleMap[memo.id]?.length ?? 0) > 0}
            {#each memoPeopleMap[memo.id] ?? [] as linkedPerson (linkedPerson.id)}
              <button
                type="button"
                class="task-badge task-person-badge"
                title="Open {linkedPerson.name} in sidebar"
                onclick={(e) => {
                  e.stopPropagation()
                  onOpenPerson?.(linkedPerson.id)
                }}
              >
                👤 {linkedPerson.name}
              </button>
            {/each}
          {/if}

          {#if pendingDone}
            <div class="task-pending-inline" role="status">
              <div class="task-pending-pill">
                <span class="task-pending-icon" aria-hidden="true">
                  <svg
                    width="11"
                    height="11"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="2.8"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                  >
                    <path d="M20 6 9 17l-5-5" />
                  </svg>
                </span>
                <span class="task-pending-label">Done</span>
                <span class="task-pending-sep" aria-hidden="true">·</span>
                <span class="task-pending-countdown" aria-hidden="true">
                  {scope === "all" ? "Saving" : "Hiding"} in
                  <strong>{pendingDone.remainingSeconds}s</strong>
                </span>
                <span class="sr-only">
                  Task marked done. {scope === "all" ? "Saving" : "Hiding"} in {TASK_COMPLETE_GRACE_SECONDS} seconds. Activate Cancel to undo.
                </span>
                <span class="task-pending-progress" aria-hidden="true"></span>
              </div>
              <button
                type="button"
                class="task-pending-cancel-btn"
                disabled={pendingDone.isCommitting}
                aria-label="Cancel marking task as done"
                onclick={(e) => {
                  e.stopPropagation()
                  cancelPendingDone(memo.id)
                }}
              >
                Cancel
              </button>
            </div>
          {:else}
            {#if summary.checklistTotal > 0}
              {@const isChecklistComplete = summary.checklistCompleted >= summary.checklistTotal}
              {@const checklistPct = Math.round(
                (summary.checklistCompleted / summary.checklistTotal) * 100,
              )}
              <div
                class={[
                  "task-checklist-progress",
                  { "is-complete": isChecklistComplete },
                ]}
                role="progressbar"
                aria-label="Inline checklist progress"
                aria-valuenow={summary.checklistCompleted}
                aria-valuemin={0}
                aria-valuemax={summary.checklistTotal}
                title={`Checklist: ${summary.checklistCompleted}/${summary.checklistTotal} completed`}
              >
                {#if summary.checklistTotal <= 20}
                  <div class="task-checklist-segments" aria-hidden="true">
                    {#each Array(summary.checklistTotal) as _, segmentIndex (segmentIndex)}
                      <span
                        class={[
                          "task-checklist-segment",
                          { "is-filled": segmentIndex < summary.checklistCompleted },
                        ]}
                      ></span>
                    {/each}
                  </div>
                {:else}
                  <div class="task-checklist-track" aria-hidden="true">
                    <span
                      class="task-checklist-track-fill"
                      style:width={`${checklistPct}%`}
                    ></span>
                  </div>
                {/if}
                <span class="task-checklist-progress-text">
                  {summary.checklistCompleted}/{summary.checklistTotal}
                </span>
              </div>
            {/if}

            <button
              type="button"
              class={["task-complete-toggle", { checked: isVisuallyDone }]}
              aria-pressed={isVisuallyDone}
              aria-label={summary.isCompleted ? "Reopen task" : "Mark task complete"}
              title={summary.isCompleted ? "Reopen task" : "Mark task complete"}
              onclick={(e) => {
                e.stopPropagation()
                handleCompleteToggleClick(memo, summary)
              }}
            >
              <span class="task-complete-circle" aria-hidden="true">
                {#if isVisuallyDone}
                  <svg
                    width="11"
                    height="11"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="3"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                  >
                    <path d="M20 6 9 17l-5-5" />
                  </svg>
                {/if}
              </span>
              <span class="task-complete-label">
                {summary.isCompleted ? "Done" : "Complete"}
              </span>
            </button>
          {/if}
        </div>

        <div
          class="task-card-content-clip"
          data-overflowing={isTaskOverflowing ? "true" : undefined}
          {@attach observeTaskCardOverflow(memo.id)}
        >
          <!-- svelte-ignore a11y_click_events_have_key_events -->
          <!-- svelte-ignore a11y_no_static_element_interactions -->
          <div
            class={["task-card-content memo-html-content", { "smart-tasks-only": isSmartCollapsed }]}
            data-memo-id={memo.id}
            {@attach taskReorderAttachment}
            onclick={(e) => onContentClick?.(e, memo)}
          >
            {@html renderMemoHtml(memo.content)}
          </div>
        </div>

        {#if item.customEntries.length > 0}
          <div class="task-custom-strip">
            {#each item.customEntries as prop (prop.key)}
              <span class="task-custom-pill">
                <span class="prop-k">{prop.key}:</span>
                <span class="prop-v">{String(prop.value)}</span>
              </span>
            {/each}
          </div>
        {/if}
      </div>

    </div>
    <div class="task-full-row">
      <div class="task-card-actions task-card-actions--footer">
        <button
          type="button"
          class="task-icon-btn"
          title="Schedule / Due date"
          aria-label="Schedule due date"
          onclick={(e) => void openReschedulePopover(e, memo, summary)}
        >
          <span class="task-icon-btn-glyph" aria-hidden="true">📅</span>
          <span class="task-icon-btn-label">Schedule</span>
        </button>
        <button
          type="button"
          class={["task-icon-btn", { copied: isCopied }]}
          title={isCopied ? "Copied!" : "Copy note"}
          aria-label={isCopied ? "Copied" : "Copy note"}
          onclick={() => void handleCopy(memo)}
        >
          <span class="task-icon-btn-glyph" aria-hidden="true">{isCopied ? "✓" : "📋"}</span>
          <span class="task-icon-btn-label">{isCopied ? "Copied!" : "Copy"}</span>
        </button>
        {#if !showFullTaskBtn}
          <button
            type="button"
            class="task-icon-btn"
            title="Open in drawer"
            aria-label="Open note in drawer"
            onclick={() => onViewMemo(memo)}
          >
            <span class="task-icon-btn-glyph" aria-hidden="true">↗</span>
            <span class="task-icon-btn-label">Open</span>
          </button>
        {/if}
        <button
          type="button"
          class="task-icon-btn"
          title="Edit note & metadata"
          aria-label="Edit note and metadata"
          onclick={() => onEditMemo(memo)}
        >
          <span class="task-icon-btn-glyph" aria-hidden="true">✏️</span>
          <span class="task-icon-btn-label">Edit</span>
        </button>
        {#if onDeleteMemo}
          <button
            type="button"
            class="task-icon-btn danger"
            title="Delete task"
            aria-label="Delete task"
            onclick={() => onDeleteMemo(memo)}
          >
            <span class="task-icon-btn-glyph" aria-hidden="true">🗑️</span>
            <span class="task-icon-btn-label">Delete</span>
          </button>
        {/if}
      </div>
      {#if showFullTaskBtn}
        <button
          type="button"
          class="task-full-btn"
          title="View full task in drawer"
          aria-label="View full task"
          onclick={(e) => {
            e.stopPropagation()
            onViewMemo(memo)
          }}
        >
          <span>View full task</span>
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2.1"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <polyline points="15 3 21 3 21 9"></polyline>
            <polyline points="9 21 3 21 3 15"></polyline>
            <line x1="21" y1="3" x2="14" y2="10"></line>
            <line x1="3" y1="21" x2="10" y2="14"></line>
          </svg>
        </button>
      {/if}
    </div>
  </article>
{/snippet}

{#snippet taskList(items: EnrichedTask[])}
  {#if effectiveColumnCount <= 1}
    <VirtualWindow
      {items}
      getKey={(item) => item.memo.id}
      layout="list"
      estimateSize={180}
      gap={10}
      class="tasks-list"
    >
      {#snippet item(task)}
        {@render taskCard(task)}
      {/snippet}
    </VirtualWindow>
  {:else}
    <VirtualWindow
      {items}
      getKey={(item) => item.memo.id}
      layout="masonry"
      columnCount={effectiveColumnCount}
      estimateSize={180}
      gap={12}
      class="tasks-masonry-grid"
      columnClass="tasks-masonry-col"
    >
      {#snippet item(task)}
        {@render taskCard(task)}
      {/snippet}
    </VirtualWindow>
  {/if}
{/snippet}

<section class="tasks-view-shell" aria-label="Tasks and Agenda workspace">
  <header class="tasks-toolbar">
    <!-- Mobile single-row toolbar: Scope dropdown + Config popover -->
    <div class="tasks-mobile-toolbar">
      <div class="tasks-mobile-scope-wrap">
        <Select
          items={SCOPE_SELECT_ITEMS}
          value={scope}
          onValueChange={(next) => {
            if (next) handleScopeSelect(next as TaskScope)
          }}
        >
          <SelectLabel class="sr-only">Task agenda view</SelectLabel>
          <SelectTrigger class="tasks-scope-dropdown-trigger">
            <SelectValue>
              {#snippet children()}
                <span class="scope-dropdown-value">
                  <span class="tab-icon" aria-hidden="true">{activeScopeTab.icon}</span>
                  <span class="tab-label">{activeScopeTab.label}</span>
                  <span class="tab-count">{scopeCounts[activeScopeTab.id]}</span>
                </span>
              {/snippet}
            </SelectValue>
            <svg
              class="scope-dropdown-chevron"
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2.2"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <path d="m6 9 6 6 6-6" />
            </svg>
          </SelectTrigger>
          <SelectContent
            class="tasks-scope-dropdown-content"
            side="bottom"
            align="start"
            sideOffset={6}
            collisionPadding={12}
          >
            {#each SCOPE_TABS as tab (tab.id)}
              <SelectItem value={tab.id} label={tab.label} class="tasks-scope-dropdown-item">
                <span class="scope-dropdown-item-main">
                  <span class="tab-icon" aria-hidden="true">{tab.icon}</span>
                  <span class="tab-label">{tab.label}</span>
                </span>
                <span class="scope-dropdown-item-meta">
                  <span class="tab-count">{scopeCounts[tab.id]}</span>
                  <span class="scope-dropdown-check-slot" aria-hidden="true">
                    <SelectItemIndicator class="scope-dropdown-check">
                      <svg
                        width="14"
                        height="14"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        stroke-width="2.5"
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        aria-hidden="true"
                      >
                        <path d="M20 6 9 17l-5-5" />
                      </svg>
                    </SelectItemIndicator>
                  </span>
                </span>
              </SelectItem>
            {/each}
          </SelectContent>
        </Select>
      </div>

      <button
        type="button"
        class={["tasks-mobile-table-btn", { active: activeDisplayMode === "table" }]}
        aria-pressed={activeDisplayMode === "table"}
        aria-label={activeDisplayMode === "table" ? "Switch to Blocks view" : "Switch to Table view"}
        title={activeDisplayMode === "table" ? "Switch to Blocks view" : "Switch to Table view"}
        onclick={() => setDisplayMode(activeDisplayMode === "table" ? "blocks" : "table")}
      >
        {activeDisplayMode === "table" ? "🗂️" : "📊"}
      </button>

      <Popover>
        <PopoverTrigger
          class="tasks-config-trigger"
          data-has-active={activeConfigCount > 0 ? "true" : undefined}
          aria-label={activeConfigCount > 0
            ? `Task filters and sort (${activeConfigCount} active)`
            : "Task filters and sort"}
          title="Task filters and sort"
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <line x1="21" y1="4" x2="14" y2="4" />
            <line x1="10" y1="4" x2="3" y2="4" />
            <line x1="21" y1="12" x2="12" y2="12" />
            <line x1="8" y1="12" x2="3" y2="12" />
            <line x1="21" y1="20" x2="16" y2="20" />
            <line x1="12" y1="20" x2="3" y2="20" />
            <line x1="14" y1="2" x2="14" y2="6" />
            <line x1="8" y1="10" x2="8" y2="14" />
            <line x1="16" y1="18" x2="16" y2="22" />
          </svg>
          {#if activeConfigCount > 0}
            <span class="tasks-config-badge" aria-hidden="true">{activeConfigCount}</span>
          {/if}
        </PopoverTrigger>
        <PopoverContent
          class="tasks-config-popover"
          side="bottom"
          align="end"
          sideOffset={6}
          collisionPadding={12}
        >
          <div class="tasks-config-header">
            <PopoverTitle class="tasks-config-title">Filters &amp; Sort</PopoverTitle>
            <div class="tasks-config-header-actions">
              {#if activeConfigCount > 0}
                <button
                  type="button"
                  class="tasks-config-reset"
                  onclick={resetMobileTaskControls}
                >
                  Reset
                </button>
              {/if}
              <PopoverClose class="tasks-config-close" aria-label="Close filters and sort">
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2.2"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  aria-hidden="true"
                >
                  <path d="M18 6 6 18" />
                  <path d="m6 6 12 12" />
                </svg>
              </PopoverClose>
            </div>
          </div>

          <div class="tasks-config-section">
            <div class="tasks-config-label">Layout</div>
            <div class="tasks-config-chips" role="group" aria-label="Task display mode">
              <button
                type="button"
                class={["tasks-config-chip", { active: activeDisplayMode === "blocks" }]}
                aria-pressed={activeDisplayMode === "blocks"}
                onclick={() => setDisplayMode("blocks")}
              >
                🗂️ Blocks
              </button>
              <button
                type="button"
                class={["tasks-config-chip", { active: activeDisplayMode === "table" }]}
                aria-pressed={activeDisplayMode === "table"}
                onclick={() => setDisplayMode("table")}
              >
                📊 Table
              </button>
            </div>
          </div>

          <div class="tasks-config-section">
            <div class="tasks-config-label">View</div>
            <div class="tasks-config-chips">
              <button
                type="button"
                class={["tasks-config-chip", { active: smartView }]}
                aria-pressed={smartView}
                title="Smart view: hide non-checkbox content when checklists exist"
                onclick={() => (smartView = !smartView)}
              >
                ✨ Smart
              </button>
              <button
                type="button"
                class={["tasks-config-chip", { active: onlyWithGeo }]}
                aria-pressed={onlyWithGeo}
                title="Show only tasks with location metadata"
                onclick={() => (onlyWithGeo = !onlyWithGeo)}
              >
                📍 Geo
              </button>
            </div>
          </div>

          <div class="tasks-config-section">
            <div class="tasks-config-label">Priority</div>
            <div class="tasks-config-chips" role="group" aria-label="Filter by priority">
              <button
                type="button"
                class={["tasks-config-chip", { active: priorityFilter === null }]}
                aria-pressed={priorityFilter === null}
                onclick={() => onPriorityFilterChange(null)}
              >
                🚩 All
              </button>
              {#each (["urgent", "high", "medium", "low"] as TaskPriority[]) as prio (prio)}
                <button
                  type="button"
                  class={["tasks-config-chip", { active: priorityFilter === prio }]}
                  aria-pressed={priorityFilter === prio}
                  onclick={() => onPriorityFilterChange(priorityFilter === prio ? null : prio)}
                >
                  {TASK_PRIORITY_ICONS[prio]} {TASK_PRIORITY_LABELS[prio]}
                </button>
              {/each}
            </div>
          </div>

          {#if scope !== "completed"}
            <div class="tasks-config-section">
              <div class="tasks-config-label">Sort</div>
              <div class="tasks-config-chips" role="group" aria-label="Sort tasks">
                <button
                  type="button"
                  class={["tasks-config-chip", { active: sortMode === "agenda" }]}
                  aria-pressed={sortMode === "agenda"}
                  onclick={() => (sortMode = "agenda")}
                >
                  📅 Due Date
                </button>
                <button
                  type="button"
                  class={["tasks-config-chip", { active: sortMode === "priority" }]}
                  aria-pressed={sortMode === "priority"}
                  onclick={() => (sortMode = "priority")}
                >
                  ⚡ Priority
                </button>
                <button
                  type="button"
                  class={["tasks-config-chip", { active: sortMode === "newest" }]}
                  aria-pressed={sortMode === "newest"}
                  onclick={() => (sortMode = "newest")}
                >
                  🕒 Newest
                </button>
              </div>
            </div>
          {/if}
        </PopoverContent>
      </Popover>
    </div>

    <div class="tasks-scope-tablist" role="tablist" aria-label="Task agenda views">
      {#each SCOPE_TABS as tab (tab.id)}
        <button
          type="button"
          class="tasks-scope-tab"
          role="tab"
          aria-selected={scope === tab.id}
          onclick={() => handleScopeSelect(tab.id)}
        >
          <span class="tab-icon" aria-hidden="true">{tab.icon}</span>
          <span class="tab-label">{tab.label}</span>
          <span class="tab-count">{scopeCounts[tab.id]}</span>
        </button>
      {/each}
    </div>

    <div class="tasks-toolbar-controls">
      <div class="tasks-display-switch" role="group" aria-label="Task display mode">
        <button
          type="button"
          class={["tasks-display-btn", { active: activeDisplayMode === "blocks" }]}
          aria-pressed={activeDisplayMode === "blocks"}
          onclick={() => setDisplayMode("blocks")}
        >
          <span aria-hidden="true">🗂️</span>
          <span>Blocks</span>
        </button>
        <button
          type="button"
          class={["tasks-display-btn", { active: activeDisplayMode === "table" }]}
          aria-pressed={activeDisplayMode === "table"}
          onclick={() => setDisplayMode("table")}
        >
          <span aria-hidden="true">📊</span>
          <span>Table</span>
        </button>
      </div>

      {#if activeDisplayMode === "blocks"}
        <select
          class="tasks-select"
          aria-label="Filter by priority"
          value={priorityFilter ?? ""}
          onchange={(e) => {
            const val = (e.currentTarget as HTMLSelectElement).value as TaskPriority | ""
            onPriorityFilterChange(val || null)
          }}
        >
          <option value="">🚩 All Priorities</option>
          {#each (["urgent", "high", "medium", "low"] as TaskPriority[]) as prio (prio)}
            <option value={prio}>{TASK_PRIORITY_ICONS[prio]} {TASK_PRIORITY_LABELS[prio]}</option>
          {/each}
        </select>

        <button
          type="button"
          class={["tasks-geo-filter-btn", { active: smartView }]}
          aria-pressed={smartView}
          title="Smart view: hide non-checkbox content when checklists exist"
          onclick={() => (smartView = !smartView)}
        >
          ✨ Smart
        </button>

        <button
          type="button"
          class={["tasks-geo-filter-btn", { active: onlyWithGeo }]}
          aria-pressed={onlyWithGeo}
          title="Show only tasks with location metadata"
          onclick={() => (onlyWithGeo = !onlyWithGeo)}
        >
          📍 Geo
        </button>

        {#if scope !== "completed"}
          <select
            class="tasks-select"
            aria-label="Sort tasks"
            bind:value={sortMode}
          >
            <option value="agenda">📅 Sort: Due Date</option>
            <option value="priority">⚡ Sort: Priority</option>
            <option value="newest">🕒 Sort: Newest</option>
          </select>
        {/if}
      {/if}

      <button
        type="button"
        class="tasks-new-btn"
        onclick={() =>
          onNewTask({
            dueDate: scope === "today" || scope === "agenda" ? todayKey : undefined,
          })}
      >
        + New Task
      </button>
    </div>
  </header>

  <div
    class={[
      "tasks-content-area",
      { "month-blocks-mode": scope === "month" && activeDisplayMode === "blocks" },
    ]}
  >
    {#if isLoading && enrichedAll.length === 0}
      <div class="tasks-empty">Loading tasks...</div>
    {:else if activeDisplayMode === "table"}
      <NotesTasksTable
        items={scopedItems}
        {scope}
        {priorityFilter}
        {onlyWithGeo}
        {pendingDoneTasks}
        copiedId={copiedContentNoteId ?? localCopiedId}
        {onPriorityFilterChange}
        onOnlyWithGeoChange={(next) => (onlyWithGeo = next)}
        onToggleComplete={handleCompleteToggleClick}
        onCancelPendingDone={cancelPendingDone}
        onOpenReschedule={openReschedulePopover}
        {onUpdateTaskMeta}
        {onViewMemo}
        {onEditMemo}
        {onDeleteMemo}
        onCopyMemo={handleCopy}
        onNewTask={() =>
          onNewTask({
            dueDate: scope === "today" || scope === "agenda" ? todayKey : undefined,
          })}
      />
    {:else if scope === "month"}
      {#if monthViewData.overdue.length > 0}
        <div class="tasks-section">
          <button
            type="button"
            class="tasks-section-header danger tasks-section-toggle"
            aria-expanded={!overdueCollapsed}
            aria-controls="tasks-overdue-list"
            onclick={toggleOverdueCollapsed}
          >
            <span class="tasks-section-toggle-main">
              <span class={["tasks-section-chevron", { collapsed: overdueCollapsed }]} aria-hidden="true"></span>
              <span>🔥 Overdue ({monthViewData.overdue.length})</span>
            </span>
          </button>
          {#if !overdueCollapsed}
            <div id="tasks-overdue-list">
              {@render taskList(monthViewData.overdue)}
            </div>
          {/if}
        </div>
      {/if}

      <div class="tasks-month-shell">
        <div class="tasks-month-header">
          <div class="tasks-month-title-wrap">
            <h2 class="tasks-month-title">{monthTitle}</h2>
            <span class="tasks-month-count">
              {scopeCounts.month} scheduled
            </span>
          </div>
          <div class="tasks-month-nav">
            <button type="button" class="tasks-nav-btn" aria-label="Previous month" onclick={prevMonth}>
              ‹
            </button>
            <button type="button" class="tasks-nav-btn" aria-label="Next month" onclick={nextMonth}>
              ›
            </button>
            <button type="button" class="tasks-today-btn" onclick={goCurrentMonth}>
              Today
            </button>
          </div>
        </div>

        <div class="tasks-month-weekdays" aria-hidden="true">
          <span>SUN</span><span>MON</span><span>TUE</span><span>WED</span><span>THU</span><span>FRI</span><span>SAT</span>
        </div>

        <div class="tasks-month-grid" style:--month-rows={monthViewData.weekRows}>
          {#each monthViewData.cells as cell, idx (cell.dateKey)}
            <div
              class={[
                "tasks-month-cell",
                {
                  "other-month": !cell.isCurrentMonth,
                  today: cell.isToday,
                  selected: selectedMonthDay === cell.dateKey,
                  "last-row": idx >= monthViewData.cells.length - 7,
                },
              ]}
            >
              <div class="month-cell-top">
                <button
                  type="button"
                  class={["month-day-btn", { "today-pill": cell.isToday }]}
                  onclick={() =>
                    (selectedMonthDay = selectedMonthDay === cell.dateKey ? null : cell.dateKey)}
                >
                  {cell.day}
                </button>
                <button
                  type="button"
                  class="month-add-btn"
                  title="Add task on {cell.dateKey}"
                  aria-label="Add task on {cell.dateKey}"
                  onclick={() => onNewTask({ dueDate: cell.dateKey })}
                >
                  +
                </button>
              </div>
              <div class="month-cell-items">
                {#each cell.items.slice(0, 3) as item (item.memo.id)}
                  <button
                    type="button"
                    class={[
                      "month-task-chip",
                      {
                        "prio-urgent": item.summary.priority === "urgent",
                        "prio-high": item.summary.priority === "high",
                      },
                    ]}
                    onclick={() => onViewMemo(item.memo)}
                  >
                    {item.memo.content.split("\n")[0]?.replace(/^[-*+\s\[\]xX#]+/, "").trim() || "Task"}
                  </button>
                {/each}
                {#if cell.items.length > 3}
                  <button
                    type="button"
                    class="month-more-btn"
                    onclick={() => (selectedMonthDay = cell.dateKey)}
                  >
                    +{cell.items.length - 3} more
                  </button>
                {/if}
              </div>
            </div>
          {/each}
        </div>
      </div>

      {#if selectedMonthDay}
        <div class="tasks-section">
          <div class="tasks-section-header accent">
            <span>📅 Tasks on {selectedMonthDay} ({monthViewData.selectedDayItems.length})</span>
            <button
              type="button"
              class="tasks-inline-cta"
              onclick={() => {
                if (selectedMonthDay) onNewTask({ dueDate: selectedMonthDay })
              }}
            >
              + Add on {selectedMonthDay}
            </button>
          </div>
          {#if monthViewData.selectedDayItems.length === 0}
            <div class="tasks-empty small">No tasks scheduled for {selectedMonthDay}.</div>
          {:else}
            {@render taskList(monthViewData.selectedDayItems)}
          {/if}
        </div>
      {/if}
    {:else if scope === "week"}
      {#if weekViewData.overdue.length > 0}
        <div class="tasks-section">
          <button
            type="button"
            class="tasks-section-header danger tasks-section-toggle"
            aria-expanded={!overdueCollapsed}
            aria-controls="tasks-overdue-list"
            onclick={toggleOverdueCollapsed}
          >
            <span class="tasks-section-toggle-main">
              <span class={["tasks-section-chevron", { collapsed: overdueCollapsed }]} aria-hidden="true"></span>
              <span>🔥 Overdue ({weekViewData.overdue.length})</span>
            </span>
          </button>
          {#if !overdueCollapsed}
            <div id="tasks-overdue-list">
              {@render taskList(weekViewData.overdue)}
            </div>
          {/if}
        </div>
      {/if}

      <div
        class="tasks-week-grid"
        data-layout={layoutMode}
        style:--tasks-week-cols={effectiveColumnCount}
      >
        {#each weekViewData.days as day (day.dateKey)}
          <div class={["week-day-col", { "is-today": day.isToday }]}>
            <div class="week-day-header">
              <div class="week-day-title">
                <span>{day.label}</span>
                <span class="week-day-date">{day.dateKey}</span>
              </div>
              <button
                type="button"
                class="week-day-add"
                title="Add task on {day.dateKey}"
                aria-label="Add task on {day.dateKey}"
                onclick={() => onNewTask({ dueDate: day.dateKey })}
              >
                +
              </button>
            </div>
            <div class="week-day-list">
              {#if day.items.length === 0}
                <div class="week-day-empty">No tasks</div>
              {:else}
                <VirtualWindow
                  items={day.items}
                  getKey={(item) => item.memo.id}
                  layout="list"
                  estimateSize={160}
                  gap={8}
                >
                  {#snippet item(task)}
                    {@render taskCard(task)}
                  {/snippet}
                </VirtualWindow>
              {/if}
            </div>
          </div>
        {/each}
      </div>
    {:else if scope === "agenda" || scope === "today"}
      {#if agendaSections.length === 0 || (scope === "today" && scopedItems.length === 0)}
        <div class="tasks-empty">
          <p>
            {scope === "today"
              ? "All clear for today! Click + New Task or schedule one from your notes."
              : "No active tasks yet. Create a task or add `- [ ]` checklists to any note."}
          </p>
          <button
            type="button"
            class="tasks-empty-cta"
            onclick={() => onNewTask({ dueDate: todayKey })}
          >
            + Create First Task
          </button>
        </div>
      {:else}
        <div class="tasks-sections-stack">
          {#each agendaSections as section (section.id)}
            <div class="tasks-section">
              {#if section.id === "overdue"}
                <button
                  type="button"
                  class="tasks-section-header danger tasks-section-toggle"
                  aria-expanded={!overdueCollapsed}
                  aria-controls="tasks-overdue-list"
                  onclick={toggleOverdueCollapsed}
                >
                  <span class="tasks-section-toggle-main">
                    <span class={["tasks-section-chevron", { collapsed: overdueCollapsed }]} aria-hidden="true"></span>
                    <span aria-hidden="true">{section.icon}</span>
                    {section.title}
                  </span>
                  <span class="section-count">{section.items.length}</span>
                </button>
              {:else}
                <div class="tasks-section-header {section.tone ?? ''}">
                  <span>
                    <span aria-hidden="true">{section.icon}</span>
                    {section.title}
                  </span>
                  <span class="section-count">{section.items.length}</span>
                </div>
              {/if}
              {#if section.id !== "overdue" || !overdueCollapsed}
                {#if section.items.length === 0 && section.emptyHint}
                  <div class="tasks-empty small">{section.emptyHint}</div>
                {:else if section.id === "overdue"}
                  <div id="tasks-overdue-list">
                    {@render taskList(section.items)}
                  </div>
                {:else}
                  {@render taskList(section.items)}
                {/if}
              {/if}
            </div>
          {/each}
        </div>
      {/if}
    {:else}
      {#if scopedItems.length === 0}
        <div class="tasks-empty">
          {scope === "completed"
            ? "No completed tasks matching the current filters."
            : "No tasks match the current filters."}
        </div>
      {:else}
        {@render taskList(scopedItems)}
      {/if}
    {/if}
  </div>
</section>

<div
  {@attach attachReschedulePopover}
  popover="auto"
  class="reschedule-popover"
  style:top="{reschedulePos.top}px"
  style:left="{reschedulePos.left}px"
  aria-label="Reschedule task"
  ontoggle={(e) => {
    if ((e as ToggleEvent).newState === "closed") {
      rescheduleTarget = null
    }
  }}
>
  <div class="resched-header">Schedule Due Date</div>
  <div class="resched-actions">
    <button type="button" class="resched-opt" onclick={() => void applyReschedule(todayKey)}>
      ☀️ Today
    </button>
    <button type="button" class="resched-opt" onclick={() => void applyReschedule(tomorrowKey)}>
      🌤️ Tomorrow
    </button>
    <button
      type="button"
      class="resched-opt"
      onclick={() => void applyReschedule(addDaysToDateKey(todayKey, 7))}
    >
      📆 Next Week
    </button>
  </div>
  <div class="resched-custom-row">
    <input
      type="date"
      class="resched-date-input"
      aria-label="Pick due date"
      bind:value={rescheduleCustomDate}
    />
    <button
      type="button"
      class="resched-apply-btn"
      disabled={!rescheduleCustomDate}
      onclick={() => void applyReschedule(rescheduleCustomDate)}
    >
      Set
    </button>
  </div>
  <button type="button" class="resched-clear-btn" onclick={() => void applyReschedule(null)}>
    Remove due date
  </button>
</div>

<style>
  .tasks-view-shell {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 0;
    min-width: 0;
    min-height: 0;
    overflow: hidden;
  }

  .tasks-toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    flex-wrap: wrap;
    flex-shrink: 0;
    padding: 0.65rem 1rem;
    border: none;
    border-bottom: 1px solid var(--color-border);
    border-radius: 0;
    background: var(--color-surface);
  }

  :global(html[data-theme="dark"]) .tasks-toolbar,
  :global(html.dark) .tasks-toolbar {
    background: #18181b;
    border-color: rgba(255, 255, 255, 0.09);
  }

  .tasks-mobile-toolbar {
    display: none;
  }

  .tasks-mobile-scope-wrap {
    flex: 1 1 auto;
    min-width: 0;
  }

  :global(.tasks-scope-dropdown-trigger) {
    width: 100%;
    min-width: 0;
    height: 36px;
    padding: 0 0.7rem;
    border-radius: 8px;
    border: 1px solid var(--color-border, #cbd5e1);
    background: var(--color-surface, #ffffff);
    color: var(--color-primary, #0f172a);
    font-size: 0.84rem;
    font-weight: 600;
    line-height: 1.2;
    display: inline-flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.45rem;
    cursor: pointer;
    transform: none;
    transition: border-color 0.15s ease, background-color 0.15s ease;
  }

  :global(.tasks-scope-dropdown-trigger:hover),
  :global(.tasks-scope-dropdown-trigger[data-open]) {
    opacity: 1;
    transform: none;
    border-color: var(--color-tertiary);
  }

  .scope-dropdown-value {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    min-width: 0;
  }

  .scope-dropdown-value .tab-label {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .scope-dropdown-chevron {
    flex-shrink: 0;
    color: var(--color-secondary, #64748b);
    transition: transform 0.16s ease;
  }

  :global(.tasks-scope-dropdown-trigger[data-open]) .scope-dropdown-chevron {
    transform: rotate(180deg);
  }

  :global(.tasks-scope-dropdown-content) {
    min-width: max(var(--anchor-width, 200px), 220px);
    max-height: min(340px, var(--available-height, 340px));
    overflow-y: auto;
    padding: 0.35rem;
    border-radius: 12px;
    border: 1px solid var(--color-border, #cbd5e1);
    background: var(--color-surface, #ffffff);
    color: var(--color-primary, #0f172a);
    box-shadow: 0 14px 34px rgba(15, 23, 42, 0.2);
    display: flex;
    flex-direction: column;
    gap: 2px;
    transform-origin: var(--transform-origin);
    transition:
      opacity 150ms var(--ease-out, cubic-bezier(0.23, 1, 0.32, 1)),
      transform 150ms var(--ease-out, cubic-bezier(0.23, 1, 0.32, 1));
  }

  :global(.tasks-scope-dropdown-content[data-starting-style]),
  :global(.tasks-scope-dropdown-content[data-ending-style]) {
    opacity: 0;
    transform: scale(0.96);
  }

  :global(.tasks-scope-dropdown-item) {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.65rem;
    padding: 0.5rem 0.6rem;
    border-radius: 8px;
    font-size: 0.84rem;
    font-weight: 600;
    line-height: 1.2;
    color: var(--color-primary, #0f172a);
    cursor: pointer;
    user-select: none;
  }

  :global(.tasks-scope-dropdown-item[data-highlighted]) {
    background: color-mix(in srgb, var(--color-secondary, #64748b) 12%, transparent);
    outline: none;
  }

  :global(.tasks-scope-dropdown-item[data-selected]) {
    color: var(--color-tertiary);
    background: var(--color-tertiary-soft);
  }

  .scope-dropdown-item-main {
    display: inline-flex;
    align-items: center;
    gap: 0.45rem;
    min-width: 0;
  }

  .scope-dropdown-item-meta {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    margin-inline-start: auto;
    flex-shrink: 0;
  }

  .scope-dropdown-check-slot {
    width: 14px;
    height: 14px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }

  :global(.scope-dropdown-check) {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    color: var(--color-tertiary);
  }

  :global(.tasks-config-trigger) {
    position: relative;
    width: 36px;
    height: 36px;
    padding: 0;
    flex-shrink: 0;
    border-radius: 8px;
    border: 1px solid var(--color-border, #cbd5e1);
    background: var(--color-surface, #ffffff);
    color: var(--color-primary, #0f172a);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    transform: none;
    transition: border-color 0.15s ease, background-color 0.15s ease, color 0.15s ease;
  }

  :global(.tasks-config-trigger:hover),
  :global(.tasks-config-trigger[data-open]) {
    opacity: 1;
    transform: none;
    border-color: var(--color-tertiary);
    color: var(--color-tertiary);
  }

  :global(.tasks-config-trigger[data-has-active="true"]) {
    background: var(--color-tertiary-soft);
    border-color: var(--color-tertiary);
    color: var(--color-tertiary);
  }

  .tasks-config-badge {
    position: absolute;
    top: -5px;
    right: -5px;
    min-width: 17px;
    height: 17px;
    padding: 0 4px;
    border-radius: 9999px;
    border: 2px solid var(--color-surface);
    background: var(--color-tertiary);
    color: var(--color-on-primary);
    font-size: 0.65rem;
    font-weight: 700;
    line-height: 1;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-variant-numeric: tabular-nums;
    pointer-events: none;
  }

  :global(.tasks-config-popover) {
    width: min(312px, calc(100vw - 24px));
    max-height: var(--available-height, 80vh);
    overflow-y: auto;
    padding: 0.8rem;
    border-radius: 12px;
    border: 1px solid var(--color-border, #cbd5e1);
    background: var(--color-surface, #ffffff);
    color: var(--color-primary, #0f172a);
    box-shadow: 0 14px 36px rgba(15, 23, 42, 0.22);
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    transform-origin: var(--transform-origin);
    transition:
      opacity 150ms var(--ease-out, cubic-bezier(0.23, 1, 0.32, 1)),
      transform 150ms var(--ease-out, cubic-bezier(0.23, 1, 0.32, 1));
  }

  :global(.tasks-config-popover[data-starting-style]),
  :global(.tasks-config-popover[data-ending-style]) {
    opacity: 0;
    transform: scale(0.96);
  }

  .tasks-config-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
  }

  :global(.tasks-config-title) {
    margin: 0;
    font-size: 0.84rem;
    font-weight: 700;
    color: var(--color-primary, #0f172a);
  }

  .tasks-config-header-actions {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
  }

  .tasks-config-reset {
    height: 26px;
    padding: 0 0.5rem;
    border-radius: 6px;
    border: none;
    background: var(--color-tertiary-soft);
    color: var(--color-tertiary);
    font-size: 0.74rem;
    font-weight: 600;
    line-height: 1;
    cursor: pointer;
    transform: none;
  }

  :global(.tasks-config-close) {
    width: 26px;
    height: 26px;
    padding: 0;
    border-radius: 6px;
    border: 1px solid var(--color-border, #e2e8f0);
    background: transparent;
    color: var(--color-secondary, #64748b);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    transform: none;
  }

  :global(.tasks-config-close:hover) {
    background: color-mix(in srgb, var(--color-secondary, #64748b) 10%, transparent);
    color: var(--color-primary, #0f172a);
    opacity: 1;
    transform: none;
  }

  .tasks-config-section {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
  }

  .tasks-config-label {
    font-size: 0.72rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--color-secondary, #64748b);
  }

  .tasks-config-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
  }

  .tasks-config-chip {
    min-height: 32px;
    padding: 0.3rem 0.65rem;
    border-radius: 8px;
    border: 1px solid var(--color-border, #cbd5e1);
    background: var(--color-surface, #ffffff);
    color: var(--color-primary, #0f172a);
    font-size: 0.78rem;
    font-weight: 600;
    line-height: 1.2;
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    cursor: pointer;
    transform: none;
    transition: background-color 0.14s ease, border-color 0.14s ease, color 0.14s ease;
  }

  .tasks-config-chip:hover {
    opacity: 1;
    transform: none;
    border-color: color-mix(in oklab, var(--color-tertiary) 45%, var(--color-border));
  }

  .tasks-config-chip.active {
    background: var(--color-tertiary-soft);
    border-color: var(--color-tertiary);
    color: var(--color-tertiary);
  }

  :global(html[data-theme="dark"]) :global(.tasks-scope-dropdown-trigger),
  :global(html.dark) :global(.tasks-scope-dropdown-trigger),
  :global(html[data-theme="dark"]) :global(.tasks-config-trigger),
  :global(html.dark) :global(.tasks-config-trigger) {
    background: var(--color-surface-subtle);
    border-color: var(--color-border-strong);
    color: var(--color-primary);
  }

  :global(html[data-theme="dark"]) :global(.tasks-config-trigger[data-has-active="true"]),
  :global(html.dark) :global(.tasks-config-trigger[data-has-active="true"]) {
    background: var(--color-tertiary-soft);
    border-color: var(--color-tertiary);
    color: var(--color-tertiary);
  }

  :global(html[data-theme="dark"]) .tasks-config-badge,
  :global(html.dark) .tasks-config-badge {
    border-color: var(--color-surface);
    background: var(--color-tertiary);
    color: var(--color-on-primary);
  }

  :global(html[data-theme="dark"]) :global(.tasks-scope-dropdown-content),
  :global(html.dark) :global(.tasks-scope-dropdown-content),
  :global(html[data-theme="dark"]) :global(.tasks-config-popover),
  :global(html.dark) :global(.tasks-config-popover) {
    background: var(--color-surface);
    border-color: var(--color-border-strong);
    color: var(--color-primary);
  }

  :global(html[data-theme="dark"]) :global(.tasks-scope-dropdown-item),
  :global(html.dark) :global(.tasks-scope-dropdown-item),
  :global(html[data-theme="dark"]) :global(.tasks-config-title),
  :global(html.dark) :global(.tasks-config-title) {
    color: var(--color-primary);
  }

  :global(html[data-theme="dark"]) :global(.tasks-scope-dropdown-item[data-highlighted]),
  :global(html.dark) :global(.tasks-scope-dropdown-item[data-highlighted]) {
    background: var(--color-surface-hover);
  }

  :global(html[data-theme="dark"]) :global(.tasks-scope-dropdown-item[data-selected]),
  :global(html.dark) :global(.tasks-scope-dropdown-item[data-selected]) {
    color: var(--color-tertiary);
    background: var(--color-tertiary-soft);
  }

  :global(html[data-theme="dark"]) :global(.scope-dropdown-check),
  :global(html.dark) :global(.scope-dropdown-check) {
    color: var(--color-tertiary);
  }

  :global(html[data-theme="dark"]) :global(.tasks-config-close),
  :global(html.dark) :global(.tasks-config-close) {
    border-color: var(--color-border);
    color: var(--color-secondary);
  }

  :global(html[data-theme="dark"]) .tasks-config-reset,
  :global(html.dark) .tasks-config-reset {
    background: var(--color-tertiary-soft);
    color: var(--color-tertiary);
  }

  :global(html[data-theme="dark"]) .tasks-config-chip,
  :global(html.dark) .tasks-config-chip {
    background: var(--color-surface-subtle);
    border-color: var(--color-border-strong);
    color: var(--color-primary);
  }

  :global(html[data-theme="dark"]) .tasks-config-chip.active,
  :global(html.dark) .tasks-config-chip.active {
    background: var(--color-tertiary-soft);
    border-color: var(--color-tertiary);
    color: var(--color-tertiary);
  }

  @media (prefers-reduced-motion: reduce) {
    :global(.tasks-scope-dropdown-content),
    :global(.tasks-config-popover) {
      transition: opacity 120ms ease;
    }

    :global(.tasks-scope-dropdown-content[data-starting-style]),
    :global(.tasks-scope-dropdown-content[data-ending-style]),
    :global(.tasks-config-popover[data-starting-style]),
    :global(.tasks-config-popover[data-ending-style]) {
      transform: none;
    }
  }

  .tasks-scope-tablist {
    display: flex;
    align-items: center;
    gap: 0.25rem;
    overflow-x: auto;
    scrollbar-width: none;
    flex: 1 1 auto;
    min-width: 0;
  }

  .tasks-scope-tab {
    position: relative;
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    flex: none;
    padding: 0.45rem 0.7rem;
    border: none;
    border-radius: 8px;
    background: transparent;
    color: var(--color-secondary, #64748b);
    font-size: 0.82rem;
    font-weight: 600;
    line-height: 1.2;
    white-space: nowrap;
    cursor: pointer;
    transform: none;
    transition: background 0.15s ease, color 0.15s ease;
  }

  .tasks-scope-tab:hover,
  .tasks-scope-tab:active {
    background: color-mix(in srgb, var(--color-secondary, #64748b) 10%, transparent);
    color: var(--color-primary, #0f172a);
    opacity: 1;
    transform: none;
  }

  .tasks-scope-tab[aria-selected="true"] {
    color: var(--color-tertiary);
    background: var(--color-tertiary-soft);
  }

  .tasks-scope-tab[aria-selected="true"]::after {
    content: "";
    position: absolute;
    inset: auto 0.5rem 0;
    border-block-end: 2.5px solid var(--color-tertiary);
  }

  :global(html[data-theme="dark"]) .tasks-scope-tab,
  :global(html.dark) .tasks-scope-tab {
    color: var(--color-secondary);
  }

  :global(html[data-theme="dark"]) .tasks-scope-tab[aria-selected="true"],
  :global(html.dark) .tasks-scope-tab[aria-selected="true"] {
    color: var(--color-tertiary);
    background: var(--color-tertiary-soft);
  }

  :global(html[data-theme="dark"]) .tasks-scope-tab[aria-selected="true"]::after,
  :global(html.dark) .tasks-scope-tab[aria-selected="true"]::after {
    border-block-end-color: var(--color-tertiary);
  }

  .tab-count {
    font-size: 0.72rem;
    font-weight: 700;
    padding: 0.05rem 0.42rem;
    border-radius: 9999px;
    background: color-mix(in srgb, currentColor 13%, transparent);
    font-variant-numeric: tabular-nums;
  }

  .tasks-toolbar-controls {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    flex-wrap: wrap;
    flex-shrink: 0;
    max-width: 100%;
  }

  .tasks-display-switch {
    display: inline-flex;
    align-items: center;
    padding: 2px;
    border-radius: 9px;
    border: 1px solid var(--color-border, #cbd5e1);
    background: var(--color-surface-subtle);
    gap: 2px;
  }

  .tasks-display-btn {
    height: 28px;
    padding: 0 0.6rem;
    border-radius: 7px;
    border: none;
    background: transparent;
    color: var(--color-secondary);
    font-size: 0.78rem;
    font-weight: 600;
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    cursor: pointer;
    white-space: nowrap;
  }

  .tasks-display-btn:hover {
    color: var(--color-primary);
  }

  .tasks-display-btn.active {
    background: var(--color-surface);
    color: var(--color-tertiary);
    box-shadow: 0 1px 2px rgba(15, 23, 42, 0.08);
  }

  .tasks-mobile-table-btn {
    width: 36px;
    height: 36px;
    padding: 0;
    flex-shrink: 0;
    border-radius: 8px;
    border: 1px solid var(--color-border, #cbd5e1);
    background: var(--color-surface, #ffffff);
    color: var(--color-primary, #0f172a);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    font-size: 0.95rem;
  }

  .tasks-mobile-table-btn.active {
    background: var(--color-tertiary-soft);
    border-color: var(--color-tertiary);
    color: var(--color-tertiary);
  }

  .tasks-select,
  .tasks-geo-filter-btn {
    width: auto;
    min-width: 0;
    max-width: 100%;
    height: 34px;
    padding: 0 0.65rem;
    border-radius: 8px;
    border: 1px solid var(--color-border, #cbd5e1);
    background: var(--color-surface, #ffffff);
    color: var(--color-primary, #0f172a);
    font-size: 0.8rem;
    font-weight: 600;
    line-height: 1.2;
    flex-shrink: 0;
    cursor: pointer;
  }

  .tasks-geo-filter-btn {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    white-space: nowrap;
    transform: none;
  }

  .tasks-geo-filter-btn:hover {
    opacity: 1;
    transform: none;
    border-color: color-mix(in oklab, var(--color-accent-violet) 45%, var(--color-border));
    background: var(--color-surface-hover);
  }

  .tasks-geo-filter-btn.active {
    background: var(--color-accent-violet-soft);
    border-color: color-mix(in oklab, var(--color-accent-violet) 55%, transparent);
    color: var(--color-accent-violet);
  }

  :global(html[data-theme="dark"]) .tasks-select,
  :global(html[data-theme="dark"]) .tasks-geo-filter-btn,
  :global(html.dark) .tasks-select,
  :global(html.dark) .tasks-geo-filter-btn {
    background: var(--color-surface-subtle);
    border-color: var(--color-border-strong);
    color: var(--color-primary);
  }

  :global(html[data-theme="dark"]) .tasks-geo-filter-btn.active,
  :global(html.dark) .tasks-geo-filter-btn.active {
    background: var(--color-accent-violet-soft);
    border-color: color-mix(in oklab, var(--color-accent-violet) 60%, transparent);
    color: var(--color-accent-violet);
  }

  .tasks-new-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    height: 34px;
    padding: 0 0.85rem;
    border-radius: 8px;
    border: none;
    background: var(--color-tertiary);
    color: var(--color-on-primary);
    font-size: 0.82rem;
    font-weight: 600;
    line-height: 1;
    white-space: nowrap;
    cursor: pointer;
  }

  .tasks-new-btn:hover {
    background: var(--color-tertiary-hover);
  }

  .tasks-content-area {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 1rem;
    min-width: 0;
    min-height: 0;
    overflow-y: auto;
    padding: 1rem 1.25rem 3rem;
    box-sizing: border-box;
  }

  .tasks-content-area.month-blocks-mode {
    padding-bottom: 1rem;
  }

  .tasks-sections-stack {
    display: flex;
    flex-direction: column;
    gap: 1.15rem;
    min-width: 0;
  }

  .tasks-section {
    display: flex;
    flex-direction: column;
    gap: 0.55rem;
    min-width: 0;
  }

  .tasks-section-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    font-size: 0.84rem;
    font-weight: 700;
    color: var(--color-primary, #0f172a);
    padding: 0.2rem 0.25rem;
  }

  .tasks-section-toggle {
    width: 100%;
    margin: 0;
    border: 0;
    border-radius: 8px;
    background: transparent;
    color: inherit;
    font: inherit;
    font-weight: 700;
    padding: 0.28rem 0.35rem;
    justify-content: space-between;
    cursor: pointer;
  }

  .tasks-section-toggle:hover,
  .tasks-section-toggle:active {
    opacity: 1;
    transform: none;
    background: color-mix(in srgb, var(--color-accent-rose) 10%, transparent);
  }

  .tasks-section-toggle-main {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    min-width: 0;
  }

  .tasks-section-chevron {
    width: 0.42rem;
    height: 0.42rem;
    flex: 0 0 auto;
    border-right: 1.5px solid currentColor;
    border-bottom: 1.5px solid currentColor;
    transform: rotate(45deg);
    transition: transform 120ms ease;
  }

  .tasks-section-chevron.collapsed {
    transform: rotate(-45deg);
  }

  .tasks-section-header.danger {
    color: var(--color-accent-rose);
  }

  .tasks-section-header.accent {
    color: var(--color-tertiary);
  }

  .tasks-section-header.muted {
    color: var(--color-accent-amber);
  }

  :global(html[data-theme="dark"]) .tasks-section-header,
  :global(html.dark) .tasks-section-header {
    color: var(--color-primary);
  }

  :global(html[data-theme="dark"]) .tasks-section-header.danger,
  :global(html.dark) .tasks-section-header.danger {
    color: var(--color-accent-rose);
  }

  :global(html[data-theme="dark"]) .tasks-section-header.accent,
  :global(html.dark) .tasks-section-header.accent {
    color: var(--color-tertiary);
  }

  :global(html[data-theme="dark"]) .tasks-section-header.muted,
  :global(html.dark) .tasks-section-header.muted {
    color: var(--color-accent-amber);
  }

  .section-count {
    font-size: 0.74rem;
    font-weight: 700;
    padding: 0.1rem 0.5rem;
    border-radius: 9999px;
    background: color-mix(in oklab, currentColor 14%, transparent);
  }

  .tasks-inline-cta {
    padding: 0.25rem 0.6rem;
    border-radius: 7px;
    border: 1px solid var(--color-tertiary);
    background: var(--color-tertiary-soft);
    color: var(--color-tertiary);
    font-size: 0.76rem;
    font-weight: 600;
    line-height: 1.2;
    cursor: pointer;
    transform: none;
  }

  :global(html[data-theme="dark"]) .tasks-inline-cta,
  :global(html.dark) .tasks-inline-cta {
    border-color: var(--color-tertiary);
    color: var(--color-tertiary);
  }

  :global(.tasks-list) {
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
    min-width: 0;
  }

  :global(.tasks-masonry-grid) {
    display: flex;
    gap: var(--notes-listing-gap, 0.75rem);
    align-items: flex-start;
    width: 100%;
    min-width: 0;
  }

  :global(.tasks-masonry-col) {
    display: flex;
    flex-direction: column;
    gap: 0.65rem;
    flex: 1 1 0%;
    min-width: 0;
  }

  @media (max-width: 679px) {
    :global(.tasks-masonry-grid) {
      flex-direction: column;
    }

    :global(.tasks-masonry-col) {
      width: 100%;
    }
  }

  .task-card {
    --task-card-pt: 0.85rem;
    --task-card-px: 1rem;
    --task-card-pb: 0.85rem;
    width: 100%;
    box-sizing: border-box;
    min-width: 0;
    container-type: inline-size;
    border-radius: 12px;
    border: 1px solid var(--color-border, #e2e8f0);
    background: var(--color-surface, #ffffff);
    padding: var(--task-card-pt) var(--task-card-px) var(--task-card-pb);
    transition:
      border-color 0.18s ease,
      background-color 0.18s ease,
      box-shadow 0.18s ease,
      opacity 0.2s ease,
      transform 0.2s ease;
  }

  @media (hover: hover) and (pointer: fine) {
    .task-card {
      cursor: pointer;
    }
  }

  .task-card:hover {
    border-color: color-mix(in oklab, var(--color-tertiary) 45%, var(--color-border));
    box-shadow: var(--shadow-card-hover);
  }

  .task-card.overdue {
    border-color: var(--color-accent-rose);
    background: color-mix(in oklab, var(--color-accent-rose) 3.5%, var(--color-surface));
  }

  .task-card.overdue:hover {
    border-color: var(--color-accent-rose);
  }

  .task-card.completed:not(.pending-done) {
    opacity: 0.82;
    background: var(--color-surface-subtle);
  }

  .task-card.pending-done {
    background: var(--color-accent-emerald-soft);
    border-color: color-mix(in oklab, var(--color-accent-emerald) 40%, var(--color-border));
  }

  .task-card.pending-done:hover {
    border-color: color-mix(in oklab, var(--color-accent-emerald) 55%, var(--color-border));
  }

  .task-card.pending-done.is-hiding {
    opacity: 0;
    transform: scale(0.985);
  }

  :global(html[data-theme="dark"]) .task-card,
  :global(html.dark) .task-card {
    background: var(--color-surface);
    border-color: var(--color-border);
  }

  :global(html[data-theme="dark"]) .task-card.overdue,
  :global(html.dark) .task-card.overdue {
    border-color: var(--color-accent-rose);
    background: color-mix(in oklab, var(--color-accent-rose) 6%, var(--color-surface));
  }

  :global(html[data-theme="dark"]) .task-card.overdue:hover,
  :global(html.dark) .task-card.overdue:hover {
    border-color: var(--color-accent-rose);
  }

  :global(html[data-theme="dark"]) .task-card.completed:not(.pending-done),
  :global(html.dark) .task-card.completed:not(.pending-done) {
    background: var(--color-surface-subtle);
    border-color: var(--color-border);
  }

  :global(html[data-theme="dark"]) .task-card.pending-done,
  :global(html.dark) .task-card.pending-done {
    background: var(--color-accent-emerald-soft);
    border-color: color-mix(in oklab, var(--color-accent-emerald) 45%, transparent);
  }

  .task-pending-inline {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    flex: 1 1 180px;
    min-width: 0;
    margin-inline-start: auto;
  }

  .task-pending-pill {
    position: relative;
    flex: 1 1 auto;
    min-width: 0;
    height: 26px;
    padding: 0 0.65rem;
    border-radius: 9999px;
    display: inline-flex;
    align-items: center;
    gap: 0.32rem;
    font-size: 0.74rem;
    font-weight: 600;
    color: #047857;
    background: color-mix(in srgb, #10b981 12%, color-mix(in srgb, var(--color-primary, #191918) 4%, var(--color-neutral, #f7f6f3)));
    border: 1px solid color-mix(in srgb, #10b981 28%, var(--color-border, #cbd5e1));
    overflow: hidden;
    white-space: nowrap;
  }

  :global(html[data-theme="dark"]) .task-pending-pill,
  :global(html.dark) .task-pending-pill {
    background: rgba(16, 185, 129, 0.14);
    border-color: rgba(16, 185, 129, 0.3);
    color: #6ee7b7;
  }

  .task-pending-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 16px;
    height: 16px;
    border-radius: 9999px;
    background: #10b981;
    color: #ffffff;
    flex-shrink: 0;
  }

  .task-pending-label {
    font-weight: 700;
  }

  .task-pending-sep {
    opacity: 0.6;
  }

  .task-pending-countdown {
    color: var(--color-primary, #191918);
    font-weight: 500;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .task-pending-countdown strong {
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }

  :global(html[data-theme="dark"]) .task-pending-countdown,
  :global(html.dark) .task-pending-countdown {
    color: #e2e8f0;
  }

  .task-pending-cancel-btn {
    height: 26px;
    padding: 0 0.65rem;
    border-radius: 9999px;
    border: 1px solid color-mix(in srgb, var(--color-primary, #191918) 20%, transparent);
    background: var(--color-surface, #ffffff);
    color: var(--color-primary, #191918);
    font-size: 0.74rem;
    font-weight: 700;
    line-height: 1;
    cursor: pointer;
    flex-shrink: 0;
    transform: none;
    transition: background-color 0.14s ease, border-color 0.14s ease, color 0.14s ease;
  }

  .task-pending-cancel-btn:hover:not(:disabled) {
    opacity: 1;
    transform: none;
    border-color: #dc2626;
    background: #fef2f2;
    color: #b91c1c;
  }

  .task-pending-cancel-btn:disabled {
    opacity: 0.6;
    cursor: default;
  }

  :global(html[data-theme="dark"]) .task-pending-cancel-btn,
  :global(html.dark) .task-pending-cancel-btn {
    background: #27272a;
    border-color: rgba(255, 255, 255, 0.18);
    color: #f8fafc;
  }

  :global(html[data-theme="dark"]) .task-pending-cancel-btn:hover:not(:disabled),
  :global(html.dark) .task-pending-cancel-btn:hover:not(:disabled) {
    background: rgba(239, 68, 68, 0.18);
    border-color: rgba(248, 113, 113, 0.55);
    color: #fca5a5;
  }

  .task-pending-progress {
    position: absolute;
    inset: auto 0 0 0;
    height: 2.5px;
    background: #10b981;
    transform-origin: left center;
    animation: pending-done-shrink var(--pending-done-duration, 10000ms) linear forwards;
    pointer-events: none;
  }

  @keyframes pending-done-shrink {
    from {
      transform: scaleX(1);
    }
    to {
      transform: scaleX(0);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .task-card {
      transition: border-color 0.15s ease, background-color 0.15s ease;
    }

    .task-card.pending-done.is-hiding {
      transform: none;
    }

    .task-pending-progress {
      animation: none;
      opacity: 0.45;
    }
  }

  .task-card-main {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .task-checklist-progress {
    position: relative;
    flex: 1 1 88px;
    min-width: 72px;
    height: 26px;
    border-radius: 9999px;
    background: var(--color-surface-subtle);
    border: 1px solid var(--color-border);
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0 0.6rem;
  }

  .task-checklist-segments {
    flex: 1 1 auto;
    min-width: 0;
    height: 10px;
    display: flex;
    align-items: center;
    gap: 3px;
  }

  .task-checklist-segment {
    flex: 1 1 0;
    min-width: 3px;
    height: 100%;
    border-radius: 9999px;
    background: color-mix(in oklab, var(--color-border) 75%, transparent);
    transition: background-color 0.2s ease, opacity 0.2s ease;
  }

  .task-checklist-segment.is-filled {
    background: linear-gradient(
      90deg,
      color-mix(in oklab, var(--color-accent-cobalt) 82%, transparent),
      color-mix(in oklab, var(--color-accent-violet) 82%, transparent)
    );
  }

  .task-checklist-track {
    position: relative;
    flex: 1 1 auto;
    min-width: 0;
    height: 10px;
    border-radius: 9999px;
    background: color-mix(in oklab, var(--color-border) 75%, transparent);
    overflow: hidden;
  }

  .task-checklist-track-fill {
    display: block;
    height: 100%;
    border-radius: inherit;
    background: linear-gradient(
      90deg,
      color-mix(in oklab, var(--color-accent-cobalt) 82%, transparent),
      color-mix(in oklab, var(--color-accent-violet) 82%, transparent)
    );
    transition: width 0.22s ease, background-color 0.22s ease;
  }

  .task-checklist-progress.is-complete {
    border-color: color-mix(in oklab, var(--color-accent-emerald) 45%, transparent);
  }

  .task-checklist-progress.is-complete .task-checklist-segment.is-filled,
  .task-checklist-progress.is-complete .task-checklist-track-fill {
    background: var(--color-accent-emerald);
  }

  .task-checklist-progress-text {
    flex-shrink: 0;
    font-size: 0.78rem;
    font-weight: 700;
    line-height: 1;
    font-variant-numeric: tabular-nums;
    color: var(--color-primary);
  }

  .task-checklist-progress.is-complete .task-checklist-progress-text {
    color: var(--color-accent-emerald);
  }

  :global(html[data-theme="dark"]) .task-checklist-progress,
  :global(html.dark) .task-checklist-progress {
    background: var(--color-surface-subtle);
    border-color: var(--color-border);
  }

  :global(html[data-theme="dark"]) .task-checklist-segment,
  :global(html.dark) .task-checklist-segment,
  :global(html[data-theme="dark"]) .task-checklist-track,
  :global(html.dark) .task-checklist-track {
    background: color-mix(in oklab, var(--color-border) 85%, transparent);
  }

  :global(html[data-theme="dark"]) .task-checklist-segment.is-filled,
  :global(html.dark) .task-checklist-segment.is-filled,
  :global(html[data-theme="dark"]) .task-checklist-track-fill,
  :global(html.dark) .task-checklist-track-fill {
    background: linear-gradient(
      90deg,
      color-mix(in oklab, var(--color-accent-cobalt) 88%, white),
      color-mix(in oklab, var(--color-accent-violet) 88%, white)
    );
  }

  :global(html[data-theme="dark"]) .task-checklist-progress.is-complete,
  :global(html.dark) .task-checklist-progress.is-complete {
    border-color: color-mix(in oklab, var(--color-accent-emerald) 45%, transparent);
  }

  :global(html[data-theme="dark"]) .task-checklist-progress.is-complete .task-checklist-segment.is-filled,
  :global(html.dark) .task-checklist-progress.is-complete .task-checklist-segment.is-filled,
  :global(html[data-theme="dark"]) .task-checklist-progress.is-complete .task-checklist-track-fill,
  :global(html.dark) .task-checklist-progress.is-complete .task-checklist-track-fill {
    background: var(--color-accent-emerald);
  }

  :global(html[data-theme="dark"]) .task-checklist-progress-text,
  :global(html.dark) .task-checklist-progress-text {
    color: var(--color-primary);
  }

  :global(html[data-theme="dark"]) .task-checklist-progress.is-complete .task-checklist-progress-text,
  :global(html.dark) .task-checklist-progress.is-complete .task-checklist-progress-text {
    color: var(--color-accent-emerald);
  }

  .task-complete-toggle {
    position: relative;
    flex-shrink: 0;
    margin-inline-start: auto;
    height: 26px;
    min-width: 0;
    min-height: 0;
    padding: 0 0.6rem 0 0.35rem;
    border-radius: 9999px;
    border: 1px solid color-mix(in srgb, var(--color-secondary, #64748b) 28%, transparent);
    background: var(--color-surface, #ffffff);
    color: var(--color-secondary, #475569);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.35rem;
    font-size: 0.74rem;
    font-weight: 600;
    line-height: 1;
    white-space: nowrap;
    cursor: pointer;
    transform: none;
    transition: border-color 0.15s ease, background-color 0.15s ease, color 0.15s ease;
  }

  .task-complete-circle {
    width: 15px;
    height: 15px;
    border-radius: 9999px;
    border: 1.75px solid var(--color-secondary, #64748b);
    background: transparent;
    color: #ffffff;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    transition: border-color 0.15s ease, background-color 0.15s ease;
  }

  @media (pointer: coarse) {
    .task-complete-toggle::before {
      content: "";
      position: absolute;
      inset: -6px;
    }
  }

  .task-complete-toggle:hover {
    border-color: var(--color-accent-emerald);
    background: var(--color-accent-emerald-soft);
    color: var(--color-accent-emerald);
    opacity: 1;
    transform: none;
  }

  .task-complete-toggle:hover .task-complete-circle {
    border-color: var(--color-accent-emerald);
  }

  .task-complete-toggle.checked {
    background: var(--color-accent-emerald-soft);
    border-color: color-mix(in oklab, var(--color-accent-emerald) 45%, transparent);
    color: var(--color-accent-emerald);
  }

  .task-complete-toggle.checked .task-complete-circle {
    background: var(--color-accent-emerald);
    border-color: var(--color-accent-emerald);
    color: var(--color-on-primary);
  }

  :global(html[data-theme="dark"]) .task-complete-toggle,
  :global(html.dark) .task-complete-toggle {
    background: var(--color-surface-subtle);
    border-color: var(--color-border-strong);
    color: var(--color-primary);
  }

  :global(html[data-theme="dark"]) .task-complete-circle,
  :global(html.dark) .task-complete-circle {
    border-color: var(--color-secondary);
  }

  :global(html[data-theme="dark"]) .task-complete-toggle:hover,
  :global(html.dark) .task-complete-toggle:hover {
    border-color: var(--color-accent-emerald);
    background: var(--color-accent-emerald-soft);
    color: var(--color-accent-emerald);
  }

  :global(html[data-theme="dark"]) .task-complete-toggle:hover .task-complete-circle,
  :global(html.dark) .task-complete-toggle:hover .task-complete-circle {
    border-color: var(--color-accent-emerald);
  }

  :global(html[data-theme="dark"]) .task-complete-toggle.checked,
  :global(html.dark) .task-complete-toggle.checked {
    background: var(--color-accent-emerald-soft);
    border-color: color-mix(in oklab, var(--color-accent-emerald) 50%, transparent);
    color: var(--color-accent-emerald);
  }

  :global(html[data-theme="dark"]) .task-complete-toggle.checked .task-complete-circle,
  :global(html.dark) .task-complete-toggle.checked .task-complete-circle {
    background: var(--color-accent-emerald);
    border-color: var(--color-accent-emerald);
  }

  .task-card-body {
    flex: 1 1 auto;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
  }

  .task-meta-top {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    flex-wrap: wrap;
  }

  .task-badge {
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
    padding: 0.14rem 0.5rem;
    border-radius: 9999px;
    font-size: 0.72rem;
    font-weight: 600;
    line-height: 1.25;
    background: color-mix(in srgb, var(--color-secondary, #64748b) 12%, transparent);
    color: var(--color-secondary, #475569);
    border: 1px solid transparent;
    text-decoration: none;
    transform: none;
  }

  .due-badge {
    cursor: pointer;
  }

  .due-badge:hover {
    opacity: 1;
    transform: none;
  }

  .due-badge.is-overdue {
    background: var(--color-accent-rose-soft);
    color: var(--color-accent-rose);
    border-color: color-mix(in oklab, var(--color-accent-rose) 28%, transparent);
  }

  .due-badge.is-today {
    background: var(--color-accent-cobalt-soft);
    color: var(--color-accent-cobalt);
    border-color: color-mix(in oklab, var(--color-accent-cobalt) 28%, transparent);
  }

  .prio-badge.prio-urgent {
    background: var(--color-accent-rose-soft);
    color: var(--color-accent-rose);
  }

  .prio-badge.prio-high {
    background: var(--color-accent-amber-soft);
    color: var(--color-accent-amber);
  }

  .prio-badge.prio-medium {
    background: var(--color-accent-cobalt-soft);
    color: var(--color-accent-cobalt);
  }

  .geo-badge {
    background: var(--color-accent-teal-soft);
    color: var(--color-accent-teal);
  }

  :global(html[data-theme="dark"]) .task-badge,
  :global(html.dark) .task-badge {
    color: var(--color-primary);
  }

  :global(html[data-theme="dark"]) .due-badge.is-overdue,
  :global(html.dark) .due-badge.is-overdue {
    background: var(--color-accent-rose-soft);
    color: var(--color-accent-rose);
  }

  :global(html[data-theme="dark"]) .due-badge.is-today,
  :global(html.dark) .due-badge.is-today {
    background: var(--color-accent-cobalt-soft);
    color: var(--color-accent-cobalt);
  }

  :global(html[data-theme="dark"]) .geo-badge,
  :global(html.dark) .geo-badge {
    background: var(--color-accent-teal-soft);
    color: var(--color-accent-teal);
  }

  :global(html[data-theme="dark"]) .prio-badge.prio-urgent,
  :global(html.dark) .prio-badge.prio-urgent {
    background: var(--color-accent-rose-soft);
    color: var(--color-accent-rose);
  }

  :global(html[data-theme="dark"]) .prio-badge.prio-high,
  :global(html.dark) .prio-badge.prio-high {
    background: var(--color-accent-amber-soft);
    color: var(--color-accent-amber);
  }

  :global(html[data-theme="dark"]) .prio-badge.prio-medium,
  :global(html.dark) .prio-badge.prio-medium {
    background: var(--color-accent-cobalt-soft);
    color: var(--color-accent-cobalt);
  }

  .task-card-content-clip {
    display: flow-root;
    max-block-size: 22rem;
    overflow: clip;
    min-width: 0;
  }

  .task-card-content-clip[data-overflowing="true"] {
    mask-image: linear-gradient(to top, transparent, black 2.5lh);
  }

  .task-card:has(:global(li[data-dragging="true"])) {
    position: relative;
    z-index: 10;
  }

  .task-card-content-clip:not([data-overflowing="true"]):has(:global(li[data-dragging="true"])) {
    overflow: visible;
  }

  .task-card-content {
    min-width: 0;
    font-size: 0.92rem;
    line-height: 1.55;
    word-break: break-word;
    overflow-wrap: anywhere;
  }

  .task-card-content.smart-tasks-only > :global(:not(:has(input.task-checkbox))) {
    display: none;
  }

  .task-card-content.smart-tasks-only :global(li:not(:has(input.task-checkbox))),
  .task-card-content.smart-tasks-only :global(blockquote > :not(:has(input.task-checkbox))) {
    display: none;
  }

  .task-card-content.smart-tasks-only
    :global(li:has(> input.task-checkbox, > p > input.task-checkbox)
      > :not(input.task-checkbox):not(.task-drag-handle):not(p:has(> input.task-checkbox)):not(ul:has(input.task-checkbox)):not(ol:has(input.task-checkbox))) {
    display: none;
  }

  .task-card-content.smart-tasks-only
    :global(li:has(> input.task-checkbox, > p > input.task-checkbox)
      > p
      + p:not(:has(> input.task-checkbox))) {
    display: none;
  }

  .task-card-content.smart-tasks-only :global(ul:has(input.task-checkbox)),
  .task-card-content.smart-tasks-only :global(ol:has(input.task-checkbox)) {
    margin: 0.15rem 0;
  }

  .task-full-row {
    display: flex;
    align-items: stretch;
    gap: 0;
    padding: 0;
    margin: 0.65rem calc(-1 * var(--task-card-px)) calc(-1 * var(--task-card-pb));
    border-top: 1px solid var(--color-border);
    border-radius: 0 0 11px 11px;
    background: var(--color-surface-subtle);
    overflow: hidden;
  }

  .task-full-btn {
    width: auto;
    flex: 1.5 1 0;
    min-width: max-content;
    min-height: 38px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.4rem;
    padding: 0.45rem 0.9rem;
    border: none;
    border-inline-start: 1px solid var(--color-border, #e2e8f0);
    border-radius: 0;
    background: transparent;
    color: var(--color-secondary, #475569);
    font-size: 0.8rem;
    font-weight: 600;
    line-height: 1.2;
    white-space: nowrap;
    cursor: pointer;
    touch-action: manipulation;
    user-select: none;
    -webkit-user-select: none;
    transform: none;
    transition: background-color 0.14s ease, color 0.14s ease;
  }

  .task-full-btn:focus-visible {
    outline: 2px solid var(--color-tertiary);
    outline-offset: -2px;
  }

  @media (hover: hover) and (pointer: fine) {
    .task-full-btn:hover {
      background: var(--color-surface-hover);
      color: var(--color-tertiary);
    }
  }

  .task-full-btn:active {
    background: color-mix(in srgb, var(--color-secondary, #64748b) 14%, transparent);
  }

  :global(html[data-theme="dark"]) .task-full-row,
  :global(html.dark) .task-full-row {
    border-top-color: rgba(255, 255, 255, 0.1);
    background: rgba(255, 255, 255, 0.03);
  }

  :global(html[data-theme="dark"]) .task-full-btn,
  :global(html.dark) .task-full-btn {
    background: transparent;
    color: #cbd5e1;
  }

  .task-card.completed .task-card-content {
    text-decoration: line-through;
    text-decoration-color: color-mix(in srgb, currentColor 45%, transparent);
  }

  .task-card.pending-done .task-card-body {
    opacity: 0.65;
  }

  .task-card.pending-done .task-card-actions {
    opacity: 0.75;
  }

  .task-custom-strip {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }

  .task-custom-pill {
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
    padding: 0.12rem 0.45rem;
    border-radius: 6px;
    font-size: 0.72rem;
    background: color-mix(in srgb, var(--color-secondary, #64748b) 10%, transparent);
  }

  .prop-k {
    font-weight: 700;
    color: var(--color-secondary, #64748b);
  }

  .task-card-actions--footer {
    display: flex;
    flex: 3 1 0;
    min-width: 0;
    align-items: stretch;
    gap: 0;
    flex-shrink: 0;
    border: none;
    border-radius: 0;
    background: transparent;
  }

  .task-card-actions--footer .task-icon-btn {
    flex: 1 1 0;
    width: auto;
    min-width: 0;
    height: auto;
    min-height: 38px;
    padding: 0.45rem 0.7rem;
    border: none;
    border-radius: 0;
    background: transparent;
    color: var(--color-secondary, #475569);
    font-size: 0.8rem;
    font-weight: 600;
    line-height: 1.2;
    white-space: nowrap;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.38rem;
    touch-action: manipulation;
    user-select: none;
    -webkit-user-select: none;
    transform: none;
    transition: background-color 0.14s ease, color 0.14s ease;
  }

  .task-icon-btn-glyph {
    font-size: 0.95rem;
    line-height: 1;
    flex-shrink: 0;
  }

  .task-icon-btn-label {
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .task-card-actions--footer .task-icon-btn + .task-icon-btn {
    border-inline-start: 1px solid var(--color-border, #e2e8f0);
  }

  @media (hover: hover) and (pointer: fine) {
    .task-card-actions--footer .task-icon-btn:hover {
      background: var(--color-surface-hover);
      color: var(--color-primary);
    }

    .task-card-actions--footer .task-icon-btn.danger:hover {
      background: rgba(239, 68, 68, 0.12);
      color: #dc2626;
    }
  }

  .task-card-actions--footer .task-icon-btn:active {
    background: var(--color-surface-active);
  }

  .task-card-actions--footer .task-icon-btn.danger:active {
    background: rgba(239, 68, 68, 0.16);
    color: #dc2626;
  }

  .task-card-actions--footer .task-icon-btn:focus-visible {
    outline: 2px solid var(--color-tertiary);
    outline-offset: -2px;
  }

  .task-card-actions--footer .task-icon-btn.copied {
    color: var(--color-accent-emerald);
    background: var(--color-accent-emerald-soft);
  }

  @container (max-width: 460px) {
    .task-card-actions--footer {
      flex: 5 1 0;
    }

    .task-card-actions--footer .task-icon-btn {
      padding: 0;
      gap: 0;
    }

    .task-icon-btn-glyph {
      font-size: 1rem;
    }

    .task-icon-btn-label {
      display: none;
    }

    .task-full-btn {
      flex: 4 1 0;
      padding: 0.4rem 0.85rem;
    }
  }

  @media (max-width: 679px) {
    .task-card-actions--footer {
      flex: 5 1 0;
    }

    .task-card-actions--footer .task-icon-btn {
      min-height: 40px;
      padding: 0;
      gap: 0;
    }

    .task-icon-btn-glyph {
      font-size: 1.02rem;
    }

    .task-icon-btn-label {
      display: none;
    }

    .task-full-btn {
      flex: 4 1 0;
      min-height: 40px;
      padding: 0.42rem 0.9rem;
    }
  }

  :global(html[data-theme="dark"]) .task-card-actions--footer .task-icon-btn,
  :global(html.dark) .task-card-actions--footer .task-icon-btn {
    background: transparent;
    border-color: transparent;
    color: #cbd5e1;
  }

  :global(html[data-theme="dark"]) .task-card-actions--footer .task-icon-btn + .task-icon-btn,
  :global(html.dark) .task-card-actions--footer .task-icon-btn + .task-icon-btn,
  :global(html[data-theme="dark"]) .task-card-actions--footer + .task-full-btn,
  :global(html.dark) .task-card-actions--footer + .task-full-btn {
    border-inline-start-color: rgba(255, 255, 255, 0.1);
  }

  @media (hover: hover) and (pointer: fine) {
    :global(html[data-theme="dark"]) .task-card-actions--footer .task-icon-btn:hover,
    :global(html.dark) .task-card-actions--footer .task-icon-btn:hover,
    :global(html[data-theme="dark"]) .task-full-btn:hover,
    :global(html.dark) .task-full-btn:hover {
      background: rgba(255, 255, 255, 0.08);
      color: #f8fafc;
    }

    :global(html[data-theme="dark"]) .task-card-actions--footer .task-icon-btn.danger:hover,
    :global(html.dark) .task-card-actions--footer .task-icon-btn.danger:hover {
      background: rgba(239, 68, 68, 0.18);
      color: #f87171;
    }
  }

  :global(html[data-theme="dark"]) .task-card-actions--footer .task-icon-btn:active,
  :global(html.dark) .task-card-actions--footer .task-icon-btn:active,
  :global(html[data-theme="dark"]) .task-full-btn:active,
  :global(html.dark) .task-full-btn:active {
    background: rgba(255, 255, 255, 0.12);
  }

  :global(html[data-theme="dark"]) .task-card-actions--footer .task-icon-btn.danger:active,
  :global(html.dark) .task-card-actions--footer .task-icon-btn.danger:active {
    background: rgba(239, 68, 68, 0.24);
    color: #fca5a5;
  }

  :global(html[data-theme="dark"]) .task-card-actions--footer .task-icon-btn.copied,
  :global(html.dark) .task-card-actions--footer .task-icon-btn.copied {
    color: #6ee7b7;
    background: rgba(16, 185, 129, 0.2);
  }

  /* Week view */
  .tasks-week-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
    gap: 0.75rem;
    min-width: 0;
  }

  .tasks-week-grid[data-layout="single"],
  .tasks-week-grid[data-layout="2-col"],
  .tasks-week-grid[data-layout="3-col"] {
    grid-template-columns: repeat(var(--tasks-week-cols, 1), minmax(0, 1fr));
  }

  .week-day-col {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    min-width: 0;
    padding: 0.75rem;
    border-radius: 12px;
    border: 1px solid var(--color-border, #e2e8f0);
    background: color-mix(in srgb, var(--color-neutral, #f8fafc) 50%, var(--color-surface, #ffffff));
  }

  .week-day-col.is-today {
    border-color: var(--color-tertiary);
    background: var(--color-tertiary-soft);
  }

  :global(html[data-theme="dark"]) .week-day-col,
  :global(html.dark) .week-day-col {
    background: var(--color-surface);
    border-color: var(--color-border);
  }

  .week-day-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.4rem;
  }

  .week-day-title {
    display: flex;
    flex-direction: column;
    font-size: 0.85rem;
    font-weight: 700;
  }

  .week-day-date {
    font-size: 0.7rem;
    font-weight: 500;
    color: var(--color-secondary, #64748b);
  }

  .week-day-add {
    width: 26px;
    height: 26px;
    padding: 0;
    flex-shrink: 0;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: 6px;
    border: 1px solid var(--color-border, #cbd5e1);
    background: transparent;
    color: inherit;
    font-weight: 700;
    line-height: 1;
    cursor: pointer;
    transform: none;
  }

  .week-day-add:hover {
    opacity: 1;
    transform: none;
    background: color-mix(in srgb, var(--color-secondary, #64748b) 10%, transparent);
  }

  .week-day-list {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }

  .week-day-empty {
    font-size: 0.78rem;
    color: var(--color-secondary, #94a3b8);
    padding: 0.65rem 0;
    text-align: center;
  }

  /* Month view */
  .tasks-month-shell {
    display: flex;
    flex-direction: column;
    flex: 1 0 auto;
    border-radius: 12px;
    border: 1px solid var(--color-border, #e2e8f0);
    background: var(--color-surface, #ffffff);
    overflow: hidden;
  }

  :global(html[data-theme="dark"]) .tasks-month-shell,
  :global(html.dark) .tasks-month-shell {
    background: var(--color-surface);
    border-color: var(--color-border);
  }

  .tasks-month-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    flex-shrink: 0;
    gap: 0.5rem;
    padding: 0.65rem 1rem;
    border-bottom: 1px solid var(--color-border, #e2e8f0);
  }

  .tasks-month-title-wrap {
    display: flex;
    align-items: center;
    gap: 0.55rem;
  }

  .tasks-month-title {
    margin: 0;
    font-size: 1rem;
    font-weight: 700;
  }

  .tasks-month-count {
    font-size: 0.74rem;
    font-weight: 600;
    padding: 0.12rem 0.5rem;
    border-radius: 9999px;
    background: color-mix(in srgb, var(--color-secondary, #64748b) 12%, transparent);
  }

  .tasks-month-nav {
    display: flex;
    align-items: center;
    gap: 0.3rem;
  }

  .tasks-nav-btn,
  .tasks-today-btn {
    height: 28px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 0 0.6rem;
    border-radius: 6px;
    border: 1px solid var(--color-border, #cbd5e1);
    background: transparent;
    color: inherit;
    font-size: 0.78rem;
    font-weight: 600;
    line-height: 1;
    cursor: pointer;
    transform: none;
  }

  .tasks-nav-btn {
    width: 28px;
    padding: 0;
    font-size: 1rem;
  }

  .tasks-nav-btn:hover,
  .tasks-today-btn:hover {
    opacity: 1;
    transform: none;
    background: color-mix(in srgb, var(--color-secondary, #64748b) 10%, transparent);
  }

  .tasks-month-weekdays {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    flex-shrink: 0;
    border-bottom: 1px solid var(--color-border, #e2e8f0);
    font-size: 0.7rem;
    font-weight: 700;
    color: var(--color-secondary, #64748b);
  }

  .tasks-month-weekdays span {
    padding: 0.35rem 0.5rem;
  }

  .tasks-month-grid {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    grid-template-rows: repeat(var(--month-rows, 5), minmax(92px, 1fr));
    grid-auto-rows: minmax(92px, 1fr);
    flex: 1;
    min-height: 0;
  }

  .tasks-month-cell {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    padding: 0.35rem 0.45rem;
    border-right: 1px solid var(--color-border, #e2e8f0);
    border-bottom: 1px solid var(--color-border, #e2e8f0);
    min-width: 0;
  }

  .tasks-month-cell:nth-child(7n) {
    border-right: none;
  }

  .tasks-month-cell.last-row {
    border-bottom: none;
  }

  .tasks-month-cell.other-month {
    opacity: 0.45;
  }

  .tasks-month-cell.selected {
    background: var(--color-tertiary-soft);
  }

  .month-cell-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  .month-day-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 24px;
    height: 24px;
    border: none;
    background: transparent;
    color: inherit;
    font-size: 0.75rem;
    font-weight: 700;
    line-height: 1;
    padding: 0.1rem 0.35rem;
    border-radius: 5px;
    cursor: pointer;
    transform: none;
  }

  .month-day-btn:hover {
    opacity: 1;
    transform: none;
    background: color-mix(in srgb, var(--color-secondary, #64748b) 10%, transparent);
  }

  .month-day-btn.today-pill {
    background: var(--color-tertiary);
    color: var(--color-on-primary);
  }

  .month-day-btn.today-pill:hover {
    background: var(--color-tertiary-hover);
  }

  .month-add-btn {
    width: 22px;
    height: 22px;
    padding: 0;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border: none;
    border-radius: 5px;
    background: transparent;
    color: var(--color-secondary, #64748b);
    font-size: 0.88rem;
    font-weight: 700;
    line-height: 1;
    cursor: pointer;
    opacity: 0.5;
    transform: none;
  }

  .tasks-month-cell:hover .month-add-btn {
    opacity: 1;
  }

  .month-add-btn:hover {
    opacity: 1;
    transform: none;
    background: color-mix(in srgb, var(--color-secondary, #64748b) 12%, transparent);
  }

  .month-cell-items {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
    min-width: 0;
  }

  .month-task-chip {
    display: block;
    width: 100%;
    text-align: left;
    font-size: 0.7rem;
    line-height: 1.3;
    padding: 0.14rem 0.35rem;
    border-radius: 4px;
    border: none;
    background: var(--color-accent-cobalt-soft);
    color: var(--color-accent-cobalt);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    cursor: pointer;
    transform: none;
  }

  .month-task-chip.prio-urgent {
    background: var(--color-accent-rose-soft);
    color: var(--color-accent-rose);
  }

  .month-task-chip.prio-high {
    background: var(--color-accent-amber-soft);
    color: var(--color-accent-amber);
  }

  :global(html[data-theme="dark"]) .month-task-chip,
  :global(html.dark) .month-task-chip {
    background: var(--color-accent-cobalt-soft);
    color: var(--color-accent-cobalt);
  }

  :global(html[data-theme="dark"]) .month-task-chip.prio-urgent,
  :global(html.dark) .month-task-chip.prio-urgent {
    background: var(--color-accent-rose-soft);
    color: var(--color-accent-rose);
  }

  :global(html[data-theme="dark"]) .month-task-chip.prio-high,
  :global(html.dark) .month-task-chip.prio-high {
    background: var(--color-accent-amber-soft);
    color: var(--color-accent-amber);
  }

  .month-more-btn {
    display: inline-flex;
    align-items: center;
    justify-content: flex-start;
    border: none;
    background: transparent;
    color: var(--color-tertiary);
    font-size: 0.68rem;
    font-weight: 600;
    line-height: 1.2;
    text-align: left;
    padding: 0;
    cursor: pointer;
    transform: none;
  }

  .tasks-empty {
    padding: 2.5rem 1rem;
    text-align: center;
    color: var(--color-secondary);
    border-radius: 12px;
    border: 1px dashed var(--color-border-strong);
    background: var(--color-surface-subtle);
  }

  .tasks-empty.small {
    padding: 1rem;
  }

  .tasks-empty-cta {
    margin-top: 0.6rem;
    padding: 0.45rem 0.9rem;
    border-radius: 8px;
    border: none;
    background: var(--color-tertiary);
    color: var(--color-on-primary);
    font-weight: 600;
    cursor: pointer;
  }

  /* Reschedule Popover */
  .reschedule-popover {
    position: fixed;
    inset: auto;
    margin: 0;
    width: 240px;
    padding: 0.75rem;
    border-radius: 12px;
    border: 1px solid var(--color-border, #cbd5e1);
    background: var(--color-surface, #ffffff);
    color: var(--color-primary, #0f172a);
    box-shadow: 0 12px 32px rgba(15, 23, 42, 0.22);
    display: none;
    flex-direction: column;
    gap: 0.55rem;
    z-index: 1200;
  }

  .reschedule-popover:popover-open {
    display: flex;
  }

  :global(html[data-theme="dark"]) .reschedule-popover,
  :global(html.dark) .reschedule-popover {
    background: var(--color-surface);
    border-color: var(--color-border-strong);
    color: var(--color-primary);
  }

  .resched-header {
    font-size: 0.78rem;
    font-weight: 700;
    color: var(--color-secondary, #64748b);
  }

  .resched-actions {
    display: flex;
    flex-direction: column;
    gap: 0.3rem;
  }

  .resched-opt,
  .resched-clear-btn {
    width: 100%;
    text-align: left;
    padding: 0.35rem 0.55rem;
    border-radius: 7px;
    border: 1px solid var(--color-border, #e2e8f0);
    background: transparent;
    color: inherit;
    font-size: 0.8rem;
    font-weight: 600;
    line-height: 1.25;
    cursor: pointer;
    transform: none;
  }

  .resched-opt:hover {
    background: var(--color-tertiary-soft);
    border-color: var(--color-tertiary);
    opacity: 1;
    transform: none;
  }

  .resched-clear-btn {
    color: #dc2626;
    justify-content: center;
    text-align: center;
  }

  .resched-custom-row {
    display: flex;
    gap: 0.35rem;
  }

  .resched-date-input {
    flex: 1;
    min-width: 0;
    height: 32px;
    padding: 0 0.45rem;
    border-radius: 7px;
    border: 1px solid var(--color-border, #cbd5e1);
    background: var(--color-neutral, #f8fafc);
    color: inherit;
    font-size: 0.8rem;
    color-scheme: light;
  }

  :global(html[data-theme="dark"]) .resched-date-input,
  :global(html.dark) .resched-date-input {
    background: #09090b;
    border-color: rgba(255, 255, 255, 0.15);
    color: #f8fafc;
    color-scheme: dark;
  }

  .resched-apply-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    height: 32px;
    padding: 0 0.65rem;
    border-radius: 7px;
    border: none;
    background: var(--color-tertiary);
    color: var(--color-on-primary);
    font-size: 0.8rem;
    font-weight: 600;
    line-height: 1;
    cursor: pointer;
  }

  @media (max-width: 679px) {
    .tasks-toolbar,
    :global(html[data-theme="dark"]) .tasks-toolbar,
    :global(html.dark) .tasks-toolbar {
      padding: 0.55rem 0.75rem;
      border: none;
      border-bottom: 1px solid var(--color-border);
      border-radius: 0;
      background: var(--color-surface);
    }

    .tasks-mobile-toolbar {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      width: 100%;
      min-width: 0;
    }

    .tasks-scope-tablist,
    .tasks-toolbar-controls {
      display: none;
    }

    .task-card {
      --task-card-pt: 0.7rem;
      --task-card-px: 0.75rem;
      --task-card-pb: 0.7rem;
      padding: var(--task-card-pt) var(--task-card-px) var(--task-card-pb);
    }

    .task-card-main {
      gap: 0.55rem;
    }

    .tasks-month-grid {
      grid-template-rows: repeat(var(--month-rows, 5), minmax(68px, 1fr));
      grid-auto-rows: minmax(68px, 1fr);
    }

    .tasks-month-cell {
      padding: 0.25rem;
    }

    .month-day-btn {
      min-width: 20px;
      height: 20px;
      padding: 0.05rem 0.25rem;
      font-size: 0.7rem;
    }

    .month-add-btn {
      width: 18px;
      height: 18px;
      font-size: 0.78rem;
    }
  }
</style>
