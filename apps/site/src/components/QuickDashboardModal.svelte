<script lang="ts">
  import {
    Dialog,
    DialogBackdrop,
    DialogClose,
    DialogContent,
    DialogDescription,
    DialogTitle,
  } from "@ui-sdk/svelte/dialog"
  import { tick, untrack } from "svelte"
  import type { GoalSummaryDto } from "../lib/goals/goalHelpers"
  import { fetchHabitsToday, lifeRequest, setCheckinRequest } from "../lib/habits/client"
  import { offlineFetch as fetch } from "../lib/offline/client"
  import { dayItemFromSummary, type HabitDayItem } from "../lib/habits/habits"
  import { createTranslator, type Locale } from "../lib/i18n"
  import { type MoneyItem, nextRenewals } from "../lib/money/spend"
  import type { SidebarStats } from "../lib/notes/listing"
  import { NOTES_OPEN_VIEW_EVENT, type NotesOpenViewDetail } from "../lib/notes/modules"
  import {
    addQuickWidget,
    collapseQuickOccurrences,
    defaultQuickLayout,
    hiddenQuickWidgets,
    isQuickLifeWidget,
    moveQuickWidget,
    packQuickWidgets,
    parseQuickLayout,
    QUICK_LAYOUT_STORAGE_KEY,
    QUICK_WIDGET_SIZES,
    quickCountLabel,
    type QuickWidget,
    type QuickWidgetSize,
    type QuickWidgetType,
    removeQuickWidget,
    resizeQuickWidget,
    resolveQuickDropIndex,
  } from "../lib/notes/quickWidgets"
  import type { ProjectedScheduleOccurrence } from "../lib/relationships/scheduleResolver"
  import QuickWidgetContent, {
    type QuickLife,
    type QuickList,
    type QuickMemo,
    type QuickOpenView,
  } from "./quick/QuickWidgetContent.svelte"

  interface Props {
    open: boolean
    locale: Locale
    stats: SidebarStats
    upcoming: ProjectedScheduleOccurrence[]
    relationshipsReady: boolean
    todayDateStr: string
    goals: GoalSummaryDto[]
    goalsReady: boolean
    /** Called each time the board opens, however it was opened (button, key, link). */
    onOpened: () => void
    onClose: () => void
    onOpenLunar: () => void
    onOpenOccurrence: (occurrence: ProjectedScheduleOccurrence) => void
    onOpenView: (view: QuickOpenView) => void
    onOpenPinned: () => void
    onOpenSpace: (name: string) => void
    onOpenNote: (id: string) => void
    onNoteCaptured: () => void
  }

  const {
    open,
    locale,
    stats,
    upcoming,
    relationshipsReady,
    todayDateStr,
    goals,
    goalsReady,
    onOpened,
    onClose,
    onOpenLunar,
    onOpenOccurrence,
    onOpenView,
    onOpenPinned,
    onOpenSpace,
    onOpenNote,
    onNoteCaptured,
  }: Props = $props()

  const DRAG_THRESHOLD_PX = 4
  const SETTLE_MS = 260
  const EDGE_SCROLL_PX = 56
  /** The sticky title bar covers the top of the scroll area. */
  const HEADER_PX = 64
  const LIST_LIMIT = 12

  const t = $derived(createTranslator(locale).t)
  const widgetName = (type: QuickWidgetType) =>
    isQuickLifeWidget(type) ? t(`life.quick.widget.${type}`) : t(`quick.widget.${type}`)

  // ── Layout ──────────────────────────────────────────────────────────────
  let layout = $state.raw<QuickWidget[]>(defaultQuickLayout())
  /** Element order in the DOM. Follows `layout` only once movement has settled,
      because moving an element cancels the transition it is running. */
  let domOrder = $state.raw<QuickWidgetType[]>(defaultQuickLayout().map((widget) => widget.type))
  let customizing = $state(false)
  let animating = $state(false)
  let announcement = $state("")
  let settleTimer: ReturnType<typeof setTimeout> | undefined

  let gridEl = $state<HTMLDivElement | null>(null)
  let scrollEl = $state<HTMLDivElement | null>(null)
  let gridWidth = $state(0)

  const columns = $derived(gridWidth < 640 ? 2 : 4)
  const gap = $derived(gridWidth < 640 ? 10 : 14)
  const rowHeight = $derived(gridWidth < 640 ? 158 : 172)
  const colStep = $derived((gridWidth + gap) / columns)
  const rowStep = $derived(rowHeight + gap)

  // ── Drag ────────────────────────────────────────────────────────────────
  interface DragState {
    type: QuickWidgetType
    pointerId: number
    /** Where inside the widget it was grabbed. */
    grabX: number
    grabY: number
    startX: number
    startY: number
    clientX: number
    clientY: number
    /** Top-left corner of the lifted widget, in grid pixels. */
    x: number
    y: number
    lifted: boolean
    index: number
  }
  let drag = $state<DragState | null>(null)
  let scrollFrame = 0

  /** What the board looks like right now, including the slot a drag would drop into. */
  const shownLayout = $derived(
    drag?.lifted ? moveQuickWidget(layout, drag.type, drag.index) : layout,
  )
  const cards = $derived.by(() => {
    const placements = packQuickWidgets(shownLayout, columns)
    return new Map(
      shownLayout.map((widget, index) => {
        const spot = placements[index]
        return [
          widget.type,
          {
            size: widget.size,
            index,
            x: spot.col * colStep,
            y: spot.row * rowStep,
            width: spot.cols * colStep - gap,
            height: spot.rows * rowStep - gap,
            bottom: spot.row + spot.rows,
          },
        ] as const
      }),
    )
  })
  const boardHeight = $derived(
    Math.max(0, ...[...cards.values()].map((card) => card.bottom)) * rowStep - gap,
  )
  const hidden = $derived(hiddenQuickWidgets(layout))

  function readStoredLayout(): QuickWidget[] {
    try {
      return parseQuickLayout(localStorage.getItem(QUICK_LAYOUT_STORAGE_KEY))
    } catch {
      return defaultQuickLayout()
    }
  }

  function settle() {
    animating = true
    clearTimeout(settleTimer)
    settleTimer = setTimeout(async () => {
      if (drag) return
      animating = false
      const focused = document.activeElement
      domOrder = layout.map((widget) => widget.type)
      await tick()
      if (focused instanceof HTMLElement && document.activeElement !== focused) {
        if (gridEl?.contains(focused)) focused.focus({ preventScroll: true })
      }
    }, SETTLE_MS)
  }

  function commitLayout(next: QuickWidget[]) {
    layout = next
    const types = next.map((widget) => widget.type)
    domOrder = [
      ...domOrder.filter((type) => types.includes(type)),
      ...types.filter((type) => !domOrder.includes(type)),
    ]
    try {
      localStorage.setItem(QUICK_LAYOUT_STORAGE_KEY, JSON.stringify(next))
    } catch {
      // Storage blocked: the layout still applies until the page is reloaded.
    }
    settle()
  }

  function moveTo(type: QuickWidgetType, index: number) {
    const next = moveQuickWidget(layout, type, index)
    commitLayout(next)
    announcement = t("quick.moved", {
      name: widgetName(type),
      position: next.findIndex((widget) => widget.type === type) + 1,
      total: next.length,
    })
  }

  async function removeWidget(type: QuickWidgetType) {
    commitLayout(removeQuickWidget(layout, type))
    await tick()
    document.querySelector<HTMLElement>(`[data-add-widget="${type}"]`)?.focus()
  }

  async function addWidget(type: QuickWidgetType) {
    commitLayout(addQuickWidget(layout, type))
    if (isQuickLifeWidget(type)) void loadLife()
    await tick()
    const card = gridEl?.querySelector<HTMLElement>(`[data-widget="${type}"]`)
    card?.querySelector<HTMLElement>(".quick-grip")?.focus({ preventScroll: true })
    card?.scrollIntoView({ block: "nearest" })
  }

  function startDrag(event: PointerEvent, type: QuickWidgetType) {
    if (event.button !== 0 || drag || !gridEl) return
    const target = event.target as HTMLElement
    const onGrip = Boolean(target.closest(".quick-grip"))
    // The whole card is a handle while customising, but only for a mouse:
    // on touch that would leave nowhere to scroll from.
    if (!onGrip) {
      if (!customizing || event.pointerType !== "mouse" || target.closest("button")) return
      event.preventDefault()
    }
    const card = cards.get(type)
    if (!card) return
    const origin = gridEl.getBoundingClientRect()
    drag = {
      type,
      pointerId: event.pointerId,
      grabX: event.clientX - origin.left - card.x,
      grabY: event.clientY - origin.top - card.y,
      startX: event.clientX,
      startY: event.clientY,
      clientX: event.clientX,
      clientY: event.clientY,
      x: card.x,
      y: card.y,
      lifted: false,
      index: card.index,
    }
    ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
  }

  function updateDrag() {
    if (!drag || !gridEl) return
    const origin = gridEl.getBoundingClientRect()
    drag.x = drag.clientX - origin.left - drag.grabX
    drag.y = drag.clientY - origin.top - drag.grabY
    drag.index = resolveQuickDropIndex(
      layout,
      drag.type,
      { col: drag.x / colStep, row: drag.y / rowStep },
      columns,
    )
  }

  function edgeScroll() {
    if (!drag?.lifted || !scrollEl) return
    const box = scrollEl.getBoundingClientRect()
    const above = box.top + HEADER_PX + EDGE_SCROLL_PX - drag.clientY
    const below = drag.clientY - (box.bottom - EDGE_SCROLL_PX)
    const speed = above > 0 ? -above : below > 0 ? below : 0
    if (speed) {
      const before = scrollEl.scrollTop
      scrollEl.scrollTop += Math.max(-14, Math.min(14, speed * 0.25))
      if (scrollEl.scrollTop !== before) updateDrag()
    }
    scrollFrame = requestAnimationFrame(edgeScroll)
  }

  function handlePointerMove(event: PointerEvent) {
    if (!drag || event.pointerId !== drag.pointerId) return
    drag.clientX = event.clientX
    drag.clientY = event.clientY
    if (!drag.lifted) {
      const moved = Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY)
      if (moved < DRAG_THRESHOLD_PX) return
      drag.lifted = true
      animating = true
      clearTimeout(settleTimer)
      scrollFrame = requestAnimationFrame(edgeScroll)
    }
    updateDrag()
  }

  function endDrag(commit: boolean) {
    if (!drag) return
    const { type, lifted, index } = drag
    cancelAnimationFrame(scrollFrame)
    drag = null
    if (!lifted) return
    if (commit) moveTo(type, index)
    else settle()
  }

  function handleGripKeydown(event: KeyboardEvent, type: QuickWidgetType) {
    const index = layout.findIndex((widget) => widget.type === type)
    const target = {
      ArrowLeft: index - 1,
      ArrowUp: index - 1,
      ArrowRight: index + 1,
      ArrowDown: index + 1,
      Home: 0,
      End: layout.length - 1,
    }[event.key]
    if (target === undefined) return
    event.preventDefault()
    event.stopPropagation()
    if (target >= 0 && target < layout.length) moveTo(type, target)
  }

  /** Escape backs out one step at a time: cancel the drag, leave customising, then close. */
  function handleEscape(event: KeyboardEvent) {
    if (!open || event.key !== "Escape" || !(drag || customizing)) return
    event.preventDefault()
    event.stopImmediatePropagation()
    if (drag) endDrag(false)
    else customizing = false
  }

  // ── Data ────────────────────────────────────────────────────────────────
  let nowMs = $state(Date.now())
  let tasks = $state.raw<QuickList>({ status: "idle", memos: [] })
  let pinned = $state.raw<QuickList>({ status: "idle", memos: [] })

  /** Today, Habits and Renewals: loaded only while one of them is on the board. */
  let life = $state.raw<QuickLife>({
    habits: { status: "idle", enabled: true, items: [] },
    dueTasks: { status: "idle", memos: [] },
    renewals: { status: "idle", rows: [] },
  })
  let lifeSeq = 0
  /** Today in the notes timezone as the server reported it with the habits. */
  let habitsToday = ""
  /** Latest check-in request per habit: an older answer must not overwrite a newer tap. */
  const checkinSeq = new Map<string, number>()

  /** How many rows a list widget holds, shown beside its name: a list only fits a few of them. */
  const widgetCounts = $derived.by((): Partial<Record<QuickWidgetType, string>> => ({
    habits: quickCountLabel(life.habits.items.length),
    upcoming: quickCountLabel(collapseQuickOccurrences(upcoming).length),
    tasks: quickCountLabel(tasks.memos.length, LIST_LIMIT),
    pinned: quickCountLabel(pinned.memos.length, LIST_LIMIT),
    goals: quickCountLabel(
      goals.filter((goal) => goal.status === "on_track" || goal.status === "at_risk").length,
    ),
  }))
  let draft = $state("")
  let captureState = $state<"idle" | "saving" | "saved" | "failed">("idle")
  let listSeq = 0

  async function fetchList(query: string): Promise<QuickMemo[] | null> {
    try {
      const res = await fetch(`/api/notes?${query}&limit=${LIST_LIMIT}`)
      if (!res.ok) return null
      const data = (await res.json()) as { memos?: QuickMemo[] }
      return Array.isArray(data.memos) ? data.memos : null
    } catch {
      return null
    }
  }

  async function loadLists() {
    const seq = ++listSeq
    // Reopening keeps the previous rows on screen while the new ones load.
    if (tasks.status !== "ready") tasks = { status: "loading", memos: [] }
    if (pinned.status !== "ready") pinned = { status: "loading", memos: [] }
    const [taskMemos, pinnedMemos] = await Promise.all([
      fetchList("filter=tasks&taskScope=agenda"),
      fetchList("filter=pinned"),
    ])
    if (seq !== listSeq) return
    tasks = taskMemos ? { status: "ready", memos: taskMemos } : { status: "error", memos: [] }
    pinned = pinnedMemos ? { status: "ready", memos: pinnedMemos } : { status: "error", memos: [] }
  }

  async function loadLife() {
    const shown = new Set(layout.map((widget) => widget.type))
    const wantHabits = shown.has("today") || shown.has("habits")
    const wantTasks = shown.has("today")
    const wantRenewals = shown.has("renewals")
    if (!wantHabits && !wantTasks && !wantRenewals) return
    const seq = ++lifeSeq
    // Reopening keeps the previous rows on screen while the new ones load.
    life = {
      habits:
        wantHabits && life.habits.status !== "ready"
          ? { ...life.habits, status: "loading" }
          : life.habits,
      dueTasks:
        wantTasks && life.dueTasks.status !== "ready"
          ? { status: "loading", memos: [] }
          : life.dueTasks,
      renewals:
        wantRenewals && life.renewals.status !== "ready"
          ? { status: "loading", rows: [] }
          : life.renewals,
    }
    const [habits, dueTasks, money] = await Promise.all([
      wantHabits ? fetchHabitsToday() : null,
      wantTasks ? fetchList("filter=tasks&taskScope=today") : undefined,
      wantRenewals
        ? lifeRequest<{ todayKey: string; items: MoneyItem[] }>("/api/notes/money")
        : null,
    ])
    if (seq !== lifeSeq) return
    if (habits?.ok) habitsToday = habits.data.todayKey
    life = {
      habits: !wantHabits
        ? life.habits
        : habits?.ok
          ? { status: "ready", enabled: habits.data.enabled !== false, items: habits.data.habits }
          : { status: "error", enabled: true, items: [] },
      dueTasks: !wantTasks
        ? life.dueTasks
        : dueTasks
          ? { status: "ready", memos: dueTasks }
          : { status: "error", memos: [] },
      renewals: !wantRenewals
        ? life.renewals
        : money?.ok
          ? { status: "ready", rows: nextRenewals(money.data.items, money.data.todayKey, 6) }
          : { status: "error", rows: [] },
    }
  }

  function replaceHabit(next: HabitDayItem) {
    life = {
      ...life,
      habits: {
        ...life.habits,
        items: life.habits.items.map((item) => (item.id === next.id ? next : item)),
      },
    }
  }

  /** One tap on a habit: shown at once, then replaced by the server's answer (with the new streak). */
  async function checkHabit(habit: HabitDayItem, count: number) {
    replaceHabit({ ...habit, count, done: count >= habit.target })
    const seq = (checkinSeq.get(habit.id) ?? 0) + 1
    checkinSeq.set(habit.id, seq)
    const result = await setCheckinRequest(habit.id, habitsToday || todayDateStr, count)
    if (checkinSeq.get(habit.id) !== seq) return
    if (result.ok) {
      replaceHabit(dayItemFromSummary(result.data.habit))
      announcement = t(count > 0 ? "life.quick.checkedIn" : "life.quick.checkinUndone", {
        name: habit.name,
      })
    } else {
      replaceHabit(habit)
      announcement = t("life.habits.checkinFailed")
    }
  }

  /** Closes the board and opens a module view (the app listens for this event). */
  function openModule(view: "habits" | "money", params?: Record<string, string>) {
    onClose()
    window.dispatchEvent(
      new CustomEvent<NotesOpenViewDetail>(NOTES_OPEN_VIEW_EVENT, { detail: { view, params } }),
    )
  }

  async function saveCapture() {
    const content = draft.trim()
    if (!content || captureState === "saving") return
    captureState = "saving"
    try {
      const res = await fetch("/api/notes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content, visibility: "private" }),
      })
      if (!res.ok) throw new Error("Failed to save note")
      // Keep anything typed while the request was running.
      if (draft.trim() === content) draft = ""
      captureState = "saved"
      onNoteCaptured()
      void loadLists()
    } catch {
      captureState = "failed"
    }
  }

  $effect(() => {
    if (!open) return
    untrack(() => {
      nowMs = Date.now()
      layout = readStoredLayout()
      domOrder = layout.map((widget) => widget.type)
      captureState = "idle"
      onOpened()
      void loadLists()
      void loadLife()
    })
    const timer = window.setInterval(() => {
      nowMs = Date.now()
    }, 1000)
    return () => {
      window.clearInterval(timer)
      clearTimeout(settleTimer)
      cancelAnimationFrame(scrollFrame)
      drag = null
      animating = false
      customizing = false
    }
  })
