<script lang="ts">
  import { untrack } from "svelte"
  import { Tabs, TabsList, TabsPanel, TabsTab } from "@ui-sdk/svelte/tabs"
  import type { MemoItem } from "../lib/models/memos"
  import { collectPulseItems, todayKeyInNotesZone, type PulseItem } from "../lib/notes/pulse"
  import {
    applySpaceView,
    BUILTIN_SPACE_VIEW_GRID,
    BUILTIN_SPACE_VIEW_LIST,
    BUILTIN_SPACE_VIEW_NEW,
    BUILTIN_SPACE_VIEW_TABLE,
    calculateSpaceViewColumn,
    collectSpacePropertyKeys,
    defaultSpaceViewCalc,
    isNumericSpaceColumn,
    type NoteSpaceView,
    resolveSpaceViewLayout,
    type SpaceViewCalc,
    type SpaceViewFilterOp,
    type SpaceViewLayout,
  } from "../lib/notes/spaceViews"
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
    onNewViewLayoutChange,
    onSelectView,
    onOpenNote,
    onCreateNote,
    spaceIsEmpty,
    onViewsChanged,
  }: Props = $props()

  const todayKey = todayKeyInNotesZone()
  let filterKey = $state("")
  let filterOp = $state<SpaceViewFilterOp | "">("")
  let filterValue = $state("")
  let sortKey = $state("createdAt")
  let sortDir = $state<"asc" | "desc">("desc")
  let viewName = $state("")
  const initialSavedView = untrack(() => views.find((view) => view.id === activeViewId) ?? null)
  let tableSearch = $state(initialSavedView?.filter.search ?? "")
  let tableSortKey = $state(initialSavedView?.sort.key ?? "createdAt")
  let tableSortDir = $state<"asc" | "desc">(initialSavedView?.sort.dir ?? "desc")
  let tableFilters = $state<Record<string, string>>(
    Object.fromEntries(
      (initialSavedView?.filter.conditions ?? [])
        .filter((condition) => condition.op === "contains" && condition.value != null)
        .map((condition) => [condition.key, String(condition.value)]),
    ),
  )
  let tableCalcs = $state<Record<string, SpaceViewCalc>>({ ...(initialSavedView?.totals ?? {}) })

  const propertyKeys = $derived(collectSpacePropertyKeys(memos))
  const savedView = $derived(views.find((view) => view.id === activeViewId) ?? null)
  const isNewView = $derived(activeViewId === BUILTIN_SPACE_VIEW_NEW)
  const layout = $derived(resolveSpaceViewLayout(activeViewId, savedView, newViewLayout))
  const columns = $derived(
    savedView && savedView.columns.length > 0 ? savedView.columns : propertyKeys,
  )
  const tableColumns = $derived(["content", ...columns])
  const activeView = $derived.by(() => {
    if (layout === "table") {
      return {
        id: activeViewId,
        space,
        name: savedView?.name ?? "Table",
        layout,
        filter: {
          search: tableSearch,
          conditions: Object.entries(tableFilters)
            .filter(([, value]) => value.trim())
            .map(([key, value]) => ({ key, op: "contains" as const, value: value.trim() })),
        },
        sort: { key: tableSortKey, dir: tableSortDir },
        columns,
        totals: tableCalcs,
        sortOrder: 0,
      } satisfies NoteSpaceView
    }
    if (savedView) return savedView
    return {
      id: activeViewId,
      space,
      name: layout === "grid" ? "Grid" : "List",
      layout,
      filter: {
        conditions:
          filterKey && filterOp
            ? [
                {
                  key: filterKey,
                  op: filterOp,
                  value: filterOp === "eq" ? filterValue : undefined,
                },
              ]
            : [],
      },
      sort: { key: sortKey, dir: sortDir },
      columns: propertyKeys,
      totals: {},
      sortOrder: 0,
    } satisfies NoteSpaceView
  })
  const visibleMemos = $derived(applySpaceView(memos, activeView, todayKey))
  const emptyViewMessage = $derived(
    spaceIsEmpty
      ? "This Space is empty. Create a note to add the first one."
      : "No notes match this view.",
  )
  const pulseItems = $derived(collectPulseItems(memos, todayKey))

  const pulseGroups = $derived.by(() => {
    const groups: Record<string, PulseItem[]> = {
      expired: [],
      this_week: [],
      next_week: [],
      this_month: [],
    }
    for (const item of pulseItems) groups[item.bucket].push(item)
    return groups
  })
  const pulseLabels: Record<string, string> = {
    expired: "Expired",
    this_week: "This week",
    next_week: "Next week",
    this_month: "This month",
  }

  const numberCalcs: SpaceViewCalc[] = ["none", "sum", "avg", "min", "max", "count", "unique"]
  const textCalcs: SpaceViewCalc[] = ["none", "count", "unique"]
  const calcLabels: Record<SpaceViewCalc, string> = {
    none: "None",
    sum: "Sum",
    avg: "Average",
    min: "Min",
    max: "Max",
    count: "Count",
    unique: "Unique",
  }

  function calcFor(key: string): SpaceViewCalc {
    return tableCalcs[key] ?? defaultSpaceViewCalc(memos, key)
  }

  function defaultViewName(nextLayout: SpaceViewLayout): string {
    if (nextLayout === "table") return "Table"
    if (nextLayout === "list") return "List"
    return "Grid"
  }

  function setNewViewLayout(nextLayout: SpaceViewLayout) {
    onNewViewLayoutChange?.(nextLayout)
  }

  function selectView(viewId: string) {
    const next = views.find((view) => view.id === viewId)
    const nextLayout = resolveSpaceViewLayout(viewId, next, newViewLayout)
    if (nextLayout === "table") {
      tableSearch = next?.filter.search ?? ""
      tableSortKey = next?.sort.key ?? "createdAt"
      tableSortDir = next?.sort.dir ?? "desc"
      tableFilters = Object.fromEntries(
        (next?.filter.conditions ?? [])
          .filter((condition) => condition.op === "contains" && condition.value != null)
          .map((condition) => [condition.key, String(condition.value)]),
      )
      tableCalcs = { ...(next?.totals ?? {}) }
    }
    onSelectView(viewId)
  }

  function toggleTableSort(key: string) {
    if (tableSortKey === key) {
      tableSortDir = tableSortDir === "asc" ? "desc" : "asc"
      return
    }
    tableSortKey = key
    tableSortDir = key === "createdAt" ? "desc" : "asc"
  }

  function sortMarker(key: string): string {
    if (tableSortKey !== key) return ""
    return tableSortDir === "asc" ? " ↑" : " ↓"
  }

  async function saveCurrentView() {
    const name = viewName.trim() || defaultViewName(layout)
    const res = await fetch("/api/notes/views", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        space,
        name,
        layout,
        filter: activeView.filter,
        sort: activeView.sort,
        columns,
        totals:
          layout === "table"
            ? Object.fromEntries(tableColumns.map((key) => [key, calcFor(key)]))
            : activeView.totals,
      }),
    })
    const data = await res.json()
    if (!res.ok) {
      toast.error(data.error || "Failed to save view")
      return
    }
    onViewsChanged([...views, data.view])
    onSelectView(data.view.id)
    viewName = ""
    toast.success("View saved")
  }

  function formatValue(value: unknown): string {
    if (value === null || value === undefined || value === "") return "—"
    if (typeof value === "boolean") return value ? "Yes" : "No"
    return String(value)
  }

  function columnLabel(key: string): string {
    if (key === "content") return "Note"
    if (key === "createdAt") return "Created"
    return key
  }
