<script lang="ts">
  import { onDestroy } from "svelte"
  import type { MemoItem } from "../lib/models/memos"
  import { stripMarkdownForPreview } from "../lib/notes/attachments"
  import { createLinkHoverController, type LinkHoverTarget } from "../lib/notes/linkPreview"
  import { sortMemos, toLocalDateKey } from "../lib/notes/listing"
  import type { TaskDropPosition } from "../lib/notes/taskList"
  import { attachTaskReorder } from "../lib/notes/taskReorder"
  import {
    formatDueBadgeLabel,
    formatGeoDisplay,
    type MemoGeoMeta,
    resolveMemoTaskSummary,
  } from "../lib/notes/metadata"
  import { toast } from "../lib/toast"
  import { copyToClipboard } from "../lib/ui/overlay"
  import LinkHoverCard from "./LinkHoverCard.svelte"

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
  }: Props = $props()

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
      const key = toLocalDateKey(m.createdAt)
      if (!key) continue
      if (!grouped[key]) grouped[key] = []
      grouped[key].push(m)
    }
    return grouped
  })

  interface FullCalendarCell {
    day: number
    dateStr: string
    isCurrentMonth: boolean
    isToday: boolean
    notes: MemoItem[]
    count: number
  }

  const calendarCells = $derived.by(() => {
    const firstDayOfWeek = new Date(year, month, 1).getDay()
    const daysInMonth = new Date(year, month + 1, 0).getDate()
    const daysInPrevMonth = new Date(year, month, 0).getDate()
    const cells: FullCalendarCell[] = []

    const buildCell = (y: number, mZero: number, d: number, isCurrentMonth: boolean): FullCalendarCell => {
      const dateStr = `${y}-${String(mZero + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`
      const notes = memosByDate[dateStr] ?? []
      const count = hasNonDateFilters ? notes.length : Math.max(notes.length, heatmap[dateStr] ?? 0)
      return {
        day: d,
        dateStr,
        isCurrentMonth,
        isToday: dateStr === todayDateStr,
        notes,
        count,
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

  const selectedDayNotes = $derived.by(() => {
    if (!selectedDateStr) return []
    return memosByDate[selectedDateStr] ?? []
  })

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
  onkeydown={(e) => {
    if (e.key === "Escape" && selectedDateStr && !hasUpperModalOpen && !e.defaultPrevented) {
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
      {#if isLoading}
        <span class="cal-loading-pill">Loading…</span>
      {/if}
    </div>

    <div class="cal-view-controls">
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

    <div class="cal-view-grid" role="grid" aria-label="{monthTitle} notes" style:--cal-rows={weekRows}>
      {#each calendarCells as cell, idx (cell.dateStr)}
        <div
          class="cal-view-cell"
          class:other-month={!cell.isCurrentMonth}
          class:today={cell.isToday}
          class:has-notes={cell.count > 0}
          class:last-row={idx >= calendarCells.length - 7}
          data-level={getCellHeatLevel(cell.count)}
          role="gridcell"
          tabindex={cell.count > 0 ? 0 : -1}
          aria-label="{cell.dateStr}: {cell.count} note{cell.count === 1 ? '' : 's'}"
          onclick={() => {
            if (cell.count > 0) {
              setSelectedDate(cell.dateStr)
            }
          }}
          onkeydown={(e) => {
            if ((e.key === "Enter" || e.key === " ") && cell.count > 0) {
              e.preventDefault()
              setSelectedDate(cell.dateStr)
            }
          }}
        >
          <div class="cal-cell-top">
            <span class="cal-cell-day" class:today-pill={cell.isToday}>{cell.day}</span>
            {#if cell.count > 1}
              <span class="cal-cell-badge" title="{cell.count} notes">{cell.count}</span>
            {/if}
          </div>

          <div class="cal-cell-snippets">
            {#each cell.notes.slice(0, 2) as memo (memo.id)}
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
            {#if cell.count > 2}
              <span class="cal-more-indicator">+{cell.count - 2} more</span>
            {/if}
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

      <div class="cal-day-modal-body" {@attach linkHoverController.attachContainer}>
        {#if isLoading && selectedDayNotes.length === 0}
          <div class="cal-day-empty">Loading notes…</div>
        {:else if selectedDayNotes.length === 0}
          <div class="cal-day-empty">No loaded notes match this date.</div>
        {:else}
          {#each selectedDayNotes as memo (memo.id)}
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
                    class="cal-day-edit-btn"
                    class:copied={isContentCopied}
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
          {/each}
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

<style>
  .cal-view-shell {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-height: 540px;
    background: var(--color-surface, #ffffff);
    border: 1px solid var(--color-border, #e2e8f0);
    border-radius: 14px;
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
    border-radius: 9999px;
    background: color-mix(in srgb, var(--color-secondary, #64748b) 12%, transparent);
    color: var(--color-secondary, #64748b);
  }

  .cal-view-controls {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
  }

  .cal-ctrl-icon-btn,
  .cal-ctrl-today-btn {
    position: relative;
    height: 30px;
    border-radius: 7px;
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
  :global(html.dark) .cal-ctrl-icon-btn,
  :global(html.dark) .cal-ctrl-today-btn {
    background: #27272a;
    border-color: rgba(255, 255, 255, 0.1);
    color: #e2e8f0;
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
    grid-template-columns: repeat(7, minmax(0, 1fr));
    grid-template-rows: repeat(var(--cal-rows, 5), minmax(96px, 1fr));
    grid-auto-rows: minmax(96px, 1fr);
    flex: 1;
    min-height: 0;
  }

  .cal-view-cell {
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
    padding: 0.45rem 0.55rem;
    border-right: 1px solid var(--color-border, #e2e8f0);
    border-bottom: 1px solid var(--color-border, #e2e8f0);
    min-width: 0;
    min-height: 0;
    overflow: hidden;
    transition: background 0.15s ease;
  }

  .cal-view-cell:nth-child(7n) {
    border-right: none;
  }

  .cal-view-cell.last-row {
    border-bottom: none;
  }

  :global(html[data-theme="dark"]) .cal-view-cell,
  :global(html.dark) .cal-view-cell {
    border-color: rgba(255, 255, 255, 0.07);
  }

  .cal-view-cell.has-notes {
    cursor: pointer;
  }

  .cal-view-cell[data-level="1"] {
    background: rgba(14, 165, 233, 0.07);
  }
  .cal-view-cell[data-level="2"] {
    background: rgba(14, 165, 233, 0.14);
  }
  .cal-view-cell[data-level="3"] {
    background: rgba(2, 132, 199, 0.22);
  }
  .cal-view-cell[data-level="4"] {
    background: rgba(3, 105, 161, 0.32);
  }

  @media (hover: hover) and (pointer: fine) {
    .cal-view-cell.has-notes:hover {
      filter: brightness(0.97);
    }
  }

  :global(html[data-theme="dark"]) .cal-view-cell[data-level="1"],
  :global(html.dark) .cal-view-cell[data-level="1"] {
    background: rgba(56, 189, 248, 0.08);
  }
  :global(html[data-theme="dark"]) .cal-view-cell[data-level="2"],
  :global(html.dark) .cal-view-cell[data-level="2"] {
    background: rgba(56, 189, 248, 0.16);
  }
  :global(html[data-theme="dark"]) .cal-view-cell[data-level="3"],
  :global(html.dark) .cal-view-cell[data-level="3"] {
    background: rgba(14, 165, 233, 0.24);
  }
  :global(html[data-theme="dark"]) .cal-view-cell[data-level="4"],
  :global(html.dark) .cal-view-cell[data-level="4"] {
    background: rgba(2, 132, 199, 0.34);
  }

  .cal-view-cell.other-month {
    opacity: 0.45;
  }

  .cal-cell-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.25rem;
    flex-shrink: 0;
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
    border-radius: 9999px;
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
    font-size: 0.7rem;
    font-weight: 600;
    color: var(--color-tertiary);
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
    border-radius: 14px;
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

  .cal-day-timeline-btn {
    padding: 0.35rem 0.7rem;
    border-radius: 7px;
    border: 1px solid var(--color-tertiary);
    background: var(--color-tertiary-soft);
    color: var(--color-tertiary);
    font-size: 0.78rem;
    font-weight: 600;
    cursor: pointer;
  }

  .cal-day-close-btn {
    width: 30px;
    height: 30px;
    border-radius: 7px;
    border: 1px solid var(--color-border, #e2e8f0);
    background: transparent;
    color: var(--color-secondary, #64748b);
    cursor: pointer;
  }

  .cal-day-modal-body {
    overflow-y: auto;
    padding: 1rem 1.25rem;
    display: flex;
    flex-direction: column;
    gap: 0.85rem;
  }

  .cal-day-empty {
    text-align: center;
    padding: 2rem 1rem;
    color: var(--color-secondary, #64748b);
  }

  .cal-day-note-card {
    padding: 0.85rem 1rem;
    border: 1px solid var(--color-border, #e2e8f0);
    border-radius: 10px;
    background: color-mix(in srgb, var(--color-neutral, #f8fafc) 50%, transparent);
    overflow: hidden;
  }

  :global(html[data-theme="dark"]) .cal-day-note-card,
  :global(html.dark) .cal-day-note-card {
    border-color: rgba(255, 255, 255, 0.08);
    background: rgba(255, 255, 255, 0.03);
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
    border-radius: 9999px;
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
      border-radius: 10px;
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
      grid-auto-rows: minmax(0, 1fr);
      flex: 1 1 0;
      min-height: 0;
    }

    .cal-view-cell {
      padding: 0.22rem 0.25rem;
      gap: 0.18rem;
      min-height: 0;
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
      padding: max(0.65rem, env(safe-area-inset-top, 0px)) 0.85rem 0.65rem;
      gap: 0.5rem;
      flex-wrap: nowrap;
      flex-shrink: 0;
    }

    .cal-day-modal-header > div:first-child {
      min-width: 0;
    }

    .cal-day-modal-title {
      font-size: 0.98rem;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .cal-day-modal-actions {
      gap: 0.4rem;
      flex-shrink: 0;
    }

    .cal-day-timeline-btn {
      white-space: nowrap;
      padding: 0.35rem 0.6rem;
      font-size: 0.75rem;
    }

    .cal-day-close-btn {
      width: 34px;
      height: 34px;
      flex-shrink: 0;
    }

    .cal-day-modal-body {
      flex: 1 1 auto;
      min-height: 0;
      padding: 0.75rem 0.85rem max(1rem, env(safe-area-inset-bottom, 0px));
      overscroll-behavior: contain;
    }
  }
</style>