</script>

<svelte:window
  onkeydowncapture={handleEscape}
  onpointermove={handlePointerMove}
  onpointerup={(event) => {
    if (event.pointerId === drag?.pointerId) endDrag(true)
  }}
  onpointercancel={(event) => {
    if (event.pointerId === drag?.pointerId) endDrag(false)
  }}
/>

{#snippet sizeIcon(size: QuickWidgetSize)}
  <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
    <rect x="1" y="1" width="14" height="14" rx="3" fill="currentColor" opacity="0.22" />
    <rect
      x="1"
      y="1"
      width={size === "wide" || size === "large" ? 14 : 7}
      height={size === "tall" || size === "large" ? 14 : 7}
      rx="2.5"
      fill="currentColor"
    />
  </svg>
{/snippet}

<Dialog
  {open}
  onOpenChange={(next: boolean) => {
    if (!next) onClose()
  }}
>
  <DialogBackdrop class="quick-dash-backdrop" />
  <DialogContent class="quick-dash-card" initialFocus="content">
    <div class="quick-scroll" bind:this={scrollEl}>
      <header class="quick-head">
        <div class="quick-head-text">
          <DialogTitle class="quick-dash-title">{t("quick.title")}</DialogTitle>
          <DialogDescription class="quick-dash-desc">{t("quick.subtitle")}</DialogDescription>
        </div>
        <div class="quick-head-actions">
          <button
            type="button"
            class={["quick-btn", { "is-primary": customizing }]}
            aria-pressed={customizing}
            onclick={() => {
              customizing = !customizing
            }}
          >
            {customizing ? t("quick.done") : t("quick.customize")}
          </button>
          <DialogClose
            class="quick-dash-close"
            aria-label={t("quick.closeAria")}
            title={t("quick.closeTitle")}
          >
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
              <path d="M3.5 3.5l9 9m0-9l-9 9" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
            </svg>
          </DialogClose>
        </div>
      </header>

      <div class="quick-inner">
        {#if customizing}
          <section class="quick-tray" aria-label={t("quick.addWidgets")}>
            {#if hidden.length === 0}
              <p>{t("quick.allShown")}</p>
            {:else}
              <p>{t("quick.addWidgets")}</p>
              {#each hidden as type (type)}
                <button
                  type="button"
                  class="quick-btn"
                  data-add-widget={type}
                  onclick={() => addWidget(type)}
                >
                  + {widgetName(type)}
                </button>
              {/each}
            {/if}
            <button
              type="button"
              class="quick-btn quick-reset"
              onclick={() => {
                commitLayout(defaultQuickLayout())
                void loadLife()
              }}
            >
              {t("quick.reset")}
            </button>
          </section>
        {:else if layout.length === 0}
          <p class="quick-empty">{t("quick.emptyBoard")}</p>
        {/if}

        <div
          class="quick-grid"
          class:is-animating={animating}
          class:is-customizing={customizing}
          bind:this={gridEl}
          bind:clientWidth={gridWidth}
          style:height="{Math.max(0, boardHeight)}px"
        >
          {#if gridWidth > 0}
            {#if drag?.lifted}
              {@const slot = cards.get(drag.type)}
              {#if slot}
                <div
                  class="quick-slot"
                  style:width="{slot.width}px"
                  style:height="{slot.height}px"
                  style:transform="translate({slot.x}px, {slot.y}px)"
                ></div>
              {/if}
            {/if}
            {#each domOrder as type (type)}
              {@const card = cards.get(type)}
              {#if card}
                {@const lifted = drag?.lifted && drag.type === type}
                <!-- svelte-ignore a11y_no_static_element_interactions (the grip button is the accessible handle) -->
                <section
                  class="quick-card"
                  class:is-lifted={lifted}
                  data-widget={type}
                  data-size={card.size}
                  aria-label={widgetName(type)}
                  style:width="{card.width}px"
                  style:height="{card.height}px"
                  style:transform={lifted && drag
                    ? `translate(${drag.x}px, ${drag.y}px)`
                    : `translate(${card.x}px, ${card.y}px)`}
                  onpointerdown={(event) => startDrag(event, type)}
                >
                  <header class="quick-card-head">
                    <h3>
                      {widgetName(type)}
                      {#if widgetCounts[type]}<span class="quick-count">{widgetCounts[type]}</span>{/if}
                    </h3>
                    {#if customizing}
                      <button
                        type="button"
                        class="quick-remove"
                        aria-label={t("quick.removeWidget", { name: widgetName(type) })}
                        title={t("quick.removeWidget", { name: widgetName(type) })}
                        onclick={() => removeWidget(type)}
                      >
                        <svg width="12" height="12" viewBox="0 0 16 16" aria-hidden="true">
                          <path d="M3.5 3.5l9 9m0-9l-9 9" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" />
                        </svg>
                      </button>
                    {/if}
                    <button
                      type="button"
                      class="quick-grip"
                      aria-label={t("quick.moveWidget", { name: widgetName(type) })}
                      onkeydown={(event) => handleGripKeydown(event, type)}
                    >
                      <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
                        {#each [3, 8, 13] as y (y)}
                          <circle cx="5.5" cy={y} r="1.35" />
                          <circle cx="10.5" cy={y} r="1.35" />
                        {/each}
                      </svg>
                    </button>
                  </header>

                  <div class="quick-card-body" inert={customizing || Boolean(drag?.lifted)}>
                    <QuickWidgetContent
                      {type}
                      size={card.size}
                      {locale}
                      {nowMs}
                      {todayDateStr}
                      {stats}
                      {upcoming}
                      upcomingReady={relationshipsReady}
                      {goals}
                      {goalsReady}
                      {tasks}
                      {pinned}
                      {life}
                      {draft}
                      {captureState}
                      onDraft={(value) => {
                        draft = value
                        if (captureState !== "saving") captureState = "idle"
                      }}
                      onCapture={saveCapture}
                      onRetryLists={loadLists}
                      {onOpenLunar}
                      {onOpenOccurrence}
                      {onOpenView}
                      {onOpenPinned}
                      {onOpenSpace}
                      {onOpenNote}
                      onCheckHabit={(habit, count) => void checkHabit(habit, count)}
                      onOpenModule={openModule}
                      onRetryLife={loadLife}
                    />
                  </div>

                  {#if customizing}
                    <div
                      class="quick-sizes"
                      role="group"
                      aria-label={t("quick.sizeOf", { name: widgetName(type) })}
                    >
                      {#each QUICK_WIDGET_SIZES[type] as size (size)}
                        <button
                          type="button"
                          aria-pressed={card.size === size}
                          aria-label={t(`quick.size.${size}`)}
                          title={t(`quick.size.${size}`)}
                          onclick={() => commitLayout(resizeQuickWidget(layout, type, size))}
                        >
                          {@render sizeIcon(size)}
                        </button>
                      {/each}
                    </div>
                  {/if}
                </section>
              {/if}
            {/each}
          {/if}
        </div>
        <p class="quick-live" aria-live="polite">{announcement}</p>
      </div>
    </div>
  </DialogContent>
</Dialog>

<style>
  :global(.quick-dash-backdrop) {
    background: color-mix(in srgb, #1c1917 62%, transparent);
  }

  :global(.quick-dash-card) {
    position: fixed;
    inset: 0;
    width: 100vw;
    height: 100dvh;
    max-width: none;
    max-height: none;
    margin: 0;
    padding: 0;
    overflow: hidden;
    border: 0;
    border-radius: 0;
    box-shadow: none;
    background: var(--color-neutral);
    color: var(--color-primary);
  }

  .quick-head,
  .quick-inner {
    width: 100%;
    max-width: 1240px;
    margin-inline: auto;
    padding-inline: clamp(0.75rem, 2.4vw, 1.5rem);
  }

  .quick-head {
    position: sticky;
    top: 0;
    z-index: 3;
    background: var(--color-neutral);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    padding-block: max(0.9rem, env(safe-area-inset-top, 0px)) 0.7rem;
  }
  .quick-head-text {
    min-width: 0;
  }
  .quick-head-actions {
    display: flex;
    flex-shrink: 0;
    align-items: center;
    gap: 0.5rem;
  }
  :global(.quick-dash-title) {
    margin: 0;
    font-size: 1.25rem;
    font-weight: 650;
    letter-spacing: -0.02em;
  }
  :global(.quick-dash-desc) {
    margin: 0.1rem 0 0;
    color: var(--color-secondary);
    font-size: 0.82rem;
  }

  .quick-btn {
    height: 34px;
    padding: 0 0.8rem;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
    background: var(--color-surface);
    color: inherit;
    font: inherit;
    font-size: 0.82rem;
    font-weight: 600;
    white-space: nowrap;
    cursor: pointer;
    transition: transform 140ms var(--ease-out);
  }
  .quick-btn:active {
    transform: scale(0.97);
  }
  .quick-btn.is-primary {
    border-color: transparent;
    background: var(--color-tertiary);
    color: #fff;
  }
  :global(.quick-dash-close) {
    display: grid;
    place-items: center;
    width: 34px;
    height: 34px;
    padding: 0;
    border: 0;
    border-radius: var(--radius-md);
    background: none;
    color: inherit;
    cursor: pointer;
  }

  .quick-scroll {
    height: 100%;
    overflow-y: auto;
    overscroll-behavior: contain;
  }
  .quick-inner {
    padding-block: 0.3rem max(1.5rem, env(safe-area-inset-bottom, 0px));
  }

  .quick-tray {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.45rem;
    margin-bottom: 0.9rem;
    font-size: 0.84rem;
  }
  .quick-tray p {
    margin: 0 0.35rem 0 0;
    color: var(--color-secondary);
  }
  .quick-reset {
    margin-left: auto;
    border-color: transparent;
    background: none;
    color: var(--color-secondary);
  }
  .quick-empty {
    margin: 18vh 0 0;
    color: var(--color-secondary);
    text-align: center;
  }

  .quick-grid {
    position: relative;
  }
  .quick-card,
  .quick-slot {
    position: absolute;
    top: 0;
    left: 0;
    border-radius: var(--radius-lg);
  }
  .quick-card {
    container: quick-card / size;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    background: var(--color-surface);
    box-shadow:
      0 0 0 1px var(--color-border),
      var(--shadow-card);
  }
  .quick-slot {
    background: var(--color-surface-active);
    opacity: 0.6;
  }

  /* Widgets only glide when something was moved, not when the window resizes. */
  .is-animating .quick-card:not(.is-lifted) {
    transition: transform 240ms var(--ease-out);
  }
  .quick-card.is-lifted {
    z-index: 2;
    cursor: grabbing;
    box-shadow:
      0 0 0 1px var(--color-border-strong),
      0 18px 40px -12px rgb(28 25 23 / 0.35);
  }
  .is-customizing .quick-card {
    cursor: grab;
    user-select: none;
  }

  .quick-card-head {
    display: flex;
    flex-shrink: 0;
    align-items: center;
    height: 38px;
    padding: 0.25rem 0.4rem 0 0.95rem;
  }
  .quick-card-head h3 {
    flex: 1;
    min-width: 0;
    margin: 0;
    overflow: hidden;
    color: var(--color-secondary);
    font-size: 0.8rem;
    font-weight: 600;
    letter-spacing: 0;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .quick-count {
    margin-left: 0.3rem;
    font-weight: 500;
    font-variant-numeric: tabular-nums;
    opacity: 0.7;
  }
  .quick-grip,
  .quick-remove {
    display: grid;
    flex-shrink: 0;
    place-items: center;
    width: 28px;
    height: 28px;
    padding: 0;
    border: 0;
    border-radius: var(--radius-md);
    background: none;
    color: var(--color-secondary);
    cursor: pointer;
  }
  .quick-grip {
    cursor: grab;
    opacity: 0.45;
    touch-action: none;
    transition: opacity 140ms ease;
  }
  .is-lifted .quick-grip {
    cursor: grabbing;
  }
  .quick-grip:focus-visible,
  .is-customizing .quick-grip,
  .is-lifted .quick-grip {
    opacity: 1;
  }
  .quick-grip:focus-visible,
  .quick-remove:focus-visible,
  .quick-btn:focus-visible,
  .quick-sizes button:focus-visible {
    outline: 2px solid var(--color-tertiary);
    outline-offset: 1px;
  }

  .quick-card-body {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 0.5rem;
    min-height: 0;
    padding: 0.1rem 0.95rem 0.8rem;
    transition: opacity 160ms ease;
  }
  .is-customizing .quick-card-body {
    opacity: 0.4;
  }

  .quick-sizes {
    position: absolute;
    bottom: 0.7rem;
    left: 50%;
    display: flex;
    gap: 2px;
    padding: 3px;
    border-radius: var(--radius-lg);
    background: var(--color-surface);
    box-shadow:
      0 0 0 1px var(--color-border-strong),
      var(--shadow-card);
    transform: translateX(-50%);
  }
  .quick-sizes button {
    display: grid;
    place-items: center;
    width: 34px;
    height: 30px;
    padding: 0;
    border: 0;
    border-radius: 7px;
    background: none;
    color: var(--color-secondary);
    cursor: pointer;
  }
  .quick-sizes button[aria-pressed="true"] {
    background: var(--color-tertiary-soft);
    color: var(--color-tertiary);
  }

  .quick-live {
    position: absolute;
    width: 1px;
    height: 1px;
    margin: 0;
    overflow: hidden;
    clip-path: inset(50%);
  }

  @media (hover: hover) and (pointer: fine) {
    .quick-card:hover .quick-grip {
      opacity: 1;
    }
    .quick-grip:hover,
    .quick-remove:hover,
    .quick-sizes button:not([aria-pressed="true"]):hover,
    :global(.quick-dash-close:hover) {
      background: var(--color-surface-hover);
    }
    .quick-btn:not(.is-primary):hover {
      background: var(--color-surface-hover);
    }
    .quick-btn.is-primary:hover {
      background: var(--color-tertiary-hover);
    }
  }

  @media (pointer: coarse) {
    .quick-btn,
    :global(.quick-dash-close) {
      height: 40px;
    }
    :global(.quick-dash-close) {
      width: 40px;
    }
    .quick-grip,
    .quick-remove {
      width: 36px;
      height: 36px;
    }
    .quick-sizes button {
      width: 38px;
      height: 36px;
    }
  }

  @media (max-width: 639px) {
    :global(.quick-dash-desc) {
      display: none;
    }
    .quick-card-head {
      padding-left: 0.75rem;
    }
    .quick-card-body {
      padding: 0 0.75rem 0.65rem;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .is-animating .quick-card:not(.is-lifted),
    .quick-btn {
      transition: none;
    }
  }
</style>