</script>

<section class="space-workspace" aria-label="{space} workspace">
  {#if pulseItems.length > 0}
    <div class="pulse-strip" role="region" aria-label="Lifecycle reminders">
      {#each ["expired", "this_week", "next_week", "this_month"] as bucket (bucket)}
        {#if pulseGroups[bucket].length > 0}
          <div class="pulse-group">
            <strong>{pulseLabels[bucket]}</strong>
            {#each pulseGroups[bucket].slice(0, 4) as item (`${item.memoId}-${item.propertyKey}`)}
              <button
                type="button"
                class="pulse-chip"
                onclick={() => {
                  const memo = memos.find((entry) => entry.id === item.memoId)
                  if (memo) onOpenNote(memo)
                }}
              >
                {item.title} · {item.dateKey}
              </button>
            {/each}
          </div>
        {/if}
      {/each}
    </div>
  {/if}

  <Tabs
    value={activeViewId}
    onValueChange={(value) => {
      if (typeof value === "string") selectView(value)
    }}
  >
    <TabsList class="space-view-tabs" aria-label="Space views">
      <TabsTab value={BUILTIN_SPACE_VIEW_GRID}>Grid</TabsTab>
      <TabsTab value={BUILTIN_SPACE_VIEW_TABLE}>Table</TabsTab>
      <TabsTab value={BUILTIN_SPACE_VIEW_LIST}>List</TabsTab>
      {#each views as view (view.id)}
        <TabsTab value={view.id}>{view.name}</TabsTab>
      {/each}
      <TabsTab value={BUILTIN_SPACE_VIEW_NEW}>New View</TabsTab>
    </TabsList>
    <TabsPanel value={activeViewId}>
      {#if isNewView}
        <div class="space-view-controls">
          <label>
            Layout
            <select
              value={newViewLayout}
              aria-label="New view layout"
              onchange={(event: Event) => {
                const next = (event.currentTarget as HTMLSelectElement).value
                if (next === "grid" || next === "list" || next === "table") setNewViewLayout(next)
              }}
            >
              <option value="grid">Grid</option>
              <option value="table">Table</option>
              <option value="list">List</option>
            </select>
          </label>
          <input bind:value={viewName} placeholder="Save view as..." aria-label="View name" />
          <button type="button" class="space-view-save" onclick={() => void saveCurrentView()}>
            Save view
          </button>
        </div>
      {/if}

      {#if layout === "list"}
        <div class="space-view-controls">
          <label>
            Property
            <select bind:value={filterKey} disabled={Boolean(savedView)}>
              <option value="">Any</option>
              {#each propertyKeys as key (key)}
                <option value={key}>{key}</option>
              {/each}
            </select>
          </label>
          <label>
            Filter
            <select bind:value={filterOp} disabled={Boolean(savedView)}>
              <option value="">Any</option>
              <option value="this_month">This month</option>
              <option value="this_week">This week</option>
              <option value="next_week">Next week</option>
              <option value="expired">Expired</option>
              <option value="eq">Equals</option>
              <option value="not_empty">Has value</option>
            </select>
          </label>
          {#if filterOp === "eq" && !savedView}
            <label>
              Value
              <input bind:value={filterValue} aria-label="Filter value" />
            </label>
          {/if}
          <label>
            Sort
            <select bind:value={sortKey} disabled={Boolean(savedView)}>
              <option value="createdAt">Created</option>
              {#each propertyKeys as key (key)}
                <option value={key}>{key}</option>
              {/each}
            </select>
          </label>
          <label>
            Direction
            <select bind:value={sortDir} disabled={Boolean(savedView)}>
              <option value="desc">Desc</option>
              <option value="asc">Asc</option>
            </select>
          </label>
        </div>
      {:else if layout === "table"}
        <div class="space-view-controls">
          <input
            class="space-table-search"
            type="search"
            bind:value={tableSearch}
            placeholder="Search this table"
            aria-label="Search this table"
          />
        </div>
      {/if}

      {#if layout === "list"}
        <ul class="space-list">
          {#each visibleMemos as memo (memo.id)}
            <li>
              <button type="button" class="space-note-link" onclick={() => onOpenNote(memo)}>
                <strong>{memo.content.split("\n")[0] || "Untitled"}</strong>
                <span>
                  {columns
                    .slice(0, 4)
                    .map((column) =>
                      formatValue(
                        (memo.metadata as { custom?: Record<string, unknown> } | null)?.custom?.[
                          column
                        ],
                      ),
                    )
                    .join(" · ")}
                </span>
              </button>
            </li>
          {:else}
            <li class="space-empty">
              <p>{emptyViewMessage}</p>
              {#if spaceIsEmpty}
                <button type="button" class="space-empty-create" onclick={onCreateNote}>New note</button>
              {/if}
            </li>
          {/each}
        </ul>
      {:else if layout === "table"}
        <div class="space-table-wrap">
          <table class="space-table">
            <thead>
              <tr>
                {#each tableColumns as column (column)}
                  <th>
                    <button
                      type="button"
                      class="space-table-sort"
                      aria-label="Sort by {columnLabel(column)}"
                      onclick={() => toggleTableSort(column)}
                    >
                      {columnLabel(column)}{sortMarker(column)}
                    </button>
                  </th>
                {/each}
              </tr>
              <tr class="space-table-filters">
                {#each tableColumns as column (column)}
                  <th>
                    <input
                      value={tableFilters[column] ?? ""}
                      aria-label="Filter {columnLabel(column)}"
                      placeholder="Filter"
                      oninput={(event: Event) => {
                        tableFilters = {
                          ...tableFilters,
                          [column]: (event.currentTarget as HTMLInputElement).value,
                        }
                      }}
                    />
                  </th>
                {/each}
              </tr>
            </thead>
            <tbody>
              {#each visibleMemos as memo (memo.id)}
                <tr>
                  {#each tableColumns as column (column)}
                    <td>
                      {#if column === "content"}
                        <button type="button" class="space-note-link" onclick={() => onOpenNote(memo)}>
                          {memo.content.split("\n")[0] || "Untitled"}
                        </button>
                      {:else}
                        {formatValue(
                          (memo.metadata as { custom?: Record<string, unknown> } | null)?.custom?.[
                            column
                          ],
                        )}
                      {/if}
                    </td>
                  {/each}
                </tr>
              {:else}
                <tr>
                  <td colspan={tableColumns.length}>
                    <div class="space-empty">
                      <p>{emptyViewMessage}</p>
                      {#if spaceIsEmpty}
                        <button type="button" class="space-empty-create" onclick={onCreateNote}>
                          New note
                        </button>
                      {/if}
                    </div>
                  </td>
                </tr>
              {/each}
            </tbody>
            <tfoot>
              <tr>
                {#each tableColumns as column (column)}
                  <td>
                    <label class="space-table-calc">
                      <select
                        aria-label="Calculation for {columnLabel(column)}"
                        value={calcFor(column)}
                        onchange={(event: Event) => {
                          tableCalcs = {
                            ...tableCalcs,
                            [column]: (event.currentTarget as HTMLSelectElement)
                              .value as SpaceViewCalc,
                          }
                        }}
                      >
                        {#each isNumericSpaceColumn(memos, column) ? numberCalcs : textCalcs as calc (calc)}
                          <option value={calc}>{calcLabels[calc]}</option>
                        {/each}
                      </select>
                      <strong>{calculateSpaceViewColumn(visibleMemos, column, calcFor(column))}</strong>
                    </label>
                  </td>
                {/each}
              </tr>
            </tfoot>
          </table>
        </div>
      {/if}
    </TabsPanel>
  </Tabs>
</section>

<style>
  .space-workspace {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    margin-bottom: 1rem;
    color: var(--color-primary, #1c1917);
  }
  .space-workspace :global([data-slot="tabs-list"]) {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: 0.35rem;
    border-bottom: 1px solid var(--color-border, #e6ddd2);
  }
  .space-workspace :global([data-slot="tabs-tab"]) {
    background: transparent;
    color: var(--color-secondary, #655d53);
    border: 0;
    border-bottom: 2px solid transparent;
    border-radius: 0;
    padding: 0.4rem 0.7rem;
    margin-bottom: -1px;
    font: inherit;
    font-weight: 600;
  }
  .space-workspace :global([data-slot="tabs-tab"][data-selected]) {
    color: var(--color-primary, #1c1917);
    border-bottom-color: var(--color-tertiary, #c2410c);
  }
  .space-workspace :global([data-slot="tabs-tab"]:hover) {
    opacity: 1;
    color: var(--color-primary, #1c1917);
  }
  .pulse-strip,
  .space-view-controls,
  .pulse-group {
    display: flex;
    flex-wrap: wrap;
    gap: 0.45rem;
    align-items: center;
  }
  .pulse-chip,
  .space-view-save,
  .space-note-link,
  .space-table-sort,
  .space-view-controls select,
  .space-view-controls input,
  .space-table input,
  .space-table select {
    font: inherit;
  }
  .pulse-chip,
  .space-view-save {
    border: 1px solid var(--color-border-strong, #d6cfc3);
    background: var(--color-surface, #fff);
    color: var(--color-primary, #1c1917);
    border-radius: 999px;
    padding: 0.25rem 0.65rem;
  }
  .space-view-controls label {
    display: flex;
    gap: 0.3rem;
    align-items: center;
    font-size: 0.85rem;
    color: var(--color-secondary, #655d53);
  }
  .space-view-controls select,
  .space-view-controls input,
  .space-table input,
  .space-table select {
    width: auto;
    color: var(--color-primary, #1c1917);
    background: var(--color-surface, #fff);
    border: 1px solid var(--color-border, #e6ddd2);
    border-radius: 8px;
    padding: 0.25rem 0.45rem;
  }
  .space-table-search {
    min-width: 12rem;
  }
  .space-table-wrap {
    overflow: auto;
    border: 1px solid var(--color-border, #e6ddd2);
    border-radius: 12px;
    background: var(--color-surface, #fff);
  }
  .space-table {
    width: 100%;
    border-collapse: collapse;
    font-size: 0.9rem;
  }
  .space-table th,
  .space-table td {
    text-align: left;
    padding: 0.55rem 0.7rem;
    border-bottom: 1px solid var(--color-border, #e6ddd2);
    white-space: nowrap;
    vertical-align: top;
  }
  .space-table-sort {
    background: transparent;
    color: var(--color-primary, #1c1917);
    border: 0;
    border-radius: 0;
    padding: 0;
    font-weight: 650;
  }
  .space-table-filters th {
    padding-top: 0.2rem;
    font-weight: 400;
  }
  .space-table-filters input {
    width: 100%;
    min-width: 5.5rem;
  }
  .space-table tfoot td {
    background: color-mix(in srgb, var(--color-surface, #fff) 82%, var(--color-border, #e6ddd2));
    border-bottom: 0;
  }
  .space-table-calc {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 0.25rem;
    margin: 0;
    text-transform: none;
    letter-spacing: 0;
    font-weight: 500;
    color: var(--color-secondary, #655d53);
  }
  .space-table-calc strong {
    color: var(--color-primary, #1c1917);
    font-variant-numeric: tabular-nums;
  }
  .space-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
  }
  .space-list li {
    border: 1px solid var(--color-border, #e6ddd2);
    background: var(--color-surface, #fff);
    border-radius: 12px;
    padding: 0.65rem 0.8rem;
  }
  .space-list .space-note-link {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 0.2rem;
    width: 100%;
    text-align: left;
  }
  .space-note-link {
    border: 0;
    background: transparent;
    color: var(--color-primary, #1c1917);
    cursor: pointer;
    padding: 0;
  }
  .space-empty {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 0.55rem;
    color: var(--color-secondary, #655d53);
  }
  .space-empty p {
    margin: 0;
  }
  .space-empty-create {
    border: 1px solid var(--color-border-strong, #d6cfc3);
    background: var(--color-tertiary, #1c1917);
    color: var(--color-on-primary, #fff);
    border-radius: 999px;
    padding: 0.3rem 0.75rem;
    cursor: pointer;
  }
</style>
