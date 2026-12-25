<script lang="ts">
  import {
    Menu,
    MenuCheckboxItem,
    MenuContent,
    MenuGroup,
    MenuGroupLabel,
    MenuItem,
    MenuItemIndicator,
    MenuRadioGroup,
    MenuRadioItem,
    MenuSeparator,
    MenuTrigger,
  } from "@ui-sdk/svelte/menu"
  import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@ui-sdk/svelte/popover"
  import {
    SegmentedControl,
    SegmentedControlIndicator,
    SegmentedControlItem,
  } from "@ui-sdk/svelte/segmented-control"
  import { onMount } from "svelte"
  import { flip } from "svelte/animate"
  import { cubicOut } from "svelte/easing"
  import type { MemoItem } from "../lib/models/memos"
  import { collectPulseItems, type PulseItem, todayKeyInNotesZone } from "../lib/notes/pulse"
  import {
    applySpaceView,
    BUILTIN_SPACE_VIEW_GRID,
    BUILTIN_SPACE_VIEW_LIST,
    BUILTIN_SPACE_VIEW_TABLE,
    calculateSpaceViewColumn,
    collectFractionalAmountKeys,
    collectLifecycleKeys,
    collectSpacePropertyKeys,
    describeSpaceDate,
    formatSpaceCellText,
    groupSpaceMemos,
    type NoteSpaceView,
    notePreview,
    noteTitle,
    readSpaceValue,
    resolveSpaceColumnTypes,
    resolveSpaceViewLayout,
    type SpaceColumnType,
    type SpaceViewCalc,
    type SpaceViewCondition,
    type SpaceViewFilterOp,
    type SpaceViewLayout,
    type SpaceViewTotals,
    sameSpaceViewConfig,
    spaceChipHue,
    spaceUrlHost,
  } from "../lib/notes/spaceViews"
  import { isEmptySuggestion, type ViewSuggestion } from "../lib/notes/viewSuggest"
  import { toast } from "../lib/toast"

  interface Props {
    space: string
    memos: MemoItem[]
    views: NoteSpaceView[]
    activeViewId: string
    newViewLayout?: SpaceViewLayout
    onNewViewLayoutChange?: (layout: SpaceViewLayout) => void
    onSelectView: (viewId: string) => void
    onOpenNote: (memo: MemoItem) => void
    onCreateNote: () => void
    spaceIsEmpty: boolean
    onViewsChanged: (views: NoteSpaceView[]) => void
  }

  let {
    space,
    memos,
    views,
    activeViewId,
    newViewLayout = "grid",
    onSelectView,
    onOpenNote,
    onCreateNote,
    spaceIsEmpty,
    onViewsChanged,
  }: Props = $props()

  /** Everything a view remembers about how its rows are filtered, ordered and shown. */
  interface ViewDraft {
    search: string
    /** Per-property "contains" filters. */
    columnFilters: Record<string, string>
    /** Every other condition (date windows, legacy saved conditions). */
    conditions: SpaceViewCondition[]
    sortKey: string
    sortDir: "asc" | "desc"
    groupBy: string
    /** `null` shows every property in the default order. */
    columns: string[] | null
    totals: SpaceViewTotals
  }

  type Density = "comfortable" | "compact"

  const LOCALE = "en-US"
  const DENSITY_STORAGE_KEY = "notes:space-density"
  const TYPE_ORDER: SpaceColumnType[] = [
    "select",
    "date",
    "currency",
    "number",
    "boolean",
    "text",
    "url",
  ]
  const DATE_WINDOWS: Array<{ op: SpaceViewFilterOp; label: string }> = [
    { op: "expired", label: "Overdue" },
    { op: "this_week", label: "This week" },
    { op: "next_week", label: "Next week" },
    { op: "this_month", label: "This month" },
  ]
  const DATE_WINDOW_OPS = new Set<SpaceViewFilterOp>(DATE_WINDOWS.map((w) => w.op))
  const CALC_LABELS: Record<SpaceViewCalc, string> = {
    none: "None",
    sum: "Sum",
    avg: "Average",
    min: "Min",
    max: "Max",
    count: "Count",
    unique: "Unique",
  }
  const NUMBER_CALCS: SpaceViewCalc[] = ["none", "sum", "avg", "min", "max", "count", "unique"]
  const TEXT_CALCS: SpaceViewCalc[] = ["none", "count", "unique"]
  /** Palette slots that carry no good/bad meaning: cobalt, violet, teal, amber. */
  const NEUTRAL_HUES = [0, 3, 5, 2]
  /** Common status words get a meaningful colour; anything else gets a stable neutral one. */
  const SEMANTIC_HUES: Record<string, number> = {
    active: 1,
    done: 1,
    paid: 1,
    yes: 1,
    trial: 2,
    pending: 2,
    planned: 2,
    paused: 5,
    "on hold": 5,
    cancelled: 4,
    canceled: 4,
    expired: 4,
    overdue: 4,
    no: 4,
  }

  const todayKey = todayKeyInNotesZone()

  // Unsaved tweaks per view. A view without an entry renders exactly as saved, so
  // switching views (from here, the URL or the back button) needs no syncing.
  let overrides = $state.raw<Record<string, Partial<ViewDraft>>>({})
  let collapsedGroups = $state.raw<Record<string, boolean>>({})
  let density = $state<Density>("comfortable")
  let reducedMotion = $state(false)
  let pulseExpanded = $state(false)

  // View switches made with the pointer get a short entrance; keyboard switches are instant.
  let lastInputWasPointer = false
  let entering = $state(false)
  let enteringTimer: ReturnType<typeof setTimeout> | null = null

  let createOpen = $state(false)
  let createName = $state("")
  let createLayout = $state<SpaceViewLayout>("table")
  let settingsOpen = $state(false)
  let renameValue = $state("")
  let confirmingDelete = $state(false)
  let filterOpen = $state(false)
  let filterProperty = $state("content")
  let filterText = $state("")
  let isSaving = $state(false)
  let askOpen = $state(false)
  let askText = $state("")
  let isAsking = $state(false)

  onMount(() => {
    const stored = localStorage.getItem(DENSITY_STORAGE_KEY)
    if (stored === "compact" || stored === "comfortable") density = stored
    const media = window.matchMedia("(prefers-reduced-motion: reduce)")
    reducedMotion = media.matches
    const onChange = (event: MediaQueryListEvent) => {
      reducedMotion = event.matches
    }
    media.addEventListener("change", onChange)
    return () => {
      media.removeEventListener("change", onChange)
      if (enteringTimer) clearTimeout(enteringTimer)
    }
  })

  const savedView = $derived(views.find((view) => view.id === activeViewId) ?? null)
  const layout = $derived(resolveSpaceViewLayout(activeViewId, savedView, newViewLayout))
  const switcherValue = $derived(savedView ? savedView.id : layout)

  const propertyKeys = $derived(collectSpacePropertyKeys(memos))
  const columnTypes = $derived(resolveSpaceColumnTypes(memos, propertyKeys))
  const lifecycleKeys = $derived(collectLifecycleKeys(memos))
  const centsKeys = $derived(collectFractionalAmountKeys(memos, columnTypes))
  const orderedKeys = $derived.by(() => {
    return [...propertyKeys].sort((a, b) => {
      const byType =
        TYPE_ORDER.indexOf(columnTypes[a] ?? "text") - TYPE_ORDER.indexOf(columnTypes[b] ?? "text")
      return byType !== 0 ? byType : a.localeCompare(b)
    })
  })

  function baseDraft(view: NoteSpaceView | null): ViewDraft {
    const columnFilters: Record<string, string> = {}
    const conditions: SpaceViewCondition[] = []
    for (const condition of view?.filter.conditions ?? []) {
      if (condition.op === "contains" && condition.value != null) {
        columnFilters[condition.key] = String(condition.value)
      } else {
        conditions.push(condition)
      }
    }
    return {
      search: view?.filter.search ?? "",
      columnFilters,
      conditions,
      sortKey: view?.sort.key ?? "createdAt",
      sortDir: view?.sort.dir ?? "desc",
      groupBy: view?.sort.groupBy ?? "",
      columns: view && view.columns.length > 0 ? view.columns : null,
      totals: view?.totals ?? {},
    }
  }

  const draft = $derived<ViewDraft>({ ...baseDraft(savedView), ...overrides[activeViewId] })

  function patchDraft(partial: Partial<ViewDraft>) {
    overrides = { ...overrides, [activeViewId]: { ...overrides[activeViewId], ...partial } }
  }

  function discardDraft(viewId = activeViewId) {
    const { [viewId]: _discarded, ...rest } = overrides
    overrides = rest
  }

  const columns = $derived.by(() => {
    if (!draft.columns) return orderedKeys
    const known = new Set(propertyKeys)
    return draft.columns.filter((key) => known.has(key))
  })
  const groupBy = $derived(draft.groupBy && propertyKeys.includes(draft.groupBy) ? draft.groupBy : "")

  /** The view in the shape `applySpaceView` and the API understand. */
  const viewConfig = $derived.by(() => {
    const containsConditions: SpaceViewCondition[] = Object.entries(draft.columnFilters)
      .filter(([, value]) => value.trim())
      .map(([key, value]) => ({ key, op: "contains" as const, value: value.trim() }))
    return {
      filter: {
        search: draft.search.trim(),
        conditions: [...draft.conditions, ...containsConditions],
      },
      sort: {
        key: draft.sortKey,
        dir: draft.sortDir,
        ...(draft.groupBy ? { groupBy: draft.groupBy } : {}),
      },
      columns: draft.columns ?? [],
      totals: draft.totals,
    }
  })

  const visibleMemos = $derived(applySpaceView(memos, viewConfig, todayKey))
  const groups = $derived.by(() => {
    if (!groupBy) return [{ value: "", label: "", memos: visibleMemos }]
    return groupSpaceMemos(visibleMemos, groupBy, {
      type: columnTypes[groupBy],
      locale: LOCALE,
      todayKey,
    })
  })
  const isDirty = $derived(
    savedView
      ? !sameSpaceViewConfig(
          {
            filter: savedView.filter,
            sort: savedView.sort,
            columns: savedView.columns,
            totals: savedView.totals,
          },
          viewConfig,
        )
      : false,
  )
  const activeFilterCount = $derived(viewConfig.filter.conditions.length)
  const hasNarrowing = $derived(Boolean(viewConfig.filter.search) || activeFilterCount > 0)
  const dateWindow = $derived(
    draft.conditions.find((condition) => DATE_WINDOW_OPS.has(condition.op)) ?? null,
  )
  const flipDuration = $derived(reducedMotion || visibleMemos.length > 80 ? 0 : 220)
  const showsCollection = $derived(layout !== "grid")

  const pulseItems = $derived(collectPulseItems(memos, todayKey))
  const shownPulseItems = $derived(pulseExpanded ? pulseItems : pulseItems.slice(0, 5))

  // ── View switching ──────────────────────────────────────────────────────────

  function selectView(viewId: string) {
    if (viewId === switcherValue) return
    if (lastInputWasPointer && !reducedMotion) {
      entering = true
      if (enteringTimer) clearTimeout(enteringTimer)
      enteringTimer = setTimeout(() => {
        entering = false
      }, 520)
    } else {
      entering = false
    }
    settingsOpen = false
    confirmingDelete = false
    onSelectView(viewId)
  }

  // ── Sorting, grouping, columns ──────────────────────────────────────────────

  function columnLabel(key: string): string {
    if (key === "content") return "Note"
    if (key === "createdAt") return "Created"
    return key
  }

  function setSort(key: string) {
    if (draft.sortKey === key) {
      patchDraft({ sortDir: draft.sortDir === "asc" ? "desc" : "asc" })
      return
    }
    const type = columnTypes[key]
    const descendingFirst = key === "createdAt" || type === "currency" || type === "number"
    patchDraft({ sortKey: key, sortDir: descendingFirst ? "desc" : "asc" })
  }

  function ariaSort(key: string): "ascending" | "descending" | "none" {
    if (draft.sortKey !== key) return "none"
    return draft.sortDir === "asc" ? "ascending" : "descending"
  }

  function toggleColumn(key: string, visible: boolean) {
    const current = new Set(columns)
    if (visible) current.add(key)
    else current.delete(key)
    const next = orderedKeys.filter((candidate) => current.has(candidate))
    patchDraft({ columns: next.length === orderedKeys.length ? null : next })
  }

  function setDensity(next: Density) {
    density = next
    localStorage.setItem(DENSITY_STORAGE_KEY, next)
  }

  function groupKey(value: string): string {
    return `${activeViewId}\u0000${groupBy}\u0000${value}`
  }

  function toggleGroup(value: string) {
    const key = groupKey(value)
    collapsedGroups = { ...collapsedGroups, [key]: !collapsedGroups[key] }
  }

  // ── Filters ─────────────────────────────────────────────────────────────────

  function setDateWindow(value: string) {
    const rest = draft.conditions.filter((condition) => !DATE_WINDOW_OPS.has(condition.op))
    if (!value) {
      patchDraft({ conditions: rest })
      return
    }
    const [key, op] = value.split("\u0000")
    if (!key || !op) return
    patchDraft({ conditions: [...rest, { key, op: op as SpaceViewFilterOp }] })
  }

  function addColumnFilter() {
    const value = filterText.trim()
    if (!value) return
    patchDraft({ columnFilters: { ...draft.columnFilters, [filterProperty]: value } })
    filterText = ""
    filterOpen = false
  }

  function removeColumnFilter(key: string) {
    const { [key]: _removed, ...rest } = draft.columnFilters
    patchDraft({ columnFilters: rest })
  }

  function removeCondition(target: SpaceViewCondition) {
    patchDraft({ conditions: draft.conditions.filter((condition) => condition !== target) })
  }

  function clearNarrowing() {
    patchDraft({ search: "", columnFilters: {}, conditions: [] })
  }

  function conditionLabel(condition: SpaceViewCondition): string {
    const window = DATE_WINDOWS.find((entry) => entry.op === condition.op)
    if (window) return `${condition.key}: ${window.label.toLowerCase()}`
    const words: Partial<Record<SpaceViewFilterOp, string>> = {
      eq: "is",
      neq: "is not",
      gt: ">",
      gte: "≥",
      lt: "<",
      lte: "≤",
      empty: "is empty",
      not_empty: "has a value",
      in_days: `within ${condition.days ?? 7} days`,
    }
    const value = condition.value == null ? "" : ` ${condition.value}`
    return `${condition.key} ${words[condition.op] ?? condition.op}${value}`
  }

  // ── Cells ───────────────────────────────────────────────────────────────────

  function typeOf(key: string): SpaceColumnType {
    return columnTypes[key] ?? "text"
  }

  function isEmptyValue(value: unknown): boolean {
    return value === undefined || value === null || value === ""
  }

  function cellText(memo: MemoItem, key: string): string {
    return formatSpaceCellText(readSpaceValue(memo, key), typeOf(key), {
      locale: LOCALE,
      todayKey,
      alwaysCents: centsKeys.has(key),
    })
  }

  function dateInfo(memo: MemoItem, key: string) {
    const value = readSpaceValue(memo, key)
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null
    return describeSpaceDate(value, todayKey, lifecycleKeys.has(key))
  }

  function chipHue(value: unknown): number {
    const text = String(value)
    return (
      SEMANTIC_HUES[text.trim().toLowerCase()] ??
      NEUTRAL_HUES[spaceChipHue(text, NEUTRAL_HUES.length)] ??
      0
    )
  }

  function isTrue(value: unknown): boolean {
    return value === true || value === "true"
  }

  function calcFor(key: string): SpaceViewCalc {
    const stored = draft.totals[key]
    if (stored) return stored
    if (key === "content") return "count"
    return typeOf(key) === "currency" ? "sum" : "none"
  }

  function calcOptions(key: string): SpaceViewCalc[] {
    const type = typeOf(key)
    return type === "currency" || type === "number" ? NUMBER_CALCS : TEXT_CALCS
  }

  function setCalc(key: string, calc: SpaceViewCalc) {
    patchDraft({ totals: { ...draft.totals, [key]: calc } })
  }

  function calcValue(rows: readonly MemoItem[], key: string): string {
    return calculateSpaceViewColumn(rows, key, calcFor(key), {
      amount: typeOf(key) === "currency",
      alwaysCents: centsKeys.has(key),
      locale: LOCALE,
    })
  }

  /** Columns worth summarising in a group header (the ones with an active calculation). */
  const summaryColumns = $derived(
    columns.filter((key) => calcFor(key) !== "none" && calcFor(key) !== "count").slice(0, 2),
  )

  function pulseTone(item: PulseItem) {
    return describeSpaceDate(item.dateKey, todayKey, true)
  }

  function openPulse(item: PulseItem) {
    const memo = memos.find((entry) => entry.id === item.memoId)
    if (memo) onOpenNote(memo)
  }

  /** Arrow keys walk the note titles, like rows in a spreadsheet. */
  function onRowsKeydown(event: KeyboardEvent) {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return
    const target = event.target
    if (!(target instanceof HTMLElement) || !target.matches("[data-row-title]")) return
    const container = event.currentTarget
    if (!(container instanceof HTMLElement)) return
    const titles = Array.from(container.querySelectorAll<HTMLElement>("[data-row-title]"))
    const next = titles[titles.indexOf(target) + (event.key === "ArrowDown" ? 1 : -1)]
    if (!next) return
    event.preventDefault()
    next.focus()
  }

  // ── Ask this Space (AI) ─────────────────────────────────────────────────────

  /** Declared options plus the values actually in use, for select properties. */
  function optionsFor(key: string): string[] {
    const options: string[] = []
    const add = (value: unknown) => {
      if (typeof value === "string" && value && !options.includes(value)) options.push(value)
    }
    for (const memo of memos) {
      const declared = (memo.metadata as { customOptions?: Record<string, unknown> } | null)
        ?.customOptions?.[key]
      if (Array.isArray(declared)) declared.forEach(add)
    }
    for (const memo of memos) add(readSpaceValue(memo, key))
    return options.slice(0, 24)
  }

  function applySuggestion(suggestion: ViewSuggestion) {
    const columnFilters: Record<string, string> = {}
    const conditions: SpaceViewCondition[] = []
    for (const condition of suggestion.conditions) {
      if (condition.op === "contains" && condition.value != null) {
        columnFilters[condition.key] = String(condition.value)
      } else {
        conditions.push(condition)
      }
    }
    patchDraft({
      search: suggestion.search,
      columnFilters,
      conditions,
      groupBy: suggestion.groupBy,
      ...(suggestion.sort ? { sortKey: suggestion.sort.key, sortDir: suggestion.sort.dir } : {}),
    })
  }

  async function askAi() {
    const question = askText.trim()
    if (question.length < 3 || isAsking) return
    isAsking = true
    try {
      // Property names, types and options only: note content never leaves the page.
      const data = await request<{ suggestion: ViewSuggestion }>(
        "POST",
        "/api/notes/views/suggest",
        {
          space,
          question,
          properties: orderedKeys.map((key) => ({
            key,
            type: typeOf(key),
            ...(typeOf(key) === "select" ? { options: optionsFor(key) } : {}),
          })),
        },
      )
      if (isEmptySuggestion(data.suggestion)) {
        toast.error(data.suggestion.explanation || "That could not be turned into a view.")
        return
      }
      applySuggestion(data.suggestion)
      if (data.suggestion.name) createName = data.suggestion.name
      askOpen = false
      askText = ""
      toast.success(data.suggestion.explanation || "View updated")
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The AI request failed")
    } finally {
      isAsking = false
    }
  }

  // ── Saved views ─────────────────────────────────────────────────────────────

  async function request<T>(method: string, url: string, body?: unknown): Promise<T> {
    const res = await fetch(url, {
      method,
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const data = (await res.json().catch(() => ({}))) as T & { message?: string; error?: string }
    if (!res.ok) throw new Error(data.message || data.error || "Request failed")
    return data
  }

  function storedTotals(): SpaceViewTotals {
    return Object.fromEntries(["content", ...columns].map((key) => [key, calcFor(key)]))
  }

  async function createView() {
    if (isSaving) return
    const name = createName.trim() || `${createLayout[0]?.toUpperCase()}${createLayout.slice(1)} view`
    isSaving = true
    try {
      const data = await request<{ view: NoteSpaceView }>("POST", "/api/notes/views", {
        space,
        name,
        layout: createLayout,
        filter: viewConfig.filter,
        sort: viewConfig.sort,
        columns: viewConfig.columns,
        totals: storedTotals(),
      })
      onViewsChanged([...views, data.view])
      createOpen = false
      createName = ""
      onSelectView(data.view.id)
      toast.success(`Saved “${data.view.name}”`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save the view")
    } finally {
      isSaving = false
    }
  }

  async function saveChanges() {
    if (!savedView || isSaving) return
    isSaving = true
    try {
      const data = await request<{ view: NoteSpaceView }>(
        "PATCH",
        `/api/notes/views/${savedView.id}`,
        {
          filter: viewConfig.filter,
          sort: viewConfig.sort,
          columns: viewConfig.columns,
          totals: storedTotals(),
        },
      )
      onViewsChanged(views.map((view) => (view.id === data.view.id ? data.view : view)))
      discardDraft(data.view.id)
      toast.success("View updated")
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not update the view")
    } finally {
      isSaving = false
    }
  }

  async function renameView() {
    const name = renameValue.trim()
    if (!savedView || !name || name === savedView.name || isSaving) return
    isSaving = true
    try {
      const data = await request<{ view: NoteSpaceView }>(
        "PATCH",
        `/api/notes/views/${savedView.id}`,
        { name },
      )
      onViewsChanged(views.map((view) => (view.id === data.view.id ? data.view : view)))
      settingsOpen = false
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not rename the view")
    } finally {
      isSaving = false
    }
  }

  async function deleteView() {
    if (!savedView || isSaving) return
    const removed = savedView
    isSaving = true
    try {
      await request("DELETE", `/api/notes/views/${removed.id}`)
      settingsOpen = false
      confirmingDelete = false
      discardDraft(removed.id)
      onSelectView(removed.layout)
      onViewsChanged(views.filter((view) => view.id !== removed.id))
      toast.success(`Deleted “${removed.name}”`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not delete the view")
    } finally {
      isSaving = false
    }
  }
</script>

{#snippet icon(name: string)}
  <svg
    class="sw-icon"
    viewBox="0 0 16 16"
    width="16"
    height="16"
    fill="none"
    stroke="currentColor"
    stroke-width="1.5"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    {#if name === "grid"}
      <rect x="2.5" y="2.5" width="4.5" height="4.5" rx="1" />
      <rect x="9" y="2.5" width="4.5" height="4.5" rx="1" />
      <rect x="2.5" y="9" width="4.5" height="4.5" rx="1" />
      <rect x="9" y="9" width="4.5" height="4.5" rx="1" />
    {:else if name === "table"}
      <rect x="2.5" y="3" width="11" height="10" rx="1.5" />
      <path d="M2.5 6.5h11M6.5 6.5V13" />
    {:else if name === "list"}
      <path d="M5.5 4.5h8M5.5 8h8M5.5 11.5h8" />
      <path d="M2.6 4.5h.01M2.6 8h.01M2.6 11.5h.01" />
    {:else if name === "plus"}
      <path d="M8 3.5v9M3.5 8h9" />
    {:else if name === "search"}
      <circle cx="7" cy="7" r="4" />
      <path d="m10.2 10.2 3 3" />
    {:else if name === "sort"}
      <path d="M4.5 3v10M2.5 11l2 2 2-2M11.5 13V3M9.5 5l2-2 2 2" />
    {:else if name === "group"}
      <path d="M8 2.5 13.5 5 8 7.5 2.5 5 8 2.5Z" />
      <path d="m2.5 8 5.5 2.5L13.5 8M2.5 11 8 13.5l5.5-2.5" />
    {:else if name === "filter"}
      <path d="M2.5 4h11M4.5 8h7M6.5 12h3" />
    {:else if name === "columns"}
      <path d="M3 4.5h10M3 8h10M3 11.5h10" />
      <circle cx="6" cy="4.5" r="1.3" fill="var(--color-surface)" />
      <circle cx="10.5" cy="8" r="1.3" fill="var(--color-surface)" />
      <circle cx="5" cy="11.5" r="1.3" fill="var(--color-surface)" />
    {:else if name === "calendar"}
      <rect x="2.5" y="3.5" width="11" height="10" rx="1.5" />
      <path d="M2.5 6.5h11M5.5 2v3M10.5 2v3" />
    {:else if name === "chevron"}
      <path d="m4.5 6 3.5 3.5L11.5 6" />
    {:else if name === "check"}
      <path d="m3.5 8.5 3 3 6-7" />
    {:else if name === "external"}
      <path d="M9 3h4v4M13 3 7.5 8.5M11.5 9.5v2.5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5.5a1 1 0 0 1 1-1h2.5" />
    {:else if name === "more"}
      <path d="M3.5 8h.01M8 8h.01M12.5 8h.01" stroke-width="2.2" />
    {:else if name === "close"}
      <path d="m4.5 4.5 7 7M11.5 4.5l-7 7" />
    {:else if name === "pin"}
      <path d="M9.5 2.5 13.5 6.5 11 7.5 8.5 10 8 13 3 8 6 7.5 8.5 5l1-2.5ZM5.5 10.5 2.5 13.5" />
    {:else if name === "sparkle"}
      <path d="M8 2.5 9.3 6.2 13 7.5 9.3 8.8 8 12.5 6.7 8.8 3 7.5 6.7 6.2 8 2.5Z" />
      <path d="M12.5 11v2.5M11.25 12.25h2.5" />
    {:else if name === "arrow-up"}
      <path d="M8 12.5v-9M4.5 7 8 3.5 11.5 7" />
    {:else if name === "arrow-down"}
      <path d="M8 3.5v9M4.5 9 8 12.5 11.5 9" />
    {/if}
  </svg>
{/snippet}

{#snippet radioMark()}
  <MenuItemIndicator keepMounted class="sw-menu-mark">
    {@render icon("check")}
  </MenuItemIndicator>
{/snippet}

<!-- One property value, typed. `compact` drops secondary detail for list chips. -->
{#snippet valueCell(memo: MemoItem, key: string)}
  {@const value = readSpaceValue(memo, key)}
  {@const type = typeOf(key)}
  {#if isEmptyValue(value)}
    <span class="sw-empty-value" aria-label="No value">—</span>
  {:else if type === "select"}
    <span class="sw-chip" data-hue={chipHue(value)}>{String(value)}</span>
  {:else if type === "boolean"}
    {#if isTrue(value)}
      <span class="sw-bool" data-on>{@render icon("check")}<span class="sw-sr">Yes</span></span>
    {:else}
      <span class="sw-bool"><span aria-hidden="true">–</span><span class="sw-sr">No</span></span>
    {/if}
  {:else if type === "date"}
    {@const info = dateInfo(memo, key)}
    <span class="sw-date" data-tone={info?.tone}>
      <span class="sw-date-day">{cellText(memo, key)}</span>
      {#if info}<span class="sw-date-rel">{info.label}</span>{/if}
    </span>
  {:else if type === "url"}
    {@const host = spaceUrlHost(value)}
    {#if host}
      <a
        class="sw-link"
        href={String(value)}
        target="_blank"
        rel="noopener noreferrer"
        title={String(value)}
        onclick={(event) => event.stopPropagation()}
      >
        <span>{host}</span>{@render icon("external")}
      </a>
    {:else}
      <span class="sw-text" title={String(value)}>{String(value)}</span>
    {/if}
  {:else}
    <span class="sw-text" title={cellText(memo, key)}>{cellText(memo, key)}</span>
  {/if}
{/snippet}

{#snippet emptyState()}
  <div class="sw-empty">
    <div class="sw-empty-art" aria-hidden="true">{@render icon(layout === "table" ? "table" : "list")}</div>
    {#if spaceIsEmpty}
      <p class="sw-empty-title">Nothing in {space} yet</p>
      <p class="sw-empty-copy">Notes you add here show up as rows, with their properties as columns.</p>
      <button type="button" class="sw-btn sw-btn-primary" onclick={onCreateNote}>
        {@render icon("plus")} New note
      </button>
    {:else}
      <p class="sw-empty-title">No notes match</p>
      <p class="sw-empty-copy">Try a different search or remove a filter.</p>
      {#if hasNarrowing}
        <button type="button" class="sw-btn" onclick={clearNarrowing}>Clear filters</button>
      {/if}
    {/if}
  </div>
{/snippet}

<section class="sw" data-density={density} aria-label="{space} workspace">
  {#if pulseItems.length > 0}
    <div class="sw-pulse" role="region" aria-label="Upcoming dates">
      <span class="sw-pulse-label">{@render icon("calendar")} Coming up</span>
      <div class="sw-pulse-items">
        {#each shownPulseItems as item (`${item.memoId}-${item.propertyKey}`)}
          {@const tone = pulseTone(item)}
          <button
            type="button"
            class="sw-pulse-chip"
            data-tone={tone.tone}
            title="{item.propertyKey} · {item.dateKey}"
            onclick={() => openPulse(item)}
          >
            <span class="sw-pulse-title">{item.title}</span>
            <span class="sw-pulse-when">{tone.label}</span>
          </button>
        {/each}
        {#if pulseItems.length > 5}
          <button
            type="button"
            class="sw-pulse-more"
            aria-expanded={pulseExpanded}
            onclick={() => (pulseExpanded = !pulseExpanded)}
          >
            {pulseExpanded ? "Show less" : `+${pulseItems.length - 5} more`}
          </button>
        {/if}
      </div>
    </div>
  {/if}

  <div class="sw-bar">
    <div
      class="sw-switcher-scroll"
      role="presentation"
      onpointerdowncapture={() => (lastInputWasPointer = true)}
      onkeydowncapture={() => (lastInputWasPointer = false)}
    >
      <SegmentedControl
        aria-label="Space views"
        class="sw-switcher"
        value={switcherValue}
        onValueChange={(value) => {
          if (typeof value === "string") selectView(value)
        }}
      >
        <SegmentedControlIndicator class="sw-switcher-pill" />
        <SegmentedControlItem class="sw-switcher-item" value={BUILTIN_SPACE_VIEW_GRID}>
          {@render icon("grid")}<span>Grid</span>
        </SegmentedControlItem>
        <SegmentedControlItem class="sw-switcher-item" value={BUILTIN_SPACE_VIEW_TABLE}>
          {@render icon("table")}<span>Table</span>
        </SegmentedControlItem>
        <SegmentedControlItem class="sw-switcher-item" value={BUILTIN_SPACE_VIEW_LIST}>
          {@render icon("list")}<span>List</span>
        </SegmentedControlItem>
        {#each views as view (view.id)}
          <SegmentedControlItem class="sw-switcher-item sw-switcher-saved" value={view.id}>
            {@render icon(view.layout)}<span>{view.name}</span>
          </SegmentedControlItem>
        {/each}
      </SegmentedControl>
    </div>

    {#if savedView}
      <Popover
        open={settingsOpen}
        onOpenChange={(open) => {
          settingsOpen = open
          confirmingDelete = false
          if (open) renameValue = savedView?.name ?? ""
        }}
      >
        <PopoverTrigger class="sw-icon-btn" aria-label="View settings for {savedView.name}">
          {@render icon("more")}
        </PopoverTrigger>
        <PopoverContent class="sw-pop" side="bottom" align="start" sideOffset={6}>
          <PopoverTitle class="sw-pop-title">View settings</PopoverTitle>
          <form
            class="sw-pop-form"
            onsubmit={(event) => {
              event.preventDefault()
              void renameView()
            }}
          >
            <label class="sw-field">
              <span>Name</span>
              <input bind:value={renameValue} maxlength="60" autocomplete="off" />
            </label>
            <button
              type="submit"
              class="sw-btn"
              disabled={isSaving || !renameValue.trim() || renameValue.trim() === savedView.name}
            >
              Rename
            </button>
          </form>
          <div class="sw-pop-danger">
            {#if confirmingDelete}
              <span>Delete this view? Notes are not affected.</span>
              <div class="sw-pop-row">
                <button type="button" class="sw-btn" onclick={() => (confirmingDelete = false)}>
                  Keep
                </button>
                <button
                  type="button"
                  class="sw-btn sw-btn-danger"
                  disabled={isSaving}
                  onclick={() => void deleteView()}
                >
                  Delete view
                </button>
              </div>
            {:else}
              <button type="button" class="sw-btn sw-btn-quiet-danger" onclick={() => (confirmingDelete = true)}>
                Delete view…
              </button>
            {/if}
          </div>
        </PopoverContent>
      </Popover>
    {/if}

    <Popover
      open={createOpen}
      onOpenChange={(open) => {
        createOpen = open
        if (open) createLayout = layout
      }}
    >
      <PopoverTrigger class="sw-btn sw-btn-ghost sw-new-view">
        {@render icon("plus")}<span>View</span>
      </PopoverTrigger>
      <PopoverContent class="sw-pop" side="bottom" align="start" sideOffset={6}>
        <PopoverTitle class="sw-pop-title">Save as a view</PopoverTitle>
        <p class="sw-pop-copy">Keeps the current search, filters, sort, grouping and columns.</p>
        <form
          class="sw-pop-form"
          onsubmit={(event) => {
            event.preventDefault()
            void createView()
          }}
        >
          <label class="sw-field">
            <span>Name</span>
            <input
              bind:value={createName}
              maxlength="60"
              placeholder="e.g. Renewing soon"
              autocomplete="off"
            />
          </label>
          <SegmentedControl
            aria-label="Layout"
            class="sw-switcher sw-switcher-sm"
            value={createLayout}
            onValueChange={(value) => {
              if (value === "grid" || value === "table" || value === "list") createLayout = value
            }}
          >
            <SegmentedControlIndicator class="sw-switcher-pill" />
            <SegmentedControlItem class="sw-switcher-item" value="table">
              {@render icon("table")}<span>Table</span>
            </SegmentedControlItem>
            <SegmentedControlItem class="sw-switcher-item" value="list">
              {@render icon("list")}<span>List</span>
            </SegmentedControlItem>
            <SegmentedControlItem class="sw-switcher-item" value="grid">
              {@render icon("grid")}<span>Grid</span>
            </SegmentedControlItem>
          </SegmentedControl>
          <button type="submit" class="sw-btn sw-btn-primary" disabled={isSaving}>
            {isSaving ? "Saving…" : "Create view"}
          </button>
        </form>
      </PopoverContent>
    </Popover>

    <span class="sw-count" aria-live="polite">
      {#if showsCollection && visibleMemos.length !== memos.length}
        {visibleMemos.length} of {memos.length}
      {:else}
        {memos.length} {memos.length === 1 ? "note" : "notes"}
      {/if}
    </span>
  </div>

  {#if showsCollection}
    <div class="sw-tools">
      <label class="sw-search">
        {@render icon("search")}
        <span class="sw-sr">Search this view</span>
        <input
          type="search"
          value={draft.search}
          placeholder="Search {space}"
          oninput={(event) => patchDraft({ search: event.currentTarget.value })}
        />
      </label>

      <div class="sw-tool-row">
      <Popover open={askOpen} onOpenChange={(open) => (askOpen = open)}>
        <PopoverTrigger class="sw-btn sw-tool sw-ask">
          {@render icon("sparkle")}<span>Ask</span>
        </PopoverTrigger>
        <PopoverContent class="sw-pop sw-pop-wide" side="bottom" align="start" sideOffset={6}>
          <PopoverTitle class="sw-pop-title">Ask this Space</PopoverTitle>
          <p class="sw-pop-copy">
            Describe what you want to see. The filter, sort and grouping are set for you, and you
            can adjust or save them afterwards.
          </p>
          <form
            class="sw-pop-form"
            onsubmit={(event) => {
              event.preventDefault()
              void askAi()
            }}
          >
            <label class="sw-field">
              <span>Request</span>
              <textarea
                bind:value={askText}
                rows="3"
                maxlength="300"
                placeholder="e.g. active tools renewing in the next 30 days, most expensive first"
                onkeydown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey) {
                    event.preventDefault()
                    void askAi()
                  }
                }}
              ></textarea>
            </label>
            <button
              type="submit"
              class="sw-btn sw-btn-primary"
              disabled={isAsking || askText.trim().length < 3}
            >
              {#if isAsking}
                <span class="sw-spinner" aria-hidden="true"></span> Working…
              {:else}
                {@render icon("sparkle")} Build view
              {/if}
            </button>
            <p class="sw-pop-note">
              Sends the property names and options of this Space to your AI provider. Note text is
              not sent.
            </p>
          </form>
        </PopoverContent>
      </Popover>

      <Popover open={filterOpen} onOpenChange={(open) => (filterOpen = open)}>
        <PopoverTrigger class="sw-btn sw-tool" data-active={activeFilterCount > 0 ? "" : undefined}>
          {@render icon("filter")}<span>Filter</span>
          {#if activeFilterCount > 0}<span class="sw-badge">{activeFilterCount}</span>{/if}
        </PopoverTrigger>
        <PopoverContent class="sw-pop" side="bottom" align="start" sideOffset={6}>
          <PopoverTitle class="sw-pop-title">Add a filter</PopoverTitle>
          <form
            class="sw-pop-form"
            onsubmit={(event) => {
              event.preventDefault()
              addColumnFilter()
            }}
          >
            <label class="sw-field">
              <span>Property</span>
              <select bind:value={filterProperty}>
                <option value="content">Note text</option>
                {#each orderedKeys as key (key)}
                  <option value={key}>{key}</option>
                {/each}
              </select>
            </label>
            <label class="sw-field">
              <span>Contains</span>
              <input bind:value={filterText} placeholder="Type a value" autocomplete="off" />
            </label>
            <button type="submit" class="sw-btn sw-btn-primary" disabled={!filterText.trim()}>
              Add filter
            </button>
          </form>
        </PopoverContent>
      </Popover>

      {#if lifecycleKeys.size > 0}
        <Menu>
          <MenuTrigger class="sw-btn sw-tool" data-active={dateWindow ? "" : undefined}>
            {@render icon("calendar")}
            <span>{dateWindow ? conditionLabel(dateWindow) : "When"}</span>
          </MenuTrigger>
          <MenuContent class="sw-menu" side="bottom" align="start" sideOffset={6}>
            <MenuRadioGroup
              value={dateWindow ? `${dateWindow.key}\u0000${dateWindow.op}` : ""}
              onValueChange={(value) => setDateWindow(String(value ?? ""))}
            >
              <MenuRadioItem class="sw-menu-item" value="">
                {@render radioMark()}Any time
              </MenuRadioItem>
              {#each [...lifecycleKeys] as key (key)}
                <MenuSeparator class="sw-menu-sep" />
                <MenuGroupLabel class="sw-menu-label">{key}</MenuGroupLabel>
                {#each DATE_WINDOWS as window (window.op)}
                  <MenuRadioItem class="sw-menu-item" value={`${key}\u0000${window.op}`}>
                    {@render radioMark()}{window.label}
                  </MenuRadioItem>
                {/each}
              {/each}
            </MenuRadioGroup>
          </MenuContent>
        </Menu>
      {/if}

      <Menu>
        <MenuTrigger class="sw-btn sw-tool" data-active={draft.sortKey !== "createdAt" ? "" : undefined}>
          {@render icon("sort")}
          <span>{draft.sortKey === "createdAt" ? "Sort" : columnLabel(draft.sortKey)}</span>
          {#if draft.sortKey !== "createdAt"}
            {@render icon(draft.sortDir === "asc" ? "arrow-up" : "arrow-down")}
          {/if}
        </MenuTrigger>
        <MenuContent class="sw-menu" side="bottom" align="start" sideOffset={6}>
          <MenuRadioGroup
            value={draft.sortKey}
            onValueChange={(value) => {
              if (typeof value === "string" && value !== draft.sortKey) setSort(value)
            }}
          >
            <MenuGroupLabel class="sw-menu-label">Sort by</MenuGroupLabel>
            <MenuRadioItem class="sw-menu-item" value="createdAt">
              {@render radioMark()}Created
            </MenuRadioItem>
            <MenuRadioItem class="sw-menu-item" value="content">
              {@render radioMark()}Note
            </MenuRadioItem>
            {#each orderedKeys as key (key)}
              <MenuRadioItem class="sw-menu-item" value={key}>
                {@render radioMark()}{key}
              </MenuRadioItem>
            {/each}
          </MenuRadioGroup>
          <MenuSeparator class="sw-menu-sep" />
          <MenuRadioGroup
            value={draft.sortDir}
            onValueChange={(value) => {
              if (value === "asc" || value === "desc") patchDraft({ sortDir: value })
            }}
          >
            <MenuRadioItem class="sw-menu-item" value="asc">
              {@render radioMark()}Ascending
            </MenuRadioItem>
            <MenuRadioItem class="sw-menu-item" value="desc">
              {@render radioMark()}Descending
            </MenuRadioItem>
          </MenuRadioGroup>
        </MenuContent>
      </Menu>

      {#if orderedKeys.length > 0}
        <Menu>
          <MenuTrigger class="sw-btn sw-tool" data-active={groupBy ? "" : undefined}>
            {@render icon("group")}<span>{groupBy ? groupBy : "Group"}</span>
          </MenuTrigger>
          <MenuContent class="sw-menu" side="bottom" align="start" sideOffset={6}>
            <MenuRadioGroup
              value={groupBy}
              onValueChange={(value) => patchDraft({ groupBy: String(value ?? "") })}
            >
              <MenuGroupLabel class="sw-menu-label">Group by</MenuGroupLabel>
              <MenuRadioItem class="sw-menu-item" value="">
                {@render radioMark()}No grouping
              </MenuRadioItem>
              {#each orderedKeys as key (key)}
                <MenuRadioItem class="sw-menu-item" value={key}>
                  {@render radioMark()}{key}
                </MenuRadioItem>
              {/each}
            </MenuRadioGroup>
          </MenuContent>
        </Menu>

        <Menu>
          <MenuTrigger
            class="sw-btn sw-tool"
            data-active={draft.columns ? "" : undefined}
            aria-label="Properties and density"
          >
            {@render icon("columns")}<span>Properties</span>
          </MenuTrigger>
          <MenuContent class="sw-menu" side="bottom" align="end" sideOffset={6}>
            <MenuGroup>
              <MenuGroupLabel class="sw-menu-label">Show</MenuGroupLabel>
              {#each orderedKeys as key (key)}
                <MenuCheckboxItem
                  class="sw-menu-item"
                  value={key}
                  checked={columns.includes(key)}
                  onCheckedChange={(checked) => toggleColumn(key, checked)}
                >
                  {@render radioMark()}{key}
                </MenuCheckboxItem>
              {/each}
            </MenuGroup>
            {#if draft.columns}
              <MenuItem class="sw-menu-item sw-menu-action" onSelect={() => patchDraft({ columns: null })}>
                Show all properties
              </MenuItem>
            {/if}
            <MenuSeparator class="sw-menu-sep" />
            <MenuRadioGroup
              value={density}
              onValueChange={(value) => {
                if (value === "comfortable" || value === "compact") setDensity(value)
              }}
            >
              <MenuGroupLabel class="sw-menu-label">Row height</MenuGroupLabel>
              <MenuRadioItem class="sw-menu-item" value="comfortable">
                {@render radioMark()}Comfortable
              </MenuRadioItem>
              <MenuRadioItem class="sw-menu-item" value="compact">
                {@render radioMark()}Compact
              </MenuRadioItem>
            </MenuRadioGroup>
          </MenuContent>
        </Menu>
      {/if}

      </div>

      {#if isDirty}
        <div class="sw-dirty">
          <span>Unsaved changes</span>
          <button type="button" class="sw-btn sw-btn-ghost" onclick={() => discardDraft()}>Reset</button>
          <button
            type="button"
            class="sw-btn sw-btn-primary"
            disabled={isSaving}
            onclick={() => void saveChanges()}
          >
            Save
          </button>
        </div>
      {/if}
    </div>

    {#if activeFilterCount > 0}
      <div class="sw-filters" aria-label="Active filters">
        {#each draft.conditions as condition (`${condition.key}-${condition.op}-${condition.value ?? ""}`)}
          <span class="sw-filter-chip">
            {conditionLabel(condition)}
            <button
              type="button"
              aria-label="Remove filter {conditionLabel(condition)}"
              onclick={() => removeCondition(condition)}
            >
              {@render icon("close")}
            </button>
          </span>
        {/each}
        {#each Object.entries(draft.columnFilters) as [key, value] (key)}
          {#if value.trim()}
            <span class="sw-filter-chip">
              {columnLabel(key)} contains “{value}”
              <button
                type="button"
                aria-label="Remove filter on {columnLabel(key)}"
                onclick={() => removeColumnFilter(key)}
              >
                {@render icon("close")}
              </button>
            </span>
          {/if}
        {/each}
        <button type="button" class="sw-filter-clear" onclick={clearNarrowing}>Clear all</button>
      </div>
    {/if}

    {#key activeViewId}
      <div class="sw-panel" class:sw-entering={entering}>
        {#if visibleMemos.length === 0}
          {@render emptyState()}
        {:else if layout === "list"}
          <div class="sw-list" role="presentation" onkeydown={onRowsKeydown}>
            {#each groups as group (group.value)}
              {@const collapsed = Boolean(groupBy && collapsedGroups[groupKey(group.value)])}
              {#if groupBy}
                <button
                  type="button"
                  class="sw-group-head"
                  aria-expanded={!collapsed}
                  onclick={() => toggleGroup(group.value)}
                >
                  <span class="sw-group-caret" data-collapsed={collapsed ? "" : undefined}>
                    {@render icon("chevron")}
                  </span>
                  {#if typeOf(groupBy) === "select" && group.value}
                    <span class="sw-chip" data-hue={chipHue(group.value)}>{group.label}</span>
                  {:else}
                    <span class="sw-group-name">{group.label}</span>
                  {/if}
                  <span class="sw-group-count">{group.memos.length}</span>
                  {#each summaryColumns as key (key)}
                    <span class="sw-group-sum">
                      {key} <strong>{calcValue(group.memos, key)}</strong>
                    </span>
                  {/each}
                </button>
              {/if}
              {#if !collapsed}
                <ul class="sw-list-rows">
                  {#each group.memos as memo, index (memo.id)}
                    {@const preview = notePreview(memo.content)}
                    <li
                      class="sw-row sw-list-row"
                      style:--i={Math.min(index, 12)}
                      animate:flip={{ duration: flipDuration, easing: cubicOut }}
                    >
                      <button
                        type="button"
                        class="sw-list-main"
                        data-row-title
                        onclick={() => onOpenNote(memo)}
                      >
                        <span class="sw-title">
                          {#if memo.isPinned}
                            <span class="sw-pin" title="Pinned">{@render icon("pin")}</span>
                          {/if}
                          <span class="sw-title-text">{noteTitle(memo.content)}</span>
                        </span>
                        {#if preview && density === "comfortable"}
                          <span class="sw-preview">{preview}</span>
                        {/if}
                      </button>
                      <div class="sw-list-meta">
                        {#each columns.filter((key) => key !== groupBy).slice(0, 5) as key (key)}
                          {@const value = readSpaceValue(memo, key)}
                          {#if !isEmptyValue(value) && !(typeOf(key) === "boolean" && !isTrue(value))}
                            <span class="sw-meta" data-type={typeOf(key)}>
                              {#if typeOf(key) === "boolean"}
                                <span class="sw-meta-flag">{@render icon("check")}{key}</span>
                              {:else}
                                {#if typeOf(key) !== "select" && typeOf(key) !== "url"}
                                  <span class="sw-meta-key">{key}</span>
                                {/if}
                                {@render valueCell(memo, key)}
                              {/if}
                            </span>
                          {/if}
                        {/each}
                      </div>
                    </li>
                  {/each}
                </ul>
              {/if}
            {/each}
          </div>
        {:else}
          <div class="sw-table-wrap" role="presentation" onkeydown={onRowsKeydown}>
            <table class="sw-table">
              <thead>
                <tr>
                  <th scope="col" class="sw-col-title" aria-sort={ariaSort("content")}>
                    <button type="button" class="sw-th" onclick={() => setSort("content")}>
                      <span>Note</span>
                      {#if draft.sortKey === "content"}
                        {@render icon(draft.sortDir === "asc" ? "arrow-up" : "arrow-down")}
                      {/if}
                    </button>
                  </th>
                  {#each columns as key (key)}
                    <th scope="col" data-type={typeOf(key)} aria-sort={ariaSort(key)}>
                      <button type="button" class="sw-th" onclick={() => setSort(key)}>
                        <span>{key}</span>
                        {#if draft.sortKey === key}
                          {@render icon(draft.sortDir === "asc" ? "arrow-up" : "arrow-down")}
                        {/if}
                      </button>
                    </th>
                  {/each}
                </tr>
              </thead>
              {#each groups as group (group.value)}
                {@const collapsed = Boolean(groupBy && collapsedGroups[groupKey(group.value)])}
                <tbody>
                  {#if groupBy}
                    <tr class="sw-group-row">
                      <th colspan={columns.length + 1} scope="colgroup">
                        <button
                          type="button"
                          class="sw-group-head"
                          aria-expanded={!collapsed}
                          onclick={() => toggleGroup(group.value)}
                        >
                          <span class="sw-group-caret" data-collapsed={collapsed ? "" : undefined}>
                            {@render icon("chevron")}
                          </span>
                          {#if typeOf(groupBy) === "select" && group.value}
                            <span class="sw-chip" data-hue={chipHue(group.value)}>{group.label}</span>
                          {:else}
                            <span class="sw-group-name">{group.label}</span>
                          {/if}
                          <span class="sw-group-count">{group.memos.length}</span>
                          {#each summaryColumns as key (key)}
                            <span class="sw-group-sum">
                              {key} <strong>{calcValue(group.memos, key)}</strong>
                            </span>
                          {/each}
                        </button>
                      </th>
                    </tr>
                  {/if}
                  {#if !collapsed}
                    {#each group.memos as memo, index (memo.id)}
                      {@const preview = notePreview(memo.content, 90)}
                      <tr class="sw-row" style:--i={Math.min(index, 12)} onclick={() => onOpenNote(memo)}>
                        <td class="sw-col-title">
                          <button
                            type="button"
                            class="sw-title-btn"
                            data-row-title
                            onclick={(event) => {
                              event.stopPropagation()
                              onOpenNote(memo)
                            }}
                          >
                            <span class="sw-title">
                              {#if memo.isPinned}
                                <span class="sw-pin" title="Pinned">{@render icon("pin")}</span>
                              {/if}
                              <span class="sw-title-text">{noteTitle(memo.content)}</span>
                            </span>
                            {#if preview && density === "comfortable"}
                              <span class="sw-preview">{preview}</span>
                            {/if}
                          </button>
                        </td>
                        {#each columns as key (key)}
                          <td data-type={typeOf(key)}>{@render valueCell(memo, key)}</td>
                        {/each}
                      </tr>
                    {/each}
                  {/if}
                </tbody>
              {/each}
              <tfoot>
                <tr>
                  {#each ["content", ...columns] as key (key)}
                    <td class={key === "content" ? "sw-col-title" : undefined} data-type={typeOf(key)}>
                      <Menu>
                        <MenuTrigger
                          class="sw-calc"
                          data-empty={calcFor(key) === "none" ? "" : undefined}
                          aria-label="Calculation for {columnLabel(key)}"
                        >
                          {#if calcFor(key) === "none"}
                            <span class="sw-calc-add">Calculate</span>
                          {:else}
                            <span class="sw-calc-label">{CALC_LABELS[calcFor(key)]}</span>
                            <span class="sw-calc-value">{calcValue(visibleMemos, key)}</span>
                          {/if}
                        </MenuTrigger>
                        <MenuContent class="sw-menu" side="top" align="start" sideOffset={6}>
                          <MenuRadioGroup
                            value={calcFor(key)}
                            onValueChange={(value) => setCalc(key, value as SpaceViewCalc)}
                          >
                            <MenuGroupLabel class="sw-menu-label">{columnLabel(key)}</MenuGroupLabel>
                            {#each calcOptions(key) as calc (calc)}
                              <MenuRadioItem class="sw-menu-item" value={calc}>
                                {@render radioMark()}{CALC_LABELS[calc]}
                              </MenuRadioItem>
                            {/each}
                          </MenuRadioGroup>
                        </MenuContent>
                      </Menu>
                    </td>
                  {/each}
                </tr>
              </tfoot>
            </table>
          </div>
        {/if}
      </div>
    {/key}
  {/if}
</section>

<style>
  .sw {
    --sw-row-y: 0.6rem;
    --sw-radius: var(--radius-lg, 10px);
    --sw-line: var(--color-border, #e6ddd2);
    --sw-hover: var(--color-surface-hover, #f0ebe1);
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
    margin-bottom: 1rem;
    color: var(--color-primary, #1c1917);
    min-width: 0;
  }
  .sw[data-density="compact"] {
    --sw-row-y: 0.32rem;
  }
  .sw-sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
  .sw :global(.sw-icon) {
    flex: none;
  }

  /* ── Buttons ─────────────────────────────────────────────────────────────── */
  .sw :global(.sw-btn),
  :global(.sw-pop .sw-btn) {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.35rem;
    min-height: 2rem;
    padding: 0.3rem 0.7rem;
    border: 1px solid var(--color-border-strong, #d6cfc3);
    border-radius: var(--radius-md, 6px);
    background: var(--color-surface, #fff);
    color: var(--color-primary, #1c1917);
    font: inherit;
    font-size: 0.85rem;
    font-weight: 550;
    line-height: 1.2;
    white-space: nowrap;
    cursor: pointer;
    transition:
      background-color var(--duration-ui, 180ms) ease,
      border-color var(--duration-ui, 180ms) ease,
      transform var(--duration-press, 140ms) var(--ease-out, ease-out);
  }
  .sw :global(.sw-btn:active:not(:disabled)),
  :global(.sw-pop .sw-btn:active:not(:disabled)),
  .sw :global(.sw-icon-btn:active) {
    transform: scale(0.97);
  }
  .sw :global(.sw-btn:disabled),
  :global(.sw-pop .sw-btn:disabled) {
    opacity: 0.5;
    cursor: default;
  }
  .sw :global(.sw-btn:focus-visible),
  :global(.sw-pop .sw-btn:focus-visible),
  .sw :global(.sw-icon-btn:focus-visible),
  .sw :global(.sw-th:focus-visible),
  .sw :global(.sw-calc:focus-visible),
  .sw-title-btn:focus-visible,
  .sw-list-main:focus-visible,
  .sw-group-head:focus-visible,
  .sw-pulse-chip:focus-visible {
    outline: 2px solid var(--color-tertiary, #c84b31);
    outline-offset: 2px;
  }
  :global(.sw-pop .sw-btn-primary),
  .sw :global(.sw-btn-primary) {
    border-color: transparent;
    background: var(--color-tertiary, #c84b31);
    color: var(--color-on-primary, #fff);
  }
  .sw :global(.sw-btn-ghost) {
    border-color: transparent;
    background: transparent;
    color: var(--color-secondary, #655d53);
  }
  :global(.sw-pop .sw-btn-danger) {
    border-color: transparent;
    background: var(--color-accent-rose, #be123c);
    color: #fff;
  }
  :global(.sw-pop .sw-btn-quiet-danger) {
    border-color: transparent;
    background: transparent;
    color: var(--color-accent-rose, #be123c);
    padding-inline: 0;
  }
  .sw :global(.sw-icon-btn) {
    display: inline-grid;
    place-items: center;
    width: 2rem;
    height: 2rem;
    border: 0;
    border-radius: var(--radius-md, 6px);
    background: transparent;
    color: var(--color-secondary, #655d53);
    cursor: pointer;
    transition:
      background-color var(--duration-ui, 180ms) ease,
      transform var(--duration-press, 140ms) var(--ease-out, ease-out);
  }
  .sw :global(.sw-tool[data-active]) {
    border-color: transparent;
    background: var(--color-tertiary-soft, #f8e7e2);
    color: var(--color-tertiary-hover, #b03e26);
  }
  .sw :global(.sw-ask .sw-icon) {
    color: var(--color-tertiary, #c84b31);
  }
  .sw :global(.sw-tool > span:not(.sw-badge)) {
    max-width: 11rem;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .sw-badge {
    display: inline-grid;
    place-items: center;
    min-width: 1.15rem;
    height: 1.15rem;
    padding: 0 0.3rem;
    border-radius: 999px;
    background: var(--color-tertiary, #c84b31);
    color: var(--color-on-primary, #fff);
    font-size: 0.7rem;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }
  @media (hover: hover) and (pointer: fine) {
    .sw :global(.sw-btn:hover:not(:disabled):not(.sw-btn-primary):not([data-active])),
    :global(.sw-pop .sw-btn:hover:not(:disabled):not(.sw-btn-primary):not(.sw-btn-danger)),
    .sw :global(.sw-icon-btn:hover) {
      background: var(--color-surface-hover, #f0ebe1);
    }
    :global(.sw-pop .sw-btn-primary:hover:not(:disabled)),
    .sw :global(.sw-btn-primary:hover:not(:disabled)) {
      background: var(--color-tertiary-hover, #b03e26);
    }
  }

  /* ── Coming-up strip ─────────────────────────────────────────────────────── */
  .sw-pulse {
    display: flex;
    align-items: flex-start;
    gap: 0.6rem;
    padding: 0.5rem 0.65rem;
    border: 1px solid var(--sw-line);
    border-radius: var(--sw-radius);
    background: var(--color-surface-subtle, #faf8f4);
  }
  .sw-pulse-label {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    padding-top: 0.28rem;
    color: var(--color-secondary, #655d53);
    font-size: 0.78rem;
    font-weight: 650;
    white-space: nowrap;
  }
  .sw-pulse-items {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
    min-width: 0;
  }
  .sw-pulse-chip {
    display: inline-flex;
    align-items: baseline;
    gap: 0.45rem;
    max-width: 100%;
    padding: 0.25rem 0.6rem;
    border: 1px solid var(--sw-line);
    border-radius: 999px;
    background: var(--color-surface, #fff);
    color: var(--color-primary, #1c1917);
    font: inherit;
    font-size: 0.82rem;
    cursor: pointer;
    transition:
      background-color var(--duration-ui, 180ms) ease,
      transform var(--duration-press, 140ms) var(--ease-out, ease-out);
  }
  .sw-pulse-chip:active {
    transform: scale(0.97);
  }
  .sw-pulse-title {
    overflow: hidden;
    font-weight: 600;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .sw-pulse-when {
    color: var(--color-secondary, #655d53);
    font-size: 0.76rem;
    white-space: nowrap;
  }
  .sw-pulse-chip[data-tone="expired"] {
    border-color: transparent;
    background: var(--color-accent-rose-soft, #fbe9ee);
  }
  .sw-pulse-chip[data-tone="expired"] .sw-pulse-when {
    color: var(--color-accent-rose, #be123c);
    font-weight: 600;
  }
  .sw-pulse-chip[data-tone="soon"],
  .sw-pulse-chip[data-tone="today"] {
    border-color: transparent;
    background: var(--color-accent-amber-soft, #fbf0df);
  }
  .sw-pulse-chip[data-tone="soon"] .sw-pulse-when,
  .sw-pulse-chip[data-tone="today"] .sw-pulse-when {
    color: var(--color-accent-amber, #b45309);
    font-weight: 600;
  }
  .sw-pulse-more {
    border: 0;
    background: transparent;
    color: var(--color-secondary, #655d53);
    font: inherit;
    font-size: 0.8rem;
    font-weight: 600;
    cursor: pointer;
    padding: 0.25rem 0.4rem;
  }

  /* ── View switcher ───────────────────────────────────────────────────────── */
  .sw-bar {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    min-width: 0;
  }
  .sw-switcher-scroll {
    min-width: 0;
    overflow-x: auto;
    scrollbar-width: none;
    border-radius: var(--sw-radius);
  }
  .sw-switcher-scroll::-webkit-scrollbar {
    display: none;
  }
  .sw :global(.sw-switcher),
  :global(.sw-pop .sw-switcher) {
    position: relative;
    display: inline-flex;
    gap: 2px;
    padding: 3px;
    border-radius: var(--sw-radius, 10px);
    background: var(--color-surface-active, #e7e0d3);
    isolation: isolate;
  }
  .sw :global(.sw-switcher-pill),
  :global(.sw-pop .sw-switcher-pill) {
    position: absolute;
    z-index: -1;
    top: var(--segmented-control-indicator-top);
    left: var(--segmented-control-indicator-left);
    width: var(--segmented-control-indicator-width);
    height: var(--segmented-control-indicator-height);
    border-radius: calc(var(--sw-radius, 10px) - 3px);
    background: var(--color-surface, #fff);
    box-shadow: var(--shadow-card, 0 1px 3px rgb(0 0 0 / 0.08));
    transition:
      left 220ms var(--ease-out, ease-out),
      width 220ms var(--ease-out, ease-out),
      top 220ms var(--ease-out, ease-out),
      height 220ms var(--ease-out, ease-out);
  }
  .sw :global(.sw-switcher-pill:not([data-visible])),
  :global(.sw-pop .sw-switcher-pill:not([data-visible])) {
    visibility: hidden;
  }
  .sw :global(.sw-switcher-pill[data-activation-direction="none"]),
  :global(.sw-pop .sw-switcher-pill[data-activation-direction="none"]) {
    transition: none;
  }
  .sw :global(.sw-switcher-item),
  :global(.sw-pop .sw-switcher-item) {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    min-height: 1.9rem;
    padding: 0.25rem 0.7rem;
    border: 0;
    border-radius: calc(var(--sw-radius, 10px) - 3px);
    background: transparent;
    color: var(--color-secondary, #655d53);
    font: inherit;
    font-size: 0.86rem;
    font-weight: 600;
    white-space: nowrap;
    cursor: pointer;
    transition: color var(--duration-ui, 180ms) ease;
  }
  .sw :global(.sw-switcher-item[data-checked]),
  :global(.sw-pop .sw-switcher-item[data-checked]) {
    color: var(--color-primary, #1c1917);
  }
  .sw :global(.sw-switcher-item:focus-visible),
  :global(.sw-pop .sw-switcher-item:focus-visible) {
    outline: 2px solid var(--color-tertiary, #c84b31);
    outline-offset: -2px;
  }
  .sw :global(.sw-switcher-saved > span) {
    max-width: 10rem;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  /* In the popover the layout picker spans the form, each option an equal third. */
  :global(.sw-pop .sw-switcher-sm) {
    display: flex;
    width: 100%;
  }
  :global(.sw-pop .sw-switcher-sm .sw-switcher-item) {
    flex: 1 1 0;
    justify-content: center;
    min-width: 0;
  }
  .sw-count {
    margin-left: auto;
    color: var(--color-secondary, #655d53);
    font-size: 0.8rem;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  /* ── Toolbar ─────────────────────────────────────────────────────────────── */
  .sw-tools {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.4rem;
  }
  .sw-tool-row {
    display: contents;
  }
  .sw-search {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    min-height: 2rem;
    min-width: min(16rem, 100%);
    padding: 0 0.6rem;
    border: 1px solid var(--color-border-strong, #d6cfc3);
    border-radius: var(--radius-md, 6px);
    background: var(--color-surface, #fff);
    color: var(--color-secondary, #655d53);
    transition: border-color var(--duration-ui, 180ms) ease;
  }
  .sw-search:focus-within {
    border-color: var(--color-tertiary, #c84b31);
  }
  .sw-search input {
    flex: 1;
    min-width: 0;
    width: auto;
    padding: 0.3rem 0;
    border: 0;
    outline: 0;
    background: transparent;
    color: var(--color-primary, #1c1917);
    font: inherit;
    font-size: 0.88rem;
  }
  .sw-dirty {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    margin-left: auto;
    color: var(--color-secondary, #655d53);
    font-size: 0.8rem;
    opacity: 1;
    transition: opacity var(--duration-ui, 180ms) ease;
    @starting-style {
      opacity: 0;
    }
  }
  .sw-filters {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.35rem;
  }
  .sw-filter-chip {
    display: inline-flex;
    align-items: center;
    gap: 0.2rem;
    padding: 0.15rem 0.2rem 0.15rem 0.6rem;
    border-radius: 999px;
    background: var(--color-surface-active, #e7e0d3);
    font-size: 0.8rem;
    font-weight: 550;
  }
  .sw-filter-chip button {
    display: inline-grid;
    place-items: center;
    width: 1.35rem;
    height: 1.35rem;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: transparent;
    color: var(--color-secondary, #655d53);
    cursor: pointer;
  }
  .sw-filter-clear {
    border: 0;
    background: transparent;
    color: var(--color-secondary, #655d53);
    font: inherit;
    font-size: 0.8rem;
    font-weight: 600;
    text-decoration: underline;
    text-underline-offset: 2px;
    cursor: pointer;
  }

  /* ── Shared cell pieces ──────────────────────────────────────────────────── */
  .sw-chip {
    display: inline-flex;
    align-items: center;
    max-width: 14rem;
    padding: 0.1rem 0.5rem;
    overflow: hidden;
    border-radius: 999px;
    background: var(--color-surface-active, #e7e0d3);
    color: var(--color-primary, #1c1917);
    font-size: 0.78rem;
    font-weight: 600;
    line-height: 1.5;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .sw-chip[data-hue="0"] {
    background: var(--color-accent-cobalt-soft);
    color: var(--color-accent-cobalt);
  }
  .sw-chip[data-hue="1"] {
    background: var(--color-accent-emerald-soft);
    color: var(--color-accent-emerald);
  }
  .sw-chip[data-hue="2"] {
    background: var(--color-accent-amber-soft);
    color: var(--color-accent-amber);
  }
  .sw-chip[data-hue="3"] {
    background: var(--color-accent-violet-soft);
    color: var(--color-accent-violet);
  }
  .sw-chip[data-hue="4"] {
    background: var(--color-accent-rose-soft);
    color: var(--color-accent-rose);
  }
  .sw-chip[data-hue="5"] {
    background: var(--color-accent-teal-soft);
    color: var(--color-accent-teal);
  }
  .sw-empty-value {
    color: color-mix(in srgb, var(--color-secondary, #655d53) 55%, transparent);
  }
  .sw-bool {
    display: inline-grid;
    place-items: center;
    width: 1.25rem;
    height: 1.25rem;
    border-radius: 50%;
    color: color-mix(in srgb, var(--color-secondary, #655d53) 60%, transparent);
  }
  .sw-bool[data-on] {
    background: var(--color-accent-emerald-soft);
    color: var(--color-accent-emerald);
  }
  .sw-date {
    display: inline-flex;
    align-items: baseline;
    gap: 0.4rem;
    white-space: nowrap;
  }
  .sw-date-rel {
    color: var(--color-secondary, #655d53);
    font-size: 0.76rem;
  }
  .sw-date[data-tone="expired"] .sw-date-rel {
    color: var(--color-accent-rose, #be123c);
    font-weight: 600;
  }
  .sw-date[data-tone="soon"] .sw-date-rel,
  .sw-date[data-tone="today"] .sw-date-rel {
    color: var(--color-accent-amber, #b45309);
    font-weight: 600;
  }
  .sw-link {
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
    max-width: 14rem;
    color: var(--color-secondary, #655d53);
    text-decoration: none;
  }
  .sw-link > span {
    overflow: hidden;
    text-decoration: underline;
    text-decoration-color: var(--color-border-strong, #d6cfc3);
    text-overflow: ellipsis;
    text-underline-offset: 3px;
    white-space: nowrap;
  }
  .sw-link :global(.sw-icon) {
    width: 12px;
    height: 12px;
    opacity: 0.6;
  }
  .sw-text {
    display: inline-block;
    max-width: 18rem;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    vertical-align: bottom;
  }
  .sw-title {
    display: flex;
    align-items: center;
    gap: 0.35rem;
    min-width: 0;
    font-weight: 600;
  }
  .sw-title-text {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .sw-pin {
    display: inline-grid;
    color: var(--color-tertiary, #c84b31);
  }
  .sw-pin :global(.sw-icon) {
    width: 13px;
    height: 13px;
  }
  .sw-preview {
    display: block;
    overflow: hidden;
    color: var(--color-secondary, #655d53);
    font-size: 0.8rem;
    font-weight: 400;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  /* ── Group headers ───────────────────────────────────────────────────────── */
  .sw-group-head {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    width: 100%;
    padding: 0.45rem 0.7rem;
    border: 0;
    background: transparent;
    color: var(--color-primary, #1c1917);
    font: inherit;
    font-size: 0.85rem;
    text-align: left;
    cursor: pointer;
  }
  .sw-group-caret {
    display: inline-grid;
    color: var(--color-secondary, #655d53);
    transition: transform var(--duration-ui, 180ms) var(--ease-out, ease-out);
  }
  .sw-group-caret[data-collapsed] {
    transform: rotate(-90deg);
  }
  .sw-group-name {
    font-weight: 650;
  }
  .sw-group-count {
    color: var(--color-secondary, #655d53);
    font-size: 0.78rem;
    font-variant-numeric: tabular-nums;
  }
  /* Kept beside the count rather than pushed to the far edge: a wide table scrolls
     sideways and a right-aligned subtotal would sit off screen. */
  .sw-group-sum {
    margin-left: 0.5rem;
    color: var(--color-secondary, #655d53);
    font-size: 0.78rem;
    font-variant-numeric: tabular-nums;
  }
  .sw-group-sum strong {
    color: var(--color-primary, #1c1917);
    font-weight: 650;
  }

  /* ── Table ───────────────────────────────────────────────────────────────── */
  .sw-table-wrap {
    max-height: min(74dvh, 60rem);
    overflow: auto;
    border: 1px solid var(--sw-line);
    border-radius: var(--sw-radius);
    background: var(--color-surface, #fff);
    overscroll-behavior-x: contain;
  }
  .sw-table {
    width: 100%;
    border-collapse: separate;
    border-spacing: 0;
    font-size: 0.88rem;
  }
  .sw-table th,
  .sw-table td {
    padding: var(--sw-row-y) 0.8rem;
    border-bottom: 1px solid var(--sw-line);
    background: var(--color-surface, #fff);
    text-align: left;
    white-space: nowrap;
    vertical-align: middle;
  }
  .sw-table thead th {
    position: sticky;
    top: 0;
    z-index: 3;
    padding-block: 0.45rem;
    background: var(--color-surface-subtle, #faf8f4);
  }
  .sw-table .sw-col-title {
    position: sticky;
    left: 0;
    z-index: 2;
    width: 34%;
    min-width: 13rem;
    max-width: 24rem;
    box-shadow: 1px 0 0 var(--sw-line);
  }
  .sw-table thead .sw-col-title,
  .sw-table tfoot .sw-col-title {
    z-index: 4;
  }
  .sw-table [data-type="currency"],
  .sw-table [data-type="number"] {
    text-align: right;
    font-variant-numeric: tabular-nums;
  }
  .sw-table [data-type="boolean"] {
    text-align: center;
  }
  .sw-table [data-type="currency"] :global(.sw-th),
  .sw-table [data-type="number"] :global(.sw-th) {
    flex-direction: row-reverse;
  }
  .sw :global(.sw-th) {
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
    padding: 0.1rem 0;
    border: 0;
    border-radius: 4px;
    background: transparent;
    color: var(--color-secondary, #655d53);
    font: inherit;
    font-size: 0.76rem;
    font-weight: 650;
    letter-spacing: 0.02em;
    cursor: pointer;
  }
  .sw-table th[aria-sort="ascending"] :global(.sw-th),
  .sw-table th[aria-sort="descending"] :global(.sw-th) {
    color: var(--color-primary, #1c1917);
  }
  .sw :global(.sw-th .sw-icon) {
    width: 13px;
    height: 13px;
  }
  .sw-table tbody .sw-row {
    cursor: pointer;
  }
  .sw-title-btn {
    display: block;
    width: 100%;
    min-width: 0;
    padding: 0;
    border: 0;
    border-radius: 4px;
    background: transparent;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
  }
  .sw-table tbody:last-of-type tr:last-child > * {
    border-bottom-color: var(--sw-line);
  }
  .sw-group-row th {
    padding: 0;
    background: var(--color-surface-subtle, #faf8f4);
    position: sticky;
    left: 0;
  }
  .sw-table tfoot td {
    position: sticky;
    bottom: 0;
    z-index: 3;
    padding-block: 0.3rem;
    border-top: 1px solid var(--sw-line);
    border-bottom: 0;
    background: var(--color-surface-subtle, #faf8f4);
  }
  .sw :global(.sw-calc) {
    display: inline-flex;
    align-items: baseline;
    gap: 0.4rem;
    padding: 0.2rem 0.35rem;
    margin-inline: -0.35rem;
    border: 0;
    border-radius: 4px;
    background: transparent;
    color: var(--color-primary, #1c1917);
    font: inherit;
    font-size: 0.8rem;
    cursor: pointer;
    transition: background-color var(--duration-ui, 180ms) ease;
  }
  .sw-calc-label {
    color: var(--color-secondary, #655d53);
    font-size: 0.7rem;
    font-weight: 650;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }
  .sw-calc-value {
    font-weight: 650;
    font-variant-numeric: tabular-nums;
  }
  .sw-calc-add {
    color: var(--color-secondary, #655d53);
    font-size: 0.76rem;
    opacity: 0;
    transition: opacity var(--duration-ui, 180ms) ease;
  }
  .sw :global(.sw-calc:focus-visible .sw-calc-add),
  .sw :global(.sw-calc[data-open] .sw-calc-add) {
    opacity: 1;
  }
  @media (hover: hover) and (pointer: fine) {
    .sw-table tbody .sw-row:hover > td {
      background: var(--sw-hover);
    }
    .sw-table tfoot tr:hover .sw-calc-add {
      opacity: 1;
    }
    .sw :global(.sw-calc:hover),
    .sw-pulse-chip:hover:not([data-tone="expired"]):not([data-tone="soon"]):not([data-tone="today"]) {
      background: var(--sw-hover);
    }
    .sw :global(.sw-th:hover) {
      color: var(--color-primary, #1c1917);
    }
    .sw-group-head:hover {
      background: var(--sw-hover);
    }
    .sw-list-row:hover {
      background: var(--sw-hover);
    }
    .sw-link:hover {
      color: var(--color-primary, #1c1917);
    }
  }
  @media (hover: none) {
    .sw-calc-add {
      opacity: 1;
    }
  }

  /* ── List ────────────────────────────────────────────────────────────────── */
  .sw-list {
    overflow: hidden;
    border: 1px solid var(--sw-line);
    border-radius: var(--sw-radius);
    background: var(--color-surface, #fff);
  }
  .sw-list > .sw-group-head {
    border-bottom: 1px solid var(--sw-line);
    background: var(--color-surface-subtle, #faf8f4);
  }
  .sw-list-rows {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .sw-list-row {
    display: flex;
    align-items: center;
    gap: 1rem;
    padding: var(--sw-row-y) 0.8rem;
    border-bottom: 1px solid var(--sw-line);
    background: var(--color-surface, #fff);
    transition: background-color var(--duration-ui, 180ms) ease;
  }
  .sw-list > :last-child > .sw-list-row:last-child,
  .sw-list > .sw-group-head:last-child {
    border-bottom: 0;
  }
  .sw-list-main {
    display: flex;
    flex: 1 1 14rem;
    align-items: baseline;
    justify-content: flex-start;
    gap: 0.55rem;
    min-width: 0;
    padding: 0;
    border: 0;
    border-radius: 4px;
    background: transparent;
    color: inherit;
    font: inherit;
    font-size: 0.9rem;
    text-align: left;
    cursor: pointer;
  }
  .sw-list-meta {
    display: flex;
    flex: 0 1 auto;
    flex-wrap: wrap;
    align-items: center;
    justify-content: flex-end;
    gap: 0.3rem 0.9rem;
    min-width: 0;
    font-size: 0.82rem;
  }
  .sw-meta {
    display: inline-flex;
    align-items: baseline;
    gap: 0.35rem;
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }
  .sw-list-main .sw-title {
    flex: 0 1 auto;
  }
  .sw-list-main .sw-preview {
    flex: 1 1 0;
    min-width: 0;
  }
  .sw-meta-key {
    color: var(--color-secondary, #655d53);
    font-size: 0.74rem;
  }
  .sw-meta-flag {
    display: inline-flex;
    align-items: center;
    gap: 0.2rem;
    color: var(--color-secondary, #655d53);
    font-size: 0.78rem;
  }
  .sw-meta-flag :global(.sw-icon) {
    width: 12px;
    height: 12px;
    color: var(--color-accent-emerald);
  }

  /* ── Empty state ─────────────────────────────────────────────────────────── */
  .sw-empty {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.35rem;
    padding: 2.75rem 1rem;
    border: 1px dashed var(--color-border-strong, #d6cfc3);
    border-radius: var(--sw-radius);
    text-align: center;
  }
  .sw-empty-art {
    display: grid;
    place-items: center;
    width: 2.5rem;
    height: 2.5rem;
    margin-bottom: 0.35rem;
    border-radius: 50%;
    background: var(--color-surface-active, #e7e0d3);
    color: var(--color-secondary, #655d53);
  }
  .sw-empty-title {
    margin: 0;
    font-weight: 650;
  }
  .sw-empty-copy {
    margin: 0 0 0.6rem;
    max-width: 26rem;
    color: var(--color-secondary, #655d53);
    font-size: 0.88rem;
  }

  /* ── Menus and popovers (rendered outside the section) ───────────────────── */
  :global(.sw-menu),
  :global(.sw-pop) {
    z-index: 60;
    min-width: 11rem;
    max-height: min(var(--available-height, 26rem), 26rem);
    overflow-y: auto;
    padding: 0.3rem;
    border: 1px solid var(--color-border-strong, #d6cfc3);
    border-radius: var(--radius-lg, 10px);
    background: var(--color-surface, #fff);
    color: var(--color-primary, #1c1917);
    box-shadow: var(--shadow-card-hover, 0 4px 16px rgb(0 0 0 / 0.1));
    font-size: 0.86rem;
    transform-origin: var(--transform-origin);
    transition:
      opacity var(--duration-popover, 160ms) var(--ease-out, ease-out),
      transform var(--duration-popover, 160ms) var(--ease-out, ease-out);
  }
  :global(.sw-menu[data-starting-style]),
  :global(.sw-pop[data-starting-style]) {
    opacity: 0;
    transform: scale(0.97);
  }
  :global(.sw-menu[data-ending-style]),
  :global(.sw-pop[data-ending-style]) {
    opacity: 0;
    transform: scale(0.98);
    transition-duration: 110ms;
  }
  :global(.sw-menu-item) {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.38rem 0.6rem 0.38rem 0.45rem;
    border-radius: var(--radius-md, 6px);
    cursor: default;
    outline: 0;
    user-select: none;
    white-space: nowrap;
  }
  :global(.sw-menu-item[data-highlighted]) {
    background: var(--color-surface-hover, #f0ebe1);
  }
  :global(.sw-menu-item[data-checked]) {
    font-weight: 600;
  }
  /* The app's global menu styles pin indicators absolutely; here they sit in the
     flex row so checked and unchecked labels share one left edge. */
  :global(.sw-menu .sw-menu-mark) {
    position: static;
    display: inline-grid;
    flex: none;
    width: 1rem;
    color: var(--color-tertiary, #c84b31);
  }
  :global(.sw-menu .sw-menu-mark[data-unchecked]) {
    visibility: hidden;
  }
  :global(.sw-menu-action) {
    padding-left: 1.95rem;
    color: var(--color-secondary, #655d53);
  }
  :global(.sw-menu-label) {
    padding: 0.4rem 0.6rem 0.2rem;
    color: var(--color-secondary, #655d53);
    font-size: 0.7rem;
    font-weight: 650;
    letter-spacing: 0.05em;
    text-transform: uppercase;
  }
  :global(.sw-menu-sep) {
    height: 1px;
    margin: 0.3rem 0;
    background: var(--color-border, #e6ddd2);
  }
  :global(.sw-pop) {
    width: min(19rem, calc(100vw - 2rem));
    padding: 0.85rem;
  }
  :global(.sw-pop-title) {
    margin: 0 0 0.15rem;
    font-size: 0.92rem;
    font-weight: 650;
  }
  :global(.sw-pop-copy) {
    margin: 0 0 0.6rem;
    color: var(--color-secondary, #655d53);
    font-size: 0.8rem;
    line-height: 1.45;
  }
  :global(.sw-pop-form) {
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
    margin-top: 0.5rem;
  }
  :global(.sw-pop .sw-field) {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    margin: 0;
    color: var(--color-secondary, #655d53);
    font-size: 0.76rem;
    font-weight: 600;
    letter-spacing: 0;
    text-transform: none;
  }
  :global(.sw-pop .sw-field input),
  :global(.sw-pop .sw-field select) {
    width: 100%;
    min-height: 2.1rem;
    padding: 0.3rem 0.55rem;
    border: 1px solid var(--color-border-strong, #d6cfc3);
    border-radius: var(--radius-md, 6px);
    background: var(--color-surface, #fff);
    color: var(--color-primary, #1c1917);
    font: inherit;
    /* 16px keeps iOS from zooming the page on focus. */
    font-size: max(16px, 0.9rem);
    font-weight: 400;
  }
  :global(.sw-pop-wide) {
    width: min(23rem, calc(100vw - 2rem));
  }
  :global(.sw-pop .sw-field textarea) {
    width: 100%;
    min-height: 4.5rem;
    padding: 0.45rem 0.55rem;
    border: 1px solid var(--color-border-strong, #d6cfc3);
    border-radius: var(--radius-md, 6px);
    background: var(--color-surface, #fff);
    color: var(--color-primary, #1c1917);
    font: inherit;
    font-size: max(16px, 0.9rem);
    font-weight: 400;
    line-height: 1.45;
    resize: vertical;
  }
  :global(.sw-pop-note) {
    margin: 0;
    color: var(--color-secondary, #655d53);
    font-size: 0.74rem;
    line-height: 1.45;
  }
  :global(.sw-pop .sw-spinner) {
    width: 0.85rem;
    height: 0.85rem;
    border: 2px solid color-mix(in srgb, currentColor 30%, transparent);
    border-top-color: currentColor;
    border-radius: 50%;
    animation: sw-spin 600ms linear infinite;
  }
  @keyframes sw-spin {
    to {
      transform: rotate(360deg);
    }
  }
  :global(.sw-pop-danger) {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    margin-top: 0.75rem;
    padding-top: 0.65rem;
    border-top: 1px solid var(--color-border, #e6ddd2);
    color: var(--color-secondary, #655d53);
    font-size: 0.8rem;
  }
  :global(.sw-pop-row) {
    display: flex;
    justify-content: flex-end;
    gap: 0.4rem;
  }

  /* ── Motion ──────────────────────────────────────────────────────────────── */
  @keyframes sw-rise {
    from {
      opacity: 0;
      transform: translateY(6px);
    }
  }
  @keyframes sw-fade {
    from {
      opacity: 0;
    }
  }
  /* Pointer-initiated view switches only: the panel fades and the first rows cascade. */
  .sw-panel.sw-entering {
    animation: sw-fade 200ms var(--ease-out, ease-out) both;
  }
  .sw-panel.sw-entering .sw-row {
    animation: sw-rise 260ms var(--ease-out, ease-out) both;
    animation-delay: calc(var(--i, 0) * 16ms);
  }
  @media (prefers-reduced-motion: reduce) {
    .sw :global(.sw-switcher-pill),
    .sw-group-caret {
      transition: none;
    }
    .sw :global(.sw-btn:active),
    .sw-pulse-chip:active {
      transform: none;
    }
    .sw-panel.sw-entering .sw-row {
      animation: none;
    }
    :global(.sw-menu[data-starting-style]),
    :global(.sw-pop[data-starting-style]),
    :global(.sw-menu[data-ending-style]),
    :global(.sw-pop[data-ending-style]) {
      transform: none;
    }
  }

  /* ── Small screens ───────────────────────────────────────────────────────── */
  @media (max-width: 640px) {
    .sw-pulse {
      flex-direction: column;
      gap: 0.35rem;
    }
    .sw-pulse-label {
      padding-top: 0;
    }
    .sw-search {
      flex: 1 1 100%;
    }
    .sw-tool-row {
      display: flex;
      gap: 0.4rem;
      width: 100%;
      overflow-x: auto;
      scrollbar-width: none;
      /* Room for focus rings, which overflow would otherwise clip. */
      padding: 3px;
      margin: -3px;
    }
    .sw-tool-row::-webkit-scrollbar {
      display: none;
    }
    .sw-search input {
      font-size: 16px;
    }
    .sw :global(.sw-new-view > span) {
      display: none;
    }
    .sw-table .sw-col-title {
      width: auto;
      min-width: 9.5rem;
      max-width: 46vw;
    }
    .sw-list-row {
      flex-direction: column;
      align-items: stretch;
      gap: 0.35rem;
    }
    .sw-list-main {
      flex-basis: auto;
    }
    .sw-list-meta {
      justify-content: flex-start;
    }
    .sw-dirty {
      width: 100%;
      margin-left: 0;
    }
    .sw :global(.sw-btn),
    .sw :global(.sw-icon-btn) {
      min-height: 2.5rem;
    }
    .sw :global(.sw-icon-btn) {
      width: 2.5rem;
    }
  }
</style>
