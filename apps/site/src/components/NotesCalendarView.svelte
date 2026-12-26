<script lang="ts">
  import { onDestroy, onMount } from "svelte"
  import { createTranslator, type Locale, localeToDateLocale } from "../lib/i18n"
  import type { MemoItem } from "../lib/models/memos"
  import {
    type CompactLunarCell,
    formatCompactLunarCell,
    getDayLunarAlmanac,
    solarToLunar,
  } from "../lib/lunar/vietnameseLunar"
  import { MR_STATUS_META } from "../lib/relationships/peopleHelpers"
  import type { ProjectedScheduleOccurrence } from "../lib/relationships/scheduleResolver"
  import { stripMarkdownForPreview } from "../lib/notes/attachments"
  import { createLinkHoverController, type LinkHoverTarget } from "../lib/notes/linkPreview"
  import {
    allDayOccurrencesOnDate,
    assignEventColors,
    CALENDAR_EVENT_HUES,
    CALENDAR_ROW_METRICS_COMPACT,
    CALENDAR_ROW_METRICS_DESKTOP,
    chunkCalendarWeeks,
    collectAllDaySpans,
    dateInRange,
    estimateCalendarRowHeight,
    eventHueFor,
    layoutCalendarWeeksDynamic,
    normalizeDateRange,
    scheduleColorIdentity,
    timedOccurrencesByDate,
  } from "../lib/notes/calendarLayout"
  import { getMemoCalendarDateKeys, sortMemos } from "../lib/notes/listing"
  import type { TaskDropPosition } from "../lib/notes/taskList"
  import { attachTaskReorder } from "../lib/notes/taskReorder"
  import {
    formatDueBadgeLabel,
    formatGeoDisplay,
    type MemoGeoMeta,
    resolveMemoTaskSummary,
  } from "../lib/notes/metadata"
  import { type ExternalEventsData, fetchExternalEvents, patchSubscription } from "../lib/sync/client"
  import {
    type ExternalCalendarRef,
    type ExternalOccurrence,
    isExternalOccurrence,
  } from "../lib/sync/model"
  import { toast } from "../lib/toast"
  import { copyToClipboard } from "../lib/ui/overlay"
  import LinkHoverCard from "./LinkHoverCard.svelte"
  import CalendarLegend from "./sync/CalendarLegend.svelte"
  import ExternalEventDialog from "./sync/ExternalEventDialog.svelte"
  import VirtualWindow from "./VirtualWindow.svelte"

  interface Props {
    year: number
    month: number
    memos: MemoItem[]
    heatmap: Record<string, number>
    hasNonDateFilters: boolean
    isLoading: boolean
    copiedContentNoteId?: string | null
    onPrevMonth: () => void
    onNextMonth: () => void
    onGoToday: () => void
    onViewMemo?: (memo: MemoItem) => void
    onEditMemo: (memo: MemoItem) => void
    onCopyMemo?: (memo: MemoItem) => void | Promise<unknown>
    onOpenDateInTimeline: (dateStr: string) => void
    renderMemoHtml: (content: string) => string
    onContentClick?: (e: MouseEvent, memo: MemoItem) => void
    onReorderTask?: (
      memo: MemoItem,
      fromIndex: number,
      targetIndex: number,
      position: TaskDropPosition,
    ) => Promise<void> | void
    selectedDate?: string | null
    onSelectedDateChange?: (dateStr: string | null) => void
    hasUpperModalOpen?: boolean
    onOpenLunarLookup?: (dateStr: string) => void
    onCreateNoteOnDate?: (dateStr: string, prefillMarkdown?: string) => void
    scheduleOccurrences?: ProjectedScheduleOccurrence[]
    onOpenScheduleItem?: (occurrence: ProjectedScheduleOccurrence) => void
    onOpenPerson?: (personId: string) => void
    onCreateMrOnDate?: (dateStr: string) => void
    onCreateEventOnRange?: (startDateStr: string, endDateStr: string) => void
    onOpenDiaryOnDate?: (dateStr: string) => void
    locale: Locale
  }

  const {
    year,
    month,
    memos,
    heatmap,
    hasNonDateFilters,
    isLoading,
    copiedContentNoteId = null,
    onPrevMonth,
    onNextMonth,
    onGoToday,
    onViewMemo,
    onEditMemo,
    onCopyMemo,
    onOpenDateInTimeline,
    renderMemoHtml,
    onContentClick,
    onReorderTask,
    selectedDate = undefined,
    onSelectedDateChange,
    hasUpperModalOpen = false,
    onOpenLunarLookup,
    onCreateNoteOnDate,
    scheduleOccurrences = [],
    onOpenScheduleItem,
    onOpenPerson,
    onCreateMrOnDate,
    onCreateEventOnRange,
    onOpenDiaryOnDate,
    locale,
  }: Props = $props()

  const translator = $derived(createTranslator(locale))
  const t = $derived(translator.t)

  const SHOW_LUNAR_STORAGE_KEY = "notes_calendar_show_lunar"
  let showLunar = $state(true)
  let showDayHoangDao = $state(false)

  onMount(() => {
    try {
      const saved = localStorage.getItem(SHOW_LUNAR_STORAGE_KEY)
      if (saved === "false") {
        showLunar = false
      }
    } catch {}
  })

  function toggleShowLunar() {
    showLunar = !showLunar
    try {
      localStorage.setItem(SHOW_LUNAR_STORAGE_KEY, String(showLunar))
    } catch {}
  }

  let localCopiedId = $state<string | null>(null)
  let localCopyTimer: ReturnType<typeof setTimeout> | undefined
  let linkHoverTarget = $state<LinkHoverTarget | null>(null)

  const linkHoverController = createLinkHoverController({
    isDisabled: () => hasUpperModalOpen || !selectedDateStr,
    onChange: (target) => {
      linkHoverTarget = target
    },
  })

  const calendarTaskReorderAttachment = attachTaskReorder({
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

  async function handleCopyMemo(memo: MemoItem) {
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
    } else {
      toast.error("Failed to copy note")
    }
  }

  onDestroy(() => {
    if (localCopyTimer) clearTimeout(localCopyTimer)
  })

  let internalSelectedDate = $state<string | null>(null)
  const selectedDateStr = $derived(
    selectedDate !== undefined ? selectedDate : internalSelectedDate,
  )

  function setSelectedDate(dateStr: string | null) {
    if (!dateStr) {
      linkHoverController.dismiss()
    }
    showDayHoangDao = false
    if (selectedDate === undefined) {
      internalSelectedDate = dateStr
    }
    onSelectedDateChange?.(dateStr)
  }

  const todayDateStr = $derived.by(() => {
    const now = new Date()
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`
  })

  const monthTitle = $derived.by(() =>
    new Date(year, month, 1).toLocaleDateString("en-US", {
      month: "long",
      year: "numeric",
    }),
  )

  const isViewingCurrentMonth = $derived.by(() => {
    const now = new Date()
    return year === now.getFullYear() && month === now.getMonth()
  })

  const memosByDate = $derived.by(() => {
    const grouped: Record<string, MemoItem[]> = {}
    for (const m of sortMemos(memos)) {
      if (m.isArchived) continue
      for (const key of getMemoCalendarDateKeys(m)) {
        if (!grouped[key]) grouped[key] = []
        grouped[key].push(m)
      }
    }
    return grouped
  })

  function buildDateNotePrefill(dateStr: string): string {
    const almanac = getDayLunarAlmanac(dateStr)
    if (!almanac) return `📅 ${dateStr}\n`
    const holidaySuffix = almanac.lunarHoliday ? ` · ${almanac.lunarHoliday}` : ""
    return `📅 ${dateStr} (${almanac.lunarShortLabel} ÂL · ${almanac.canChiYear}${holidaySuffix})\n`
  }

  // Events from followed calendars (workstream E): read-only, loaded for the
  // weeks on screen, drawn alongside the owner's own. Empty while sync is off.
  let externalEvents = $state.raw<ExternalEventsData>({ enabled: false, calendars: [], occurrences: [] })
  let externalDetail = $state<ExternalOccurrence | null>(null)
  let externalBusyId = $state<string | null>(null)
  let externalRequest = 0
  let externalFailed = $state(false)

  async function loadExternalEvents(y: number, m: number) {
    const request = ++externalRequest
    const pad = (value: number) => String(value).padStart(2, "0")
    const from = new Date(Date.UTC(y, m, 1 - 7))
    const to = new Date(Date.UTC(y, m, 1 + 42))
    const key = (date: Date) =>
      `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`
    const data = await fetchExternalEvents(key(from), key(to))
    if (request !== externalRequest) return
    externalFailed = data.failed === true
    // Keep the calendar list on failure; the old month's events do not belong here.
    externalEvents = data.failed ? { ...externalEvents, occurrences: [] } : data
  }

  // Loading is a side effect of the month on screen.
  $effect(() => {
    void loadExternalEvents(year, month)
  })

  async function toggleExternalCalendar(calendar: ExternalCalendarRef) {
    if (externalBusyId) return
    externalBusyId = calendar.id
    const result = await patchSubscription(calendar.id, { showInCalendar: !calendar.showInCalendar })
    externalBusyId = null
    if (!result.ok) {
      toast.error(t("sync.calendar.toggleFailed"))
      return
    }
    await loadExternalEvents(year, month)
  }

  const allOccurrences = $derived(
    externalEvents.occurrences.length > 0
      ? [...scheduleOccurrences, ...externalEvents.occurrences]
      : scheduleOccurrences,
  )

  const scheduleByDate = $derived.by(() => {
    const grouped: Record<string, ProjectedScheduleOccurrence[]> = {}
    for (const occ of allOccurrences) {
      if (!grouped[occ.occurrenceDateStr]) grouped[occ.occurrenceDateStr] = []
      grouped[occ.occurrenceDateStr]!.push(occ)
    }
    return grouped
  })

  const allDaySpans = $derived(collectAllDaySpans(allOccurrences))
  const timedByDate = $derived(timedOccurrencesByDate(allOccurrences))

  // One colour per event: stable for that event, and never shared by events that
  // overlap or run back to back (those bars used to be indistinguishable).
  // External events keep their calendar's colour and take no part in this.
  const eventColors = $derived(
    assignEventColors(allDaySpans.filter((span) => !isExternalOccurrence(span.occurrence))),
  )

  function hueOf(occ: ProjectedScheduleOccurrence): number | null {
    if (isExternalOccurrence(occ)) return CALENDAR_EVENT_HUES[occ.color ?? 0] ?? null
    return eventHueFor(occ, eventColors)
  }

  /** Name of the followed calendar an occurrence comes from, else `undefined`. */
  function externalName(occ: ProjectedScheduleOccurrence): string | undefined {
    return isExternalOccurrence(occ) ? occ.external.calendarName : undefined
  }

  function occTitle(occ: ProjectedScheduleOccurrence): string {
    return occ.title || (isExternalOccurrence(occ) ? t("sync.calendar.untitled") : "")
  }

  // Pointing at one segment of an event marks its other segments on other week rows.
  let linkedEvent = $state<string | null>(null)

  function spanTooltip(startDateStr: string, endDateStr: string, title: string): string {
    if (endDateStr === startDateStr) return `${title} · ${startDateStr} · All day`
    const days =
      Math.round(
        (Date.parse(`${endDateStr}T00:00:00Z`) - Date.parse(`${startDateStr}T00:00:00Z`)) /
          86_400_000,
      ) + 1
    return `${title} · ${startDateStr} → ${endDateStr} · ${days} days`
  }

  interface FullCalendarCell {
    day: number
    dateStr: string
    isCurrentMonth: boolean
    isToday: boolean
    notes: MemoItem[]
    scheduleItems: ProjectedScheduleOccurrence[]
    count: number
    lunar: CompactLunarCell
  }

  const calendarCells = $derived.by(() => {
    const firstDayOfWeek = new Date(year, month, 1).getDay()
    const daysInMonth = new Date(year, month + 1, 0).getDate()
    const daysInPrevMonth = new Date(year, month, 0).getDate()
    const cells: FullCalendarCell[] = []

    const buildCell = (y: number, mZero: number, d: number, isCurrentMonth: boolean): FullCalendarCell => {
      const dateStr = `${y}-${String(mZero + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`
      const notes = memosByDate[dateStr] ?? []
      const daySchedule = scheduleByDate[dateStr] ?? []
      const count = hasNonDateFilters ? notes.length : Math.max(notes.length, heatmap[dateStr] ?? 0)
      const lunarInfo = solarToLunar(y, mZero + 1, d)
      const lunar = formatCompactLunarCell(lunarInfo, d === 1)
      return {
        day: d,
        dateStr,
        isCurrentMonth,
        isToday: dateStr === todayDateStr,
        notes,
        scheduleItems: daySchedule,
        count,
        lunar,
      }
    }

    for (let i = firstDayOfWeek - 1; i >= 0; i--) {
      const d = daysInPrevMonth - i
      const prevM = month === 0 ? 11 : month - 1
      const prevY = month === 0 ? year - 1 : year
      cells.push(buildCell(prevY, prevM, d, false))
    }

    for (let d = 1; d <= daysInMonth; d++) {
      cells.push(buildCell(year, month, d, true))
    }

    const trailing = (7 - (cells.length % 7)) % 7
    for (let d = 1; d <= trailing; d++) {
      const nextM = month === 11 ? 0 : month + 1
      const nextY = month === 11 ? year + 1 : year
      cells.push(buildCell(nextY, nextM, d, false))
    }

    return cells
  })

  const totalMonthNotes = $derived.by(() =>
    calendarCells.reduce((acc, cell) => (cell.isCurrentMonth ? acc + cell.count : acc), 0),
  )

  const weekRows = $derived(Math.max(1, Math.ceil(calendarCells.length / 7)))
  const calendarWeeks = $derived(chunkCalendarWeeks(calendarCells))

  let gridHeight = $state(0)
  let viewportWidth = $state(0)
  const isCompactViewport = $derived(viewportWidth > 0 && viewportWidth <= 899)
  const rowHeight = $derived(estimateCalendarRowHeight(gridHeight, weekRows, isCompactViewport))

  const weekLayouts = $derived.by(() =>
    layoutCalendarWeeksDynamic(
      calendarWeeks.map((week) =>
        week.map((cell) => ({
          dateStr: cell.dateStr,
          isToday: cell.isToday,
          hasHolidayPill: Boolean(showLunar && cell.lunar.holiday),
          timedCount: (timedByDate[cell.dateStr] ?? []).length,
          noteCount: cell.notes.length,
          unloadedNoteCount: Math.max(0, cell.count - cell.notes.length),
        })),
      ),
      allDaySpans,
      {
        rowHeight,
        metrics: isCompactViewport ? CALENDAR_ROW_METRICS_COMPACT : CALENDAR_ROW_METRICS_DESKTOP,
      },
    ),
  )

  let dragPointerId = $state<number | null>(null)
  let dragAnchorDate = $state<string | null>(null)
  let dragHoverDate = $state<string | null>(null)
  let dragMoved = $state(false)

  const dragRange = $derived.by(() => {
    if (!dragAnchorDate || !dragHoverDate || !dragMoved) return null
    return normalizeDateRange(dragAnchorDate, dragHoverDate)
  })

  function dateFromPointTarget(target: EventTarget | null): string | null {
    if (!(target instanceof Element)) return null
    return target.closest("[data-date]")?.getAttribute("data-date") ?? null
  }

  function dateFromPointer(e: PointerEvent): string | null {
    const fromTarget = dateFromPointTarget(e.target)
    if (fromTarget) return fromTarget
    const hit = document.elementFromPoint(e.clientX, e.clientY)
    const fromHit = dateFromPointTarget(hit)
    if (fromHit) return fromHit
    const band =
      (e.target instanceof Element ? e.target.closest(".cal-week-allday") : null) ??
      (hit instanceof Element ? hit.closest(".cal-week-allday") : null)
    if (!(band instanceof HTMLElement)) return null
    const rect = band.getBoundingClientRect()
    if (rect.width <= 0) return null
    const col = Math.min(6, Math.max(0, Math.floor(((e.clientX - rect.left) / rect.width) * 7)))
    const slot = band.querySelectorAll("[data-date]")[col]
    return slot?.getAttribute("data-date") ?? null
  }

  function resetDrag() {
    dragPointerId = null
    dragAnchorDate = null
    dragHoverDate = null
    dragMoved = false
  }

  function handleGridPointerDown(e: PointerEvent) {
    if (e.button !== 0) return
    const target = e.target
    if (target instanceof Element && target.closest("button, a, input, textarea, select")) return
    const dateStr = dateFromPointer(e)
    if (!dateStr) return
    dragPointerId = e.pointerId
    dragAnchorDate = dateStr
    dragHoverDate = dateStr
    dragMoved = false
    const grid = e.currentTarget
    if (grid instanceof HTMLElement) {
      grid.setPointerCapture(e.pointerId)
    }
  }

  function handleGridPointerMove(e: PointerEvent) {
    if (dragPointerId !== e.pointerId || !dragAnchorDate) return
    const dateStr = dateFromPointer(e)
    if (!dateStr) return
    if (dateStr !== dragAnchorDate) dragMoved = true
    dragHoverDate = dateStr
  }

  function handleGridPointerUp(e: PointerEvent) {
    if (dragPointerId !== e.pointerId) return
    const range = dragRange
    const moved = dragMoved
    const anchor = dragAnchorDate
    resetDrag()
    if (moved && range && onCreateEventOnRange) {
      onCreateEventOnRange(range.startDateStr, range.endDateStr)
      return
    }
    if (anchor) setSelectedDate(anchor)
  }

  function handleGridPointerCancel(e: PointerEvent) {
    if (dragPointerId !== e.pointerId) return
    resetDrag()
  }

  function openScheduleOccurrence(occ: ProjectedScheduleOccurrence) {
    // External events are read-only: they open their own details, never the editor.
    if (isExternalOccurrence(occ)) {
      externalDetail = occ
      return
    }
    if (occ.source === "birthday" && occ.personId) {
      onOpenPerson?.(occ.personId)
      return
    }
    onOpenScheduleItem?.(occ)
  }

  function dayTimedItems(dateStr: string): ProjectedScheduleOccurrence[] {
    return timedByDate[dateStr] ?? []
  }

  const selectedDayNotes = $derived.by(() => {
    if (!selectedDateStr) return []
    return memosByDate[selectedDateStr] ?? []
  })

  const selectedDaySchedule = $derived.by(() => {
    if (!selectedDateStr) return []
    const timed = timedByDate[selectedDateStr] ?? []
    const allDay = allDayOccurrencesOnDate(allDaySpans, selectedDateStr).map((span) => span.occurrence)
    return [...allDay, ...timed]
  })

  const selectedDayAlmanac = $derived(selectedDateStr ? getDayLunarAlmanac(selectedDateStr) : null)

  const selectedDateLabel = $derived.by(() => {
    if (!selectedDateStr) return ""
    const [y, m, d] = selectedDateStr.split("-").map(Number)
    if (!y || !m || !d) return selectedDateStr
    return new Date(y, m - 1, d).toLocaleDateString("en-US", {
      weekday: "long",
      month: "long",
      day: "numeric",
      year: "numeric",
    })
  })

  function getCellHeatLevel(count: number): number {
    if (count <= 0) return 0
    if (count === 1) return 1
    if (count <= 3) return 2
    if (count <= 8) return 3
    return 4
  }
</script>

<svelte:window
  bind:innerWidth={viewportWidth}
  onkeydown={(e) => {
    if (e.key !== "Escape" || hasUpperModalOpen || e.defaultPrevented) return
    // The external event's own dialog is on top: leave Escape to it.
    if (externalDetail) return
    if (dragPointerId !== null) {
      e.preventDefault()
      e.stopPropagation()
      resetDrag()
      return
    }
    if (selectedDateStr) {
      e.preventDefault()
      e.stopPropagation()
      setSelectedDate(null)
    }
  }}
/>

<section class="cal-view-shell" aria-label="Monthly Calendar View">
  <div class="cal-view-toolbar">
    <div class="cal-view-title-group">
      <h2 class="cal-view-heading">{monthTitle}</h2>
      <span class="cal-view-count">
        {totalMonthNotes} {totalMonthNotes === 1 ? "note" : "notes"}
      </span>
      {#if onCreateEventOnRange}
        <span class="cal-view-hint">Drag across days to add an event</span>
      {/if}
      {#if isLoading}
        <span class="cal-loading-pill">Loading…</span>
      {/if}
    </div>

    <div class="cal-view-controls">
      <button
        type="button"
        class={["cal-ctrl-lunar-btn", { active: showLunar }]}
        aria-pressed={showLunar}
        title={t("lunar.toggleDatesTitle")}
        onclick={toggleShowLunar}
      >
        <span aria-hidden="true">🌙</span>
        <span class="cal-ctrl-lunar-label">{t("lunar.navLabel")}</span>
      </button>
      {#if onOpenLunarLookup}
        <button
          type="button"
          class="cal-ctrl-icon-btn cal-ctrl-converter-btn"
          title={t("lunar.openTitle")}
          aria-label={t("lunar.openTitle")}
          onclick={() => onOpenLunarLookup(selectedDateStr ?? todayDateStr)}
        >
          ⇄
        </button>
      {/if}
      <button
        type="button"
        class="cal-ctrl-icon-btn"
        aria-label="Previous month"
        title="Previous month"
        onclick={onPrevMonth}
      >
        ‹
      </button>
      <button
        type="button"
        class="cal-ctrl-icon-btn"
        aria-label="Next month"
        title="Next month"
        onclick={onNextMonth}
      >
        ›
      </button>
      <button
        type="button"
        class="cal-ctrl-today-btn"
        disabled={isViewingCurrentMonth}
        onclick={onGoToday}
      >
        Today
      </button>
    </div>
  </div>

  {#if externalEvents.calendars.length > 0}
    <CalendarLegend
      calendars={externalEvents.calendars}
      label={t("sync.calendar.legend")}
      showTitle={t("sync.calendar.show")}
      hideTitle={t("sync.calendar.hide")}
      busyId={externalBusyId}
      onToggle={(calendar) => void toggleExternalCalendar(calendar)}
    />
  {/if}

  {#if externalFailed}
    <p class="cal-external-failed" role="status">
      {t("sync.calendar.loadFailed")}
      <button type="button" onclick={() => void loadExternalEvents(year, month)}>{t("sync.retry")}</button>
    </p>
  {/if}

  <div class="cal-view-board">
    <div class="cal-view-weekdays" aria-hidden="true">
      <span>SUN</span>
      <span>MON</span>
      <span>TUE</span>
      <span>WED</span>
      <span>THU</span>
      <span>FRI</span>
      <span>SAT</span>
    </div>

    <div
      class={["cal-view-grid", { "is-dragging": dragMoved }]}
      role="grid"
      tabindex="-1"
      aria-label="{monthTitle} notes"
      style:--cal-rows={weekRows}
      bind:clientHeight={gridHeight}
      onpointerdown={handleGridPointerDown}
      onpointermove={handleGridPointerMove}
      onpointerup={handleGridPointerUp}
      onpointercancel={handleGridPointerCancel}
    >
      {#each calendarWeeks as week, weekIndex (week[0]?.dateStr ?? weekIndex)}
        {@const layout = weekLayouts[weekIndex]}
        <div class={["cal-week", { "last-row": weekIndex === calendarWeeks.length - 1 }]} role="row">
          <div class="cal-week-heads">
            {#each week as cell, dayIndex (cell.dateStr)}
              <div
                class={[
                  "cal-day-head",
                  {
                    "other-month": !cell.isCurrentMonth,
                    today: cell.isToday,
                    weekend: dayIndex === 0 || dayIndex === 6,
                    "in-drag-range": Boolean(
                      dragRange &&
                        dateInRange(cell.dateStr, dragRange.startDateStr, dragRange.endDateStr),
                    ),
                  },
                ]}
                data-date={cell.dateStr}
                data-level={getCellHeatLevel(cell.count)}
                role="gridcell"
                tabindex="0"
                aria-label="{cell.dateStr} ({cell.lunar.shortTitle}): {cell.count} note{cell.count === 1 ? '' : 's'}"
                onkeydown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault()
                    setSelectedDate(cell.dateStr)
                  }
                }}
              >
                <div class="cal-cell-top">
                  <span class={["cal-cell-day", { "today-pill": cell.isToday }]}>{cell.day}</span>
                  <div class="cal-cell-top-right">
                    {#if showLunar}
                      <span
                        class="cal-cell-lunar"
                        data-mung1={cell.lunar.isMung1 || undefined}
                        data-ram={cell.lunar.isRam || undefined}
                        title={cell.lunar.shortTitle}
                      >
                        {cell.lunar.label}{#if cell.lunar.isRam}<span class="cal-ram-dot" aria-hidden="true">●</span>{/if}
                      </span>
                    {/if}
                    {#if cell.count > 1}
                      <span class="cal-cell-badge" title="{cell.count} notes">{cell.count}</span>
                    {/if}
                  </div>
                </div>
              </div>
            {/each}
          </div>

          {#if layout && layout.laneCount > 0}
            <div class="cal-week-allday" style:--lanes={layout.laneCount}>
              {#each week as cell, dayIndex (cell.dateStr)}
                <div
                  class={[
                    "cal-allday-slot",
                    {
                      "other-month": !cell.isCurrentMonth,
                      today: cell.isToday,
                      weekend: dayIndex === 0 || dayIndex === 6,
                      "in-drag-range": Boolean(
                        dragRange &&
                          dateInRange(cell.dateStr, dragRange.startDateStr, dragRange.endDateStr),
                      ),
                    },
                  ]}
                  data-date={cell.dateStr}
                  data-level={getCellHeatLevel(cell.count)}
                  style:grid-column={dayIndex + 1}
                  style:grid-row="1 / -1"
                ></div>
              {/each}
              {#each layout.bars as bar (bar.key)}
                {@const occ = bar.span.occurrence}
                {@const hue = hueOf(occ)}
                {@const identity = scheduleColorIdentity(occ)}
                <button
                  type="button"
                  class={[
                    "cal-span-bar",
                    {
                      "continues-left": bar.continuesLeft,
                      "continues-right": bar.continuesRight,
                      "is-linked": linkedEvent === identity,
                    },
                  ]}
                  data-source={occ.source}
                  data-colored={hue === null ? undefined : ""}
                  data-external={externalName(occ) === undefined ? undefined : ""}
                  title={spanTooltip(
                    bar.span.startDateStr,
                    bar.span.endDateStr,
                    externalName(occ) ? `${occTitle(occ)} · ${externalName(occ)}` : occ.title,
                  )}
                  style:--event-hue={hue}
                  style:grid-column="{bar.startCol + 1} / {bar.endCol + 2}"
                  style:grid-row={bar.lane + 1}
                  onpointerenter={() => (linkedEvent = identity)}
                  onpointerleave={() => (linkedEvent = null)}
                  onfocus={() => (linkedEvent = identity)}
                  onblur={() => (linkedEvent = null)}
                  onclick={(e) => {
                    e.stopPropagation()
                    openScheduleOccurrence(occ)
                  }}
                >
                  <span class="cal-span-bar-label">
                    {#if occ.source === "birthday"}🎂{:else if occ.source === "mr"}🤝{/if}
                    {occTitle(occ)}
                  </span>
                </button>
              {/each}
            </div>
          {/if}

          <div class="cal-week-bodies">
            {#each week as cell, dayIndex (cell.dateStr)}
              {@const timedItems = dayTimedItems(cell.dateStr)}
              {@const dayBody = layout?.dayBodies[cell.dateStr]}
              {@const visibleTimedCount = dayBody?.visibleTimedCount ?? timedItems.length}
              {@const visibleNoteCount = dayBody?.visibleNoteCount ?? cell.notes.length}
              {@const overflowCount = dayBody?.overflowCount ?? 0}
              <div
                class={[
                  "cal-day-body",
                  {
                    "other-month": !cell.isCurrentMonth,
                    today: cell.isToday,
                    weekend: dayIndex === 0 || dayIndex === 6,
                    "in-drag-range": Boolean(
                      dragRange &&
                        dateInRange(cell.dateStr, dragRange.startDateStr, dragRange.endDateStr),
                    ),
                  },
                ]}
                data-date={cell.dateStr}
                data-level={getCellHeatLevel(cell.count)}
              >
                <div class="cal-cell-snippets">
                  {#if showLunar && cell.lunar.holiday}
                    <span class="cal-lunar-holiday-pill" title={cell.lunar.holiday}>
                      🏮 {cell.lunar.holiday}
                    </span>
                  {/if}
                  {#each timedItems.slice(0, visibleTimedCount) as occ (occ.occurrenceKey)}
                    <button
                      type="button"
                      class="cal-schedule-chip"
                      data-source={occ.source}
                      data-external={externalName(occ) === undefined ? undefined : ""}
                      title="{occ.startTime ? `${occ.startTime} ` : ''}{occTitle(occ)}{externalName(occ) ? ` · ${externalName(occ)}` : ''}"
                      style:--event-hue={hueOf(occ)}
                      onclick={(e) => {
                        e.stopPropagation()
                        openScheduleOccurrence(occ)
                      }}
                    >
                      <span class="cal-schedule-dot" aria-hidden="true"></span>
                      {#if occ.startTime}
                        <span class="cal-schedule-time">{occ.startTime}</span>
                      {/if}
                      <span class="cal-schedule-title">
                        {#if occ.source === "mr"}🤝{/if}
                        {occTitle(occ)}
                      </span>
                    </button>
                  {/each}
                  {#each cell.notes.slice(0, visibleNoteCount) as memo (memo.id)}
                    <button
                      type="button"
                      class="cal-note-snippet"
                      title="Open note in right drawer"
                      onclick={(e) => {
                        e.stopPropagation()
                        ;(onViewMemo ?? onEditMemo)(memo)
                      }}
                    >
                      {stripMarkdownForPreview(memo.content, 72) || "Untitled note"}
                    </button>
                  {/each}
                  {#if overflowCount > 0}
                    <button
                      type="button"
                      class="cal-more-indicator"
                      onclick={(e) => {
                        e.stopPropagation()
                        setSelectedDate(cell.dateStr)
                      }}
                    >
                      +{overflowCount} more
                    </button>
                  {/if}
                </div>
              </div>
            {/each}
          </div>
        </div>
      {/each}
    </div>
  </div>
</section>

{#if selectedDateStr}
  <div
    class="cal-day-modal-backdrop"
    role="presentation"
    inert={hasUpperModalOpen}
  >
    <div
      class="cal-day-modal"
      role="dialog"
      tabindex="-1"
      aria-modal="true"
      aria-label="Notes on {selectedDateLabel}"
      onkeydown={(e) => {
        if (e.key === "Escape" && !hasUpperModalOpen) {
          e.preventDefault()
          e.stopPropagation()
          setSelectedDate(null)
          return
        }
        e.stopPropagation()
      }}
    >
      <div class="cal-day-modal-header">
        <div>
          <h3 class="cal-day-modal-title">{selectedDateLabel}</h3>
          <p class="cal-day-modal-sub">
            {selectedDayNotes.length} {selectedDayNotes.length === 1 ? "note" : "notes"} loaded
          </p>
        </div>
        <div class="cal-day-modal-actions">
          {#if onOpenDiaryOnDate}
            <button
              type="button"
              class="cal-day-mr-btn"
              title="Open Daily Diary for this date"
              onclick={() => {
                const target = selectedDateStr
                setSelectedDate(null)
                if (target) onOpenDiaryOnDate(target)
              }}
            >
              📔 Diary
            </button>
          {/if}
          {#if onCreateMrOnDate}
            <button
              type="button"
              class="cal-day-mr-btn"
              title="Schedule an MR appointment or Event on this date"
              onclick={() => {
                const target = selectedDateStr
                if (target) onCreateMrOnDate(target)
              }}
            >
              + MR / Event
            </button>
          {/if}
          {#if onCreateNoteOnDate}
            <button
              type="button"
              class="cal-day-new-btn"
              title="Create a scheduled note or reminder for this date"
              onclick={() => {
                const target = selectedDateStr
                if (target) onCreateNoteOnDate(target, buildDateNotePrefill(target))
              }}
            >
              + New
            </button>
          {/if}
          <button
            type="button"
            class="cal-day-timeline-btn"
            onclick={() => {
              const target = selectedDateStr
              setSelectedDate(null)
              if (target) onOpenDateInTimeline(target)
            }}
          >
            Open in Timeline ↗
          </button>
          <button
            type="button"
            class="cal-day-close-btn"
            aria-label="Close day notes"
            onclick={() => setSelectedDate(null)}
          >
            ✕
          </button>
        </div>
      </div>

      {#if selectedDayAlmanac}
        <div class="cal-day-almanac">
          <div class="cal-day-almanac-top">
            <div class="cal-day-almanac-main">
              <span class="cal-day-almanac-date">
                🌙 {selectedDayAlmanac.lunarShortLabel} ÂL
                <span class="cal-day-almanac-muted">
                  ({selectedDayAlmanac.lunarMonthLabel} {selectedDayAlmanac.monthLengthLabel} · Năm {selectedDayAlmanac.canChiYear})
                </span>
              </span>
              {#if selectedDayAlmanac.isMung1}
                <span class="cal-day-almanac-tag">Mùng 1</span>
              {:else if selectedDayAlmanac.isRam}
                <span class="cal-day-almanac-tag">Rằm</span>
              {/if}
              {#if selectedDayAlmanac.lunarHoliday}
                <span class="cal-day-almanac-tag">🏮 {selectedDayAlmanac.lunarHoliday}</span>
              {/if}
            </div>
            {#if onOpenLunarLookup && selectedDateStr}
              <button
                type="button"
                class="cal-day-almanac-lookup-btn"
                onclick={() => onOpenLunarLookup(selectedDateStr)}
              >
                ⇄ Next Years / Convert
              </button>
            {/if}
          </div>

          <div class="cal-day-almanac-meta">
            <span>Ngày <strong>{selectedDayAlmanac.canChiDay}</strong></span>
            <span>·</span>
            <span>Tháng <strong>{selectedDayAlmanac.canChiMonth}</strong></span>
            <span>·</span>
            <span>Tiết <strong>{selectedDayAlmanac.tietKhi}</strong></span>
            <button
              type="button"
              class="cal-day-hoang-dao-btn"
              aria-expanded={showDayHoangDao}
              onclick={() => (showDayHoangDao = !showDayHoangDao)}
            >
              {showDayHoangDao ? "▾" : "▸"} Giờ Hoàng Đạo
            </button>
          </div>

          {#if showDayHoangDao}
            <div class="cal-day-hoang-dao-chips">
              {#each selectedDayAlmanac.hoangDaoHours as slot (slot.chi)}
                <span class="cal-day-hd-chip">
                  <strong>{slot.chi}</strong> {slot.timeRange}
                </span>
              {/each}
            </div>
          {/if}
        </div>
      {/if}

      <div class="cal-day-modal-body" {@attach linkHoverController.attachContainer}>
        {#if selectedDaySchedule.length > 0}
          <section class="cal-day-schedule-block" aria-label="Appointments and events on this day">
            <h4 class="cal-day-schedule-heading">
              Appointments, Events & Birthdays ({selectedDaySchedule.length})
            </h4>
            <div class="cal-day-schedule-list">
              {#each selectedDaySchedule as occ (occ.occurrenceKey)}
                <button
                  type="button"
                  class="cal-day-schedule-row"
                  data-source={occ.source}
                  data-external={externalName(occ) === undefined ? undefined : ""}
                  onclick={() => {
                    if (isExternalOccurrence(occ)) {
                      externalDetail = occ
                    } else if (occ.source === "birthday" && occ.personId) {
                      setSelectedDate(null)
                      onOpenPerson?.(occ.personId)
                    } else {
                      onOpenScheduleItem?.(occ)
                    }
                  }}
                >
                  <span
                    class="cal-day-schedule-swatch"
                    style:--event-hue={hueOf(occ)}
                    data-source={occ.source}
                    aria-hidden="true"
                  ></span>
                  {#if occ.source !== "event"}
                    <span class="cal-day-schedule-icon" aria-hidden="true">
                      {occ.source === "birthday" ? "🎂" : "🤝"}
                    </span>
                  {/if}
                  <span class="cal-day-schedule-info">
                    <span class="cal-day-schedule-title">
                      {occTitle(occ)}
                      {#if externalName(occ)}
                        <span class="cal-day-schedule-external">{externalName(occ)}</span>
                      {/if}
                      {#if occ.yearsCount !== null}
                        <span class="cal-day-schedule-years">({occ.yearsCount})</span>
                      {/if}
                    </span>
                    <span class="cal-day-schedule-meta">
                      {#if occ.startTime}
                        {occ.startTime}{occ.endTime ? `–${occ.endTime}` : ""}
                      {:else}
                        All day
                      {/if}
                      {#if occ.spanEndDateStr > occ.spanStartDateStr}
                        · {occ.spanStartDateStr} → {occ.spanEndDateStr}
                      {/if}
                      {#if occ.lunarBadge}
                        · 🌙 {occ.lunarBadge}
                      {/if}
                      {#if occ.location}
                        · 📍 {occ.location}
                      {/if}
                      {#if occ.mrStatus && occ.source === "mr"}
                        · {MR_STATUS_META[occ.mrStatus].label}
                      {/if}
                    </span>
                  </span>
                </button>
              {/each}
            </div>
          </section>
        {/if}

        {#if isLoading && selectedDayNotes.length === 0}
          <div class="cal-day-empty">Loading notes…</div>
        {:else if selectedDayNotes.length === 0}
          <div class="cal-day-empty">
            <p class="cal-day-empty-text">No notes on this date yet.</p>
            {#if onCreateNoteOnDate && selectedDateStr}
              <button
                type="button"
                class="cal-day-empty-cta"
                onclick={() => onCreateNoteOnDate(selectedDateStr, buildDateNotePrefill(selectedDateStr))}
              >
                + Create note / reminder for this date
              </button>
            {/if}
          </div>
        {:else}
          <VirtualWindow
            items={selectedDayNotes}
            getKey={(memo) => memo.id}
            layout="list"
            estimateSize={180}
            gap={12}
            class="cal-day-notes-list"
          >
            {#snippet item(memo)}
            {@const isContentCopied =
              copiedContentNoteId === memo.id || localCopiedId === memo.id}
            {@const calTask = resolveMemoTaskSummary(memo)}
            {@const calDue = calTask.hasExplicitTaskMeta ? formatDueBadgeLabel(calTask) : ""}
            {@const calGeo = formatGeoDisplay((memo.metadata as { geo?: MemoGeoMeta } | null)?.geo)}
            <article class="cal-day-note-card">
              <div class="cal-day-note-meta">
                <div class="cal-day-note-meta-main">
                  <span class="cal-day-note-time">
                    {new Date(memo.createdAt).toLocaleTimeString("en-US", {
                      hour: "numeric",
                      minute: "2-digit",
                    })}
                  </span>
                  {#if calDue || calGeo || memo.isPinned || memo.space}
                    <div class="cal-day-note-badges">
                      {#if calDue}
                        <span class="cal-day-chip">📅 {calDue}</span>
                      {/if}
                      {#if calGeo}
                        <span class="cal-day-chip">📍 {calGeo}</span>
                      {/if}
                      {#if memo.isPinned}
                        <span class="cal-day-chip">📌 Pinned</span>
                      {/if}
                      {#if memo.space}
                        <span class="cal-day-chip">{memo.space}</span>
                      {/if}
                    </div>
                  {/if}
                </div>
                <div class="cal-day-note-actions" role="group" aria-label="Note actions">
                  <button
                    type="button"
                    class={["cal-day-edit-btn", { copied: isContentCopied }]}
                    title={isContentCopied ? "Note copied to clipboard!" : "Copy note"}
                    onclick={() => void handleCopyMemo(memo)}
                  >
                    {isContentCopied ? "✓ Copied" : "Copy"}
                  </button>
                  {#if onViewMemo}
                    <button
                      type="button"
                      class="cal-day-edit-btn"
                      title="Open note in right drawer"
                      onclick={() => onViewMemo(memo)}
                    >
                      View
                    </button>
                  {/if}
                  <button
                    type="button"
                    class="cal-day-edit-btn"
                    onclick={() => onEditMemo(memo)}
                  >
                    Edit
                  </button>
                </div>
              </div>
              <!-- svelte-ignore a11y_click_events_have_key_events -->
              <!-- svelte-ignore a11y_no_static_element_interactions -->
              <div
                class="cal-day-note-content memo-html-content"
                data-memo-id={memo.id}
                {@attach calendarTaskReorderAttachment}
                onclick={(e) => onContentClick?.(e, memo)}
              >
                {@html renderMemoHtml(memo.content)}
              </div>
            </article>
            {/snippet}
          </VirtualWindow>
        {/if}
      </div>
    </div>
  </div>

  <LinkHoverCard
    target={linkHoverTarget}
    onPointerEnter={() => linkHoverController.handleCardEnter()}
    onPointerLeave={() => linkHoverController.handleCardLeave()}
    onDismiss={() => linkHoverController.dismiss()}
  />
{/if}

<ExternalEventDialog
  occurrence={externalDetail}
  dateLocale={localeToDateLocale(locale)}
  labels={{
    untitled: t("sync.calendar.untitled"),
    allDay: t("sync.event.allDay"),
    tentative: t("sync.event.tentative"),
    where: t("sync.event.where"),
    link: t("sync.event.link"),
    readOnly: t("sync.event.readOnly"),
    close: t("sync.event.close"),
    from: t("sync.event.from"),
  }}
  onClose={() => (externalDetail = null)}
/>

<style>
  .cal-external-failed {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
    margin: 0;
    padding: 0.5rem 0.85rem;
    font-size: 0.82rem;
    color: var(--color-secondary);
  }

  .cal-external-failed button {
    min-height: 40px;
    padding: 0 0.8rem;
    border: 1px solid var(--color-border-strong);
    border-radius: var(--radius-md, 6px);
    background: var(--color-surface);
    color: var(--color-primary);
    font: inherit;
    font-weight: 600;
    cursor: pointer;
  }

  .cal-view-shell {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-height: 540px;
    background: var(--color-surface, #ffffff);
    border: 1px solid var(--color-border, #e2e8f0);
    border-radius: 8px;
    overflow: hidden;
    box-shadow: 0 1px 4px rgba(15, 23, 42, 0.04);
  }

  :global(html[data-theme="dark"]) .cal-view-shell,
  :global(html.dark) .cal-view-shell {
    background: #18181b;
    border-color: rgba(255, 255, 255, 0.09);
  }

  .cal-view-toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    padding: 0.65rem 1.05rem;
    border-bottom: 1px solid var(--color-border, #e2e8f0);
    flex-shrink: 0;
  }

  :global(html[data-theme="dark"]) .cal-view-toolbar,
  :global(html.dark) .cal-view-toolbar {
    border-bottom-color: rgba(255, 255, 255, 0.08);
  }

  .cal-view-title-group {
    display: flex;
    align-items: center;
    gap: 0.65rem;
    flex-wrap: wrap;
  }

  .cal-view-heading {
    margin: 0;
    font-size: 1.15rem;
    font-weight: 700;
    color: var(--color-primary, #0f172a);
  }

  :global(html[data-theme="dark"]) .cal-view-heading,
  :global(html.dark) .cal-view-heading {
    color: #f8fafc;
  }

  .cal-view-count,
  .cal-loading-pill {
    font-size: 0.76rem;
    font-weight: 600;
    padding: 0.16rem 0.55rem;
    border-radius: 4px;
    background: color-mix(in srgb, var(--color-secondary, #64748b) 12%, transparent);
    color: var(--color-secondary, #64748b);
  }

  .cal-view-hint {
    font-size: 0.72rem;
    font-weight: 500;
    color: var(--color-secondary, #64748b);
  }

  .cal-view-controls {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
  }

  .cal-ctrl-icon-btn,
  .cal-ctrl-today-btn,
  .cal-ctrl-lunar-btn {
    position: relative;
    height: 30px;
    border-radius: 5px;
    border: 1px solid var(--color-border, #e2e8f0);
    background: var(--color-surface, #ffffff);
    color: var(--color-primary, #0f172a);
    font-size: 0.85rem;
    font-weight: 600;
    cursor: pointer;
    touch-action: manipulation;
    user-select: none;
    -webkit-user-select: none;
    transition:
      background-color 150ms ease,
      border-color 150ms ease,
      color 150ms ease,
      transform var(--duration-press) var(--ease-out);
  }

  .cal-ctrl-lunar-btn {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    padding: 0 0.6rem;
    font-size: 0.78rem;
  }

  .cal-ctrl-lunar-btn.active {
    border-color: color-mix(in srgb, var(--color-tertiary) 45%, transparent);
    background: var(--color-tertiary-soft);
    color: var(--color-tertiary);
  }

  .cal-ctrl-converter-btn {
    padding: 0;
  }

  /* Seamless hit area: extends half the 0.35rem gap beyond the 1px border box */
  .cal-ctrl-icon-btn::before,
  .cal-ctrl-today-btn::before {
    content: "";
    position: absolute;
    inset: calc(-0.175rem - 1px);
    border-radius: 0;
    pointer-events: inherit;
  }

  .cal-ctrl-icon-btn {
    width: 30px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: 1.1rem;
    line-height: 1;
  }

  .cal-ctrl-today-btn {
    padding: 0 0.75rem;
  }

  .cal-ctrl-icon-btn:hover,
  .cal-ctrl-today-btn:hover:not(:disabled) {
    background: color-mix(in srgb, var(--color-secondary, #64748b) 10%, transparent);
  }

  .cal-ctrl-today-btn:disabled {
    opacity: 0.45;
    cursor: default;
  }

  :global(html[data-theme="dark"]) .cal-ctrl-icon-btn,
  :global(html[data-theme="dark"]) .cal-ctrl-today-btn,
  :global(html[data-theme="dark"]) .cal-ctrl-lunar-btn,
  :global(html.dark) .cal-ctrl-icon-btn,
  :global(html.dark) .cal-ctrl-today-btn,
  :global(html.dark) .cal-ctrl-lunar-btn {
    background: #27272a;
    border-color: rgba(255, 255, 255, 0.1);
    color: #e2e8f0;
  }

  :global(html[data-theme="dark"]) .cal-ctrl-lunar-btn.active,
  :global(html.dark) .cal-ctrl-lunar-btn.active {
    background: var(--color-tertiary-soft);
    border-color: color-mix(in srgb, var(--color-tertiary) 50%, transparent);
    color: var(--color-tertiary);
  }

  .cal-view-board {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-height: 0;
  }

  .cal-view-weekdays {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    border-bottom: 1px solid var(--color-border, #e2e8f0);
    background: color-mix(in srgb, var(--color-secondary, #64748b) 4%, transparent);
    flex-shrink: 0;
  }

  .cal-view-weekdays span {
    padding: 0.4rem 0.65rem;
    font-size: 0.72rem;
    font-weight: 700;
    letter-spacing: 0.04em;
    color: var(--color-secondary, #64748b);
  }

  :global(html[data-theme="dark"]) .cal-view-weekdays,
  :global(html.dark) .cal-view-weekdays {
    border-bottom-color: rgba(255, 255, 255, 0.08);
    background: rgba(255, 255, 255, 0.02);
  }

  .cal-view-grid {
    display: grid;
    grid-template-rows: repeat(var(--cal-rows, 5), minmax(96px, 1fr));
    flex: 1;
    min-height: 0;
    touch-action: pan-y;
    user-select: none;
    -webkit-user-select: none;
  }

  .cal-view-grid.is-dragging {
    cursor: crosshair;
  }

  .cal-week {
    display: flex;
    flex-direction: column;
    min-height: 0;
    overflow: hidden;
    border-bottom: 1px solid var(--color-border, #e2e8f0);
  }

  .cal-week-heads,
  .cal-week-allday {
    flex-shrink: 0;
  }

  .cal-week-bodies {
    flex: 1;
    min-height: 0;
  }

  .cal-week.last-row {
    border-bottom: none;
  }

  :global(html[data-theme="dark"]) .cal-week,
  :global(html.dark) .cal-week {
    border-bottom-color: rgba(255, 255, 255, 0.07);
  }

  .cal-week-heads,
  .cal-week-bodies,
  .cal-week-allday {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
  }

  /* Lanes are 2px taller than the bars and have no gap or padding, so the day
     tint behind them (weekend, today, note density) runs unbroken down the column. */
  .cal-week-allday {
    grid-template-rows: repeat(var(--lanes, 1), 22px);
    gap: 0;
    padding: 0;
    min-width: 0;
    cursor: pointer;
  }

  .cal-allday-slot {
    min-width: 0;
    border-right: 1px solid var(--color-border, #e2e8f0);
    cursor: pointer;
  }

  .cal-allday-slot:nth-child(7n) {
    border-right: none;
  }

  .cal-span-bar {
    position: relative;
    z-index: 1;
  }

  .cal-day-head,
  .cal-day-body {
    min-width: 0;
    min-height: 0;
    border-right: 1px solid var(--color-border, #e2e8f0);
    cursor: pointer;
    transition: background 0.15s ease;
  }

  .cal-day-head:nth-child(7n),
  .cal-day-body:nth-child(7n) {
    border-right: none;
  }

  :global(html[data-theme="dark"]) .cal-day-head,
  :global(html[data-theme="dark"]) .cal-day-body,
  :global(html.dark) .cal-day-head,
  :global(html.dark) .cal-day-body {
    border-right-color: rgba(255, 255, 255, 0.07);
  }

  .cal-day-head {
    padding: 0.4rem 0.55rem 0.2rem;
  }

  .cal-day-body {
    display: flex;
    flex-direction: column;
    padding: 0.15rem 0.45rem 0.4rem;
    overflow: hidden;
  }

  .cal-day-head.weekend,
  .cal-day-body.weekend,
  .cal-allday-slot.weekend {
    background: color-mix(in srgb, var(--color-secondary, #64748b) 4%, transparent);
  }

  /* Note-density tint. Neutral on purpose: colour on this grid now means "event". */
  .cal-day-head[data-level="1"],
  .cal-day-body[data-level="1"],
  .cal-allday-slot[data-level="1"] {
    background: color-mix(in srgb, var(--color-secondary, #64748b) 5%, transparent);
  }
  .cal-day-head[data-level="2"],
  .cal-day-body[data-level="2"],
  .cal-allday-slot[data-level="2"] {
    background: color-mix(in srgb, var(--color-secondary, #64748b) 9%, transparent);
  }
  .cal-day-head[data-level="3"],
  .cal-day-body[data-level="3"],
  .cal-allday-slot[data-level="3"] {
    background: color-mix(in srgb, var(--color-secondary, #64748b) 13%, transparent);
  }
  .cal-day-head[data-level="4"],
  .cal-day-body[data-level="4"],
  .cal-allday-slot[data-level="4"] {
    background: color-mix(in srgb, var(--color-secondary, #64748b) 18%, transparent);
  }

  .cal-day-head.today,
  .cal-day-body.today,
  .cal-allday-slot.today {
    background: color-mix(in srgb, var(--color-tertiary) 8%, transparent);
  }

  .cal-day-head.in-drag-range,
  .cal-day-body.in-drag-range,
  .cal-allday-slot.in-drag-range {
    background: color-mix(in srgb, var(--color-tertiary) 16%, transparent);
  }

  @media (hover: hover) and (pointer: fine) {
    .cal-day-head:hover,
    .cal-day-body:hover {
      background: color-mix(in srgb, var(--color-secondary, #64748b) 7%, transparent);
    }
  }

  .cal-day-head.other-month,
  .cal-day-body.other-month,
  .cal-allday-slot.other-month {
    opacity: 0.45;
  }

  .cal-span-bar {
    display: flex;
    align-items: center;
    min-width: 0;
    height: 20px;
    align-self: center;
    margin: 0 3px;
    padding: 0 0.45rem;
    border: none;
    border-radius: 5px;
    /* Fallback (birthdays): soft amber, so they read as a different kind of thing. */
    background: var(--color-accent-amber-soft, rgba(180, 83, 9, 0.12));
    color: var(--color-accent-amber, #b45309);
    font-size: 0.7rem;
    font-weight: 650;
    line-height: 20px;
    text-align: left;
    cursor: pointer;
    overflow: hidden;
    transition:
      background-color var(--duration-ui, 180ms) ease,
      transform var(--duration-press, 140ms) var(--ease-out, ease-out);
  }

  /* Events: a solid fill built from the event's hue. One lightness for all hues,
     set low enough that the label clears 4.5:1 on the lightest of them (teal). */
  .cal-span-bar[data-colored] {
    background: oklch(0.52 0.125 var(--event-hue));
    color: oklch(0.99 0.012 var(--event-hue));
  }

  .cal-span-bar[data-colored].is-linked {
    background: oklch(0.43 0.13 var(--event-hue));
  }

  :global(html[data-theme="dark"]) .cal-span-bar[data-colored],
  :global(html.dark) .cal-span-bar[data-colored] {
    background: oklch(0.46 0.105 var(--event-hue));
    color: oklch(0.96 0.025 var(--event-hue));
  }

  :global(html[data-theme="dark"]) .cal-span-bar[data-colored].is-linked,
  :global(html.dark) .cal-span-bar[data-colored].is-linked {
    background: oklch(0.56 0.12 var(--event-hue));
  }

  .cal-span-bar:active {
    transform: scale(0.985);
  }

  /* clip-path would cut an outline off, so focus is drawn inside the bar. */
  .cal-span-bar:focus-visible {
    outline: none;
    box-shadow: inset 0 0 0 2px var(--color-surface, #fff);
  }

  /* A bar that runs into the next week ends in a point; one that came from the
     previous week starts with a notch. Segments read as one ribbon. */
  .cal-span-bar.continues-right {
    margin-right: 0;
    padding-right: 0.7rem;
    border-top-right-radius: 0;
    border-bottom-right-radius: 0;
    clip-path: polygon(0 0, calc(100% - 7px) 0, 100% 50%, calc(100% - 7px) 100%, 0 100%);
  }

  .cal-span-bar.continues-left {
    margin-left: 0;
    padding-left: 0.8rem;
    border-top-left-radius: 0;
    border-bottom-left-radius: 0;
    clip-path: polygon(0 0, 100% 0, 100% 100%, 0 100%, 7px 50%);
  }

  .cal-span-bar.continues-left.continues-right {
    clip-path: polygon(
      0 0,
      calc(100% - 7px) 0,
      100% 50%,
      calc(100% - 7px) 100%,
      0 100%,
      7px 50%
    );
  }

  .cal-span-bar-label {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .cal-cell-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.25rem;
    flex-shrink: 0;
  }

  .cal-cell-top-right {
    display: inline-flex;
    align-items: center;
    gap: 0.28rem;
    min-width: 0;
    overflow: hidden;
  }

  .cal-cell-lunar {
    font-size: 0.67rem;
    font-weight: 500;
    color: var(--color-secondary, #706a60);
    line-height: 1;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .cal-cell-lunar[data-mung1="true"] {
    color: var(--color-tertiary);
    font-weight: 700;
  }

  .cal-cell-lunar[data-ram="true"] {
    color: var(--color-primary, #191918);
    font-weight: 700;
  }

  :global(html[data-theme="dark"]) .cal-cell-lunar[data-ram="true"],
  :global(html.dark) .cal-cell-lunar[data-ram="true"] {
    color: #f4f4f5;
  }

  .cal-ram-dot {
    font-size: 0.5rem;
    color: var(--color-tertiary);
    margin-left: 0.14rem;
    vertical-align: middle;
  }

  .cal-lunar-holiday-pill {
    display: block;
    flex-shrink: 0;
    font-size: 0.67rem;
    font-weight: 600;
    line-height: 1.25;
    padding: 0.12rem 0.32rem;
    border-radius: 4px;
    background: var(--color-tertiary-soft);
    color: var(--color-tertiary);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  /* Timed events: a dot in the event's colour, the time, then the title. All-day
     events own the solid fills, so the two kinds are easy to tell apart. */
  .cal-schedule-chip {
    display: flex;
    flex-shrink: 0;
    align-items: center;
    gap: 0.3rem;
    width: 100%;
    min-width: 0;
    text-align: left;
    border: none;
    border-radius: 4px;
    padding: 0.12rem 0.25rem;
    font-size: 0.68rem;
    font-weight: 600;
    line-height: 1.25;
    cursor: pointer;
    background: transparent;
    color: var(--color-primary, #191918);
    transition: background-color var(--duration-ui, 180ms) ease;
  }

  .cal-schedule-dot {
    flex: none;
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: oklch(0.6 0.14 var(--event-hue, 250));
  }

  .cal-schedule-time {
    flex: none;
    color: oklch(0.47 0.13 var(--event-hue, 250));
    font-variant-numeric: tabular-nums;
    font-weight: 700;
  }

  .cal-schedule-title {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  :global(html[data-theme="dark"]) .cal-schedule-dot,
  :global(html.dark) .cal-schedule-dot {
    background: oklch(0.7 0.13 var(--event-hue, 250));
  }

  :global(html[data-theme="dark"]) .cal-schedule-time,
  :global(html.dark) .cal-schedule-time {
    color: oklch(0.8 0.11 var(--event-hue, 250));
  }

  @media (hover: hover) and (pointer: fine) {
    .cal-schedule-chip:hover {
      background: oklch(0.56 0.125 var(--event-hue, 250) / 0.14);
    }
  }

  .cal-day-mr-btn {
    padding: 0.35rem 0.68rem;
    border-radius: 5px;
    border: 1px solid var(--color-border-strong);
    background: var(--color-surface);
    color: var(--color-primary);
    font-size: 0.78rem;
    font-weight: 600;
    cursor: pointer;
  }

  .cal-day-schedule-block {
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
  }

  .cal-day-schedule-heading {
    margin: 0;
    font-size: 0.73rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--color-secondary);
  }

  .cal-day-schedule-list {
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
  }

  .cal-day-schedule-row {
    display: flex;
    align-items: center;
    gap: 0.55rem;
    text-align: left;
    padding: 0.5rem 0.7rem;
    border-radius: 6px;
    border: 1px solid var(--color-border);
    background: var(--color-surface-subtle, #faf8f4);
    color: inherit;
    cursor: pointer;
  }

  .cal-day-schedule-row:hover {
    border-color: var(--color-tertiary);
  }

  :global(html[data-theme="dark"]) .cal-day-schedule-row,
  :global(html.dark) .cal-day-schedule-row {
    background: #222226;
    border-color: rgba(255, 255, 255, 0.08);
  }

  .cal-day-schedule-swatch {
    flex: none;
    width: 10px;
    height: 10px;
    border-radius: 3px;
    background: oklch(0.52 0.125 var(--event-hue, 250));
  }

  .cal-day-schedule-swatch[data-source="birthday"] {
    background: var(--color-accent-amber, #b45309);
  }

  :global(html[data-theme="dark"]) .cal-day-schedule-swatch:not([data-source="birthday"]),
  :global(html.dark) .cal-day-schedule-swatch:not([data-source="birthday"]) {
    background: oklch(0.62 0.12 var(--event-hue, 250));
  }

  .cal-day-schedule-icon {
    font-size: 1rem;
    flex-shrink: 0;
  }

  .cal-day-schedule-info {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .cal-day-schedule-title {
    font-size: 0.84rem;
    font-weight: 700;
  }

  .cal-day-schedule-years {
    color: var(--color-tertiary);
  }

  /* Feed text can be one very long word: wrap it inside the row. */
  .cal-day-schedule-row[data-external] .cal-day-schedule-info {
    min-width: 0;
    overflow-wrap: anywhere;
    white-space: normal;
  }

  /* Which followed calendar the row comes from. */
  .cal-day-schedule-external {
    display: inline-block;
    max-width: 100%;
    margin-left: 0.35rem;
    padding: 0.05rem 0.45rem;
    border-radius: 999px;
    background: var(--color-surface-subtle);
    color: var(--color-secondary);
    font-size: 0.66rem;
    font-weight: 700;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    vertical-align: middle;
  }

  .cal-day-schedule-meta {
    font-size: 0.74rem;
    color: var(--color-secondary);
  }

  .cal-cell-day {
    font-size: 0.78rem;
    font-weight: 700;
    color: var(--color-primary, #0f172a);
    line-height: 1;
  }

  :global(html[data-theme="dark"]) .cal-cell-day,
  :global(html.dark) .cal-cell-day {
    color: #e2e8f0;
  }

  .cal-cell-day.today-pill {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 22px;
    height: 22px;
    padding: 0 0.35rem;
    border-radius: 6px;
    background: var(--color-tertiary);
    color: var(--color-on-primary);
  }

  .cal-cell-badge {
    font-size: 0.68rem;
    font-weight: 700;
    padding: 0.08rem 0.38rem;
    border-radius: 4px;
    background: rgba(15, 23, 42, 0.1);
    color: var(--color-primary, #0f172a);
  }

  :global(html[data-theme="dark"]) .cal-cell-badge,
  :global(html.dark) .cal-cell-badge {
    background: rgba(255, 255, 255, 0.15);
    color: #f8fafc;
  }

  .cal-cell-snippets {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    min-width: 0;
    min-height: 0;
    flex: 1;
    overflow: hidden;
  }

  .cal-note-snippet {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    overflow: hidden;
    text-align: left;
    font-size: 0.74rem;
    line-height: 1.3;
    padding: 0.15rem 0.25rem;
    margin: 0 -0.25rem;
    border: none;
    border-radius: 4px;
    background: transparent;
    color: var(--color-primary, #1e293b);
    cursor: pointer;
    word-break: break-word;
    transform: none !important;
  }

  @media (hover: hover) and (pointer: fine) {
    .cal-note-snippet:hover {
      background: rgba(255, 255, 255, 0.55);
    }

    :global(html[data-theme="dark"]) .cal-note-snippet:hover,
    :global(html.dark) .cal-note-snippet:hover {
      background: rgba(255, 255, 255, 0.08);
    }
  }

  :global(html[data-theme="dark"]) .cal-note-snippet,
  :global(html.dark) .cal-note-snippet {
    color: #cbd5e1;
  }

  .cal-more-indicator {
    display: block;
    flex-shrink: 0;
    width: 100%;
    padding: 0;
    border: none;
    background: transparent;
    text-align: left;
    font-size: 0.7rem;
    font-weight: 600;
    line-height: 1.25;
    color: var(--color-tertiary);
    cursor: pointer;
  }

  :global(html[data-theme="dark"]) .cal-more-indicator,
  :global(html.dark) .cal-more-indicator {
    color: var(--color-tertiary);
  }

  /* Day Notes Modal */
  .cal-day-modal-backdrop {
    position: fixed;
    inset: 0;
    background: rgba(15, 23, 42, 0.52);
    backdrop-filter: blur(3px);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 1rem;
    z-index: 1000;
  }

  .cal-day-modal {
    width: min(680px, 100%);
    max-height: 82vh;
    display: flex;
    flex-direction: column;
    background: var(--color-surface, #ffffff);
    border: 1px solid var(--color-border, #e2e8f0);
    border-radius: 10px;
    overflow: hidden;
    box-shadow: 0 20px 50px rgba(0, 0, 0, 0.25);
  }

  :global(html[data-theme="dark"]) .cal-day-modal,
  :global(html.dark) .cal-day-modal {
    background: var(--color-surface);
    border-color: var(--color-border-strong);
  }

  .cal-day-modal-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    padding: 1rem 1.25rem;
    border-bottom: 1px solid var(--color-border, #e2e8f0);
  }

  :global(html[data-theme="dark"]) .cal-day-modal-header,
  :global(html.dark) .cal-day-modal-header {
    border-bottom-color: rgba(255, 255, 255, 0.08);
  }

  .cal-day-modal-title {
    margin: 0;
    font-size: 1rem;
    font-weight: 700;
  }

  .cal-day-modal-sub {
    margin: 0.15rem 0 0;
    font-size: 0.78rem;
    color: var(--color-secondary, #64748b);
  }

  .cal-day-modal-actions {
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }

  .cal-day-new-btn {
    padding: 0.35rem 0.7rem;
    border-radius: 5px;
    border: none;
    background: var(--color-tertiary);
    color: var(--color-on-primary, #ffffff);
    font-size: 0.78rem;
    font-weight: 600;
    cursor: pointer;
  }

  .cal-day-new-btn:hover {
    background: var(--color-tertiary-hover, #b03e26);
  }

  .cal-day-timeline-btn {
    padding: 0.35rem 0.7rem;
    border-radius: 5px;
    border: 1px solid var(--color-tertiary);
    background: var(--color-tertiary-soft);
    color: var(--color-tertiary);
    font-size: 0.78rem;
    font-weight: 600;
    cursor: pointer;
  }

  .cal-day-almanac {
    padding: 0.65rem 1.25rem;
    border-bottom: 1px solid var(--color-border, #e2e8f0);
    background: var(--color-surface-subtle, #faf8f4);
    display: flex;
    flex-direction: column;
    gap: 0.38rem;
  }

  :global(html[data-theme="dark"]) .cal-day-almanac,
  :global(html.dark) .cal-day-almanac {
    background: rgba(255, 255, 255, 0.03);
    border-bottom-color: rgba(255, 255, 255, 0.08);
  }

  .cal-day-almanac-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    flex-wrap: wrap;
  }

  .cal-day-almanac-main {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    flex-wrap: wrap;
    font-size: 0.82rem;
  }

  .cal-day-almanac-date {
    font-weight: 700;
    color: var(--color-tertiary);
  }

  .cal-day-almanac-muted {
    font-weight: 500;
    color: var(--color-secondary, #706a60);
  }

  .cal-day-almanac-tag {
    font-size: 0.7rem;
    font-weight: 700;
    padding: 0.1rem 0.45rem;
    border-radius: 4px;
    background: var(--color-tertiary-soft);
    color: var(--color-tertiary);
  }

  .cal-day-almanac-lookup-btn {
    border: 1px solid var(--color-border, #e2e8f0);
    background: var(--color-surface, #ffffff);
    color: var(--color-secondary, #706a60);
    border-radius: 6px;
    padding: 0.22rem 0.52rem;
    font-size: 0.73rem;
    font-weight: 600;
    cursor: pointer;
  }

  .cal-day-almanac-lookup-btn:hover {
    color: var(--color-primary, #191918);
    background: var(--color-surface-hover, #f0ebe1);
  }

  :global(html[data-theme="dark"]) .cal-day-almanac-lookup-btn,
  :global(html.dark) .cal-day-almanac-lookup-btn {
    background: #27272a;
    border-color: rgba(255, 255, 255, 0.12);
    color: #d4d4d8;
  }

  .cal-day-almanac-meta {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    flex-wrap: wrap;
    font-size: 0.75rem;
    color: var(--color-secondary, #706a60);
  }

  .cal-day-almanac-meta strong {
    color: var(--color-primary, #191918);
    font-weight: 600;
  }

  :global(html[data-theme="dark"]) .cal-day-almanac-meta strong,
  :global(html.dark) .cal-day-almanac-meta strong {
    color: #f4f4f5;
  }

  .cal-day-hoang-dao-btn {
    margin-left: 0.25rem;
    border: none;
    background: transparent;
    padding: 0;
    font-size: 0.74rem;
    font-weight: 600;
    color: var(--color-tertiary);
    cursor: pointer;
  }

  .cal-day-hoang-dao-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 0.3rem;
    padding-top: 0.15rem;
  }

  .cal-day-hd-chip {
    font-size: 0.71rem;
    padding: 0.14rem 0.45rem;
    border-radius: 5px;
    border: 1px solid var(--color-border, #e2e8f0);
    background: var(--color-surface, #ffffff);
    color: var(--color-secondary, #706a60);
    font-variant-numeric: tabular-nums;
  }

  .cal-day-hd-chip strong {
    color: var(--color-primary, #191918);
  }

  :global(html[data-theme="dark"]) .cal-day-hd-chip,
  :global(html.dark) .cal-day-hd-chip {
    background: #18181b;
    border-color: rgba(255, 255, 255, 0.1);
    color: #d4d4d8;
  }

  :global(html[data-theme="dark"]) .cal-day-hd-chip strong,
  :global(html.dark) .cal-day-hd-chip strong {
    color: #f8fafc;
  }

  .cal-day-close-btn {
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    width: 30px;
    height: 30px;
    padding: 0;
    border-radius: 5px;
    border: 1px solid var(--color-border, #e2e8f0);
    background: transparent;
    color: var(--color-secondary, #64748b);
    line-height: 1;
    cursor: pointer;
  }

  .cal-day-modal-body {
    flex: 1 1 auto;
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: 1rem 1.25rem;
    display: flex;
    flex-direction: column;
    gap: 0.85rem;
    background: var(--color-neutral, #f5f2eb);
    scrollbar-width: thin;
    scrollbar-color: color-mix(in srgb, var(--color-secondary) 45%, transparent) transparent;
    scrollbar-gutter: stable;
  }

  :global(html[data-theme="dark"]) .cal-day-modal-body,
  :global(html.dark) .cal-day-modal-body {
    background: var(--color-surface-subtle, #1b1a17);
  }

  .cal-day-modal-body::-webkit-scrollbar {
    width: 10px;
  }

  .cal-day-modal-body::-webkit-scrollbar-track {
    background: transparent;
  }

  .cal-day-modal-body::-webkit-scrollbar-thumb {
    background: color-mix(in srgb, var(--color-secondary) 36%, transparent);
    background-clip: padding-box;
    border: 3px solid transparent;
    border-radius: 9999px;
  }

  .cal-day-modal-body::-webkit-scrollbar-thumb:hover {
    background: color-mix(in srgb, var(--color-secondary) 58%, transparent);
    background-clip: padding-box;
  }

  .cal-day-empty {
    text-align: center;
    padding: 2rem 1rem;
    color: var(--color-secondary, #64748b);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.75rem;
  }

  .cal-day-empty-text {
    margin: 0;
  }

  .cal-day-empty-cta {
    padding: 0.45rem 0.9rem;
    border-radius: 5px;
    border: none;
    background: var(--color-tertiary);
    color: var(--color-on-primary, #ffffff);
    font-size: 0.8rem;
    font-weight: 600;
    cursor: pointer;
  }

  .cal-day-empty-cta:hover {
    background: var(--color-tertiary-hover, #b03e26);
  }

  :global(.cal-day-notes-list) {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
  }

  .cal-day-note-card {
    flex: 0 0 auto;
    padding: 0.85rem 1rem;
    border: 1px solid var(--color-border, #e2e8f0);
    border-radius: 6px;
    background: var(--color-surface, #ffffff);
    overflow: hidden;
  }

  :global(html[data-theme="dark"]) .cal-day-note-card,
  :global(html.dark) .cal-day-note-card {
    border-color: rgba(255, 255, 255, 0.08);
    background: var(--color-surface);
  }

  .cal-day-note-meta {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 0.65rem;
    margin-bottom: 0.55rem;
  }

  .cal-day-note-meta-main {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.4rem 0.5rem;
    min-width: 0;
    flex: 1;
  }

  .cal-day-note-time {
    font-size: 0.75rem;
    font-weight: 600;
    color: var(--color-secondary, #64748b);
  }

  .cal-day-note-badges {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.4rem;
  }

  .cal-day-chip {
    font-size: 0.72rem;
    padding: 0.12rem 0.45rem;
    border-radius: 4px;
    background: color-mix(in srgb, var(--color-secondary, #64748b) 12%, transparent);
    color: var(--color-secondary, #64748b);
  }

  .cal-day-note-actions {
    display: inline-flex;
    align-items: stretch;
    flex-shrink: 0;
    margin: -0.85rem -1rem 0 0;
    border-left: 1px solid var(--color-border, #e2e8f0);
    border-bottom: 1px solid var(--color-border, #e2e8f0);
    border-bottom-left-radius: 10px;
    background: var(--color-surface, #ffffff);
    overflow: hidden;
  }

  :global(html[data-theme="dark"]) .cal-day-note-actions,
  :global(html.dark) .cal-day-note-actions {
    background: #27272a;
    border-color: rgba(255, 255, 255, 0.08);
  }

  .cal-day-edit-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-height: 32px;
    padding: 0.45rem 0.9rem;
    border: none;
    border-radius: 0;
    background: transparent;
    color: inherit;
    font-size: 0.78rem;
    font-weight: 600;
    line-height: 1.2;
    cursor: pointer;
    transition: background-color 0.15s ease, color 0.15s ease;
  }

  .cal-day-edit-btn + .cal-day-edit-btn {
    border-left: 1px solid var(--color-border, #e2e8f0);
  }

  .cal-day-edit-btn:hover {
    background: color-mix(in srgb, var(--color-neutral, #f1f5f9) 80%, var(--color-border, #cbd5e1));
  }

  .cal-day-edit-btn:focus-visible {
    outline: 2px solid var(--color-primary, #3b82f6);
    outline-offset: -2px;
  }

  :global(html[data-theme="dark"]) .cal-day-edit-btn + .cal-day-edit-btn,
  :global(html.dark) .cal-day-edit-btn + .cal-day-edit-btn {
    border-left-color: rgba(255, 255, 255, 0.08);
  }

  :global(html[data-theme="dark"]) .cal-day-edit-btn:hover,
  :global(html.dark) .cal-day-edit-btn:hover {
    background: rgba(255, 255, 255, 0.08);
  }

  .cal-day-edit-btn.copied {
    background: rgba(16, 185, 129, 0.14);
    color: #059669;
  }

  :global(html[data-theme="dark"]) .cal-day-edit-btn.copied,
  :global(html.dark) .cal-day-edit-btn.copied {
    background: rgba(16, 185, 129, 0.2);
    color: #6ee7b7;
  }

  @media (max-width: 899px) {
    .cal-view-shell {
      min-height: 0;
      height: 100%;
      flex: 1 1 0;
      border-radius: 6px;
    }

    .cal-view-toolbar {
      padding: 0.42rem 0.65rem;
      gap: 0.45rem;
    }

    .cal-view-title-group {
      gap: 0.4rem;
      flex-wrap: nowrap;
      min-width: 0;
    }

    .cal-view-heading {
      font-size: 0.95rem;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .cal-view-count,
    .cal-loading-pill {
      font-size: 0.68rem;
      padding: 0.1rem 0.42rem;
      white-space: nowrap;
      flex-shrink: 0;
    }

    .cal-view-controls {
      gap: 0.25rem;
      flex-shrink: 0;
    }

    .cal-ctrl-icon-btn,
    .cal-ctrl-today-btn {
      height: 28px;
    }

    .cal-ctrl-icon-btn {
      width: 28px;
      font-size: 1rem;
    }

    .cal-ctrl-today-btn {
      padding: 0 0.55rem;
      font-size: 0.76rem;
    }

    .cal-view-weekdays span {
      padding: 0.26rem 0.15rem;
      font-size: 0.64rem;
      text-align: center;
    }

    .cal-view-grid {
      grid-template-rows: repeat(var(--cal-rows, 5), minmax(0, 1fr));
      flex: 1 1 0;
      min-height: 0;
    }

    .cal-day-head {
      padding: 0.2rem 0.25rem 0.1rem;
    }

    .cal-day-body {
      padding: 0.08rem 0.2rem 0.2rem;
    }

    .cal-week-allday {
      grid-template-rows: repeat(var(--lanes, 1), 18px);
    }

    .cal-span-bar {
      height: 16px;
      margin: 0 2px;
      font-size: 0.6rem;
      line-height: 16px;
      padding: 0 0.25rem;
      border-radius: 4px;
    }

    .cal-span-bar.continues-right {
      padding-right: 0.5rem;
    }

    .cal-span-bar.continues-left {
      padding-left: 0.55rem;
    }

    .cal-view-hint {
      display: none;
    }

    .cal-cell-day {
      font-size: 0.72rem;
    }

    .cal-cell-day.today-pill {
      min-width: 19px;
      height: 19px;
      padding: 0 0.25rem;
      border-radius: 5px;
    }

    .cal-cell-badge {
      font-size: 0.62rem;
      padding: 0.04rem 0.3rem;
    }

    .cal-cell-snippets {
      gap: 0.12rem;
    }

    .cal-note-snippet {
      font-size: 0.65rem;
      line-height: 1.2;
      padding: 0.06rem 0.18rem;
      margin: 0 -0.12rem;
      -webkit-line-clamp: 1;
      line-clamp: 1;
    }

    .cal-more-indicator {
      font-size: 0.62rem;
      line-height: 1.1;
    }
  }

  @media (max-width: 679px) {
    .cal-day-modal-backdrop {
      padding: 0;
      align-items: stretch;
      justify-content: stretch;
    }

    .cal-day-modal {
      width: 100%;
      max-width: 100%;
      height: 100%;
      max-height: 100dvh;
      border-radius: 0;
      border: none;
      overscroll-behavior: contain;
    }

    .cal-day-modal-header {
      position: relative;
      padding: max(0.65rem, env(safe-area-inset-top, 0px)) 0.85rem 0.65rem;
      gap: 0.5rem;
      flex-wrap: wrap;
      flex-shrink: 0;
    }

    /* Title on its own row beside the close button; the actions go below. */
    .cal-day-modal-header > div:first-child {
      flex: 1 1 100%;
      min-width: 0;
      min-height: 40px;
      padding-right: 48px;
      box-sizing: border-box;
    }

    .cal-day-modal-title {
      font-size: 0.98rem;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .cal-day-modal-actions {
      flex: 1 1 100%;
      flex-wrap: wrap;
      gap: 0.4rem;
    }

    .cal-day-modal-actions > button {
      min-height: 40px;
    }

    .cal-day-timeline-btn {
      white-space: nowrap;
      padding: 0.35rem 0.6rem;
      font-size: 0.75rem;
    }

    .cal-day-close-btn {
      position: absolute;
      top: max(0.65rem, env(safe-area-inset-top, 0px));
      right: 0.85rem;
      width: 40px;
      height: 40px;
    }

    .cal-day-almanac {
      padding: 0.55rem 0.85rem;
    }

    .cal-ctrl-lunar-label {
      display: none;
    }

    /* A day cell is about 50px wide here: dot and time fit, the title does not. */
    .cal-schedule-title {
      display: none;
    }

    .cal-schedule-chip {
      padding-inline: 0.1rem;
      gap: 0.2rem;
      font-size: 0.62rem;
    }

    /* The note count would spill over the next day's number; the snippets and
       "+N more" below already say how busy the day is. */
    .cal-cell-badge {
      display: none;
    }

    .cal-view-count {
      display: none;
    }

    .cal-day-modal-body {
      flex: 1 1 auto;
      min-height: 0;
      padding: 0.75rem 0.85rem max(1rem, env(safe-area-inset-bottom, 0px));
      overscroll-behavior: contain;
    }
  }
</style>
