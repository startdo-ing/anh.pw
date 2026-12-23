<script lang="ts">
  import { Tabs, TabsList, TabsPanel, TabsTab } from "@ui-sdk/svelte/tabs"
  import type { MemoItem } from "../lib/models/memos"
  import { collectPulseItems, todayKeyInNotesZone, type PulseItem } from "../lib/notes/pulse"
  import {
    applySpaceView,
    BUILTIN_SPACE_VIEW_LIST,
    BUILTIN_SPACE_VIEW_TABLE,
    collectSpacePropertyKeys,
    collectSpaceTotalKeys,
    type NoteSpaceView,
    type SpaceViewFilterOp,
    sumSpaceViewTotals,
  } from "../lib/notes/spaceViews"
  import { toast } from "../lib/toast"

  interface Props {
    space: string
    memos: MemoItem[]
    views: NoteSpaceView[]
    activeViewId: string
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

  const propertyKeys = $derived(collectSpacePropertyKeys(memos))
  const totalKeys = $derived(collectSpaceTotalKeys(memos))
  const savedView = $derived(views.find((view) => view.id === activeViewId) ?? null)
  const layout = $derived(
    savedView?.layout ?? (activeViewId === BUILTIN_SPACE_VIEW_TABLE ? "table" : "list"),
  )
  const activeView = $derived.by(() => {
    if (savedView) return savedView
    return {
      id: activeViewId,
      space,
      name: activeViewId === BUILTIN_SPACE_VIEW_TABLE ? "Table" : "Notes",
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
      totals: totalKeys,
      sortOrder: 0,
    } satisfies NoteSpaceView
  })
  const visibleMemos = $derived(applySpaceView(memos, activeView, todayKey))
  const emptyViewMessage = $derived(
    spaceIsEmpty
      ? "This Space is empty. Create a note to add the first one."
      : "No notes match this view.",
  )
  const totals = $derived(sumSpaceViewTotals(visibleMemos, activeView.totals))
  const pulseItems = $derived(collectPulseItems(memos, todayKey))
  const columns = $derived(
    activeView.columns.length > 0 ? activeView.columns : propertyKeys,
  )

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

  async function saveCurrentView() {
    const name = viewName.trim() || (layout === "table" ? "Table" : "Filtered")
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
        totals: activeView.totals,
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
      if (typeof value === "string") onSelectView(value)
    }}
  >
    <TabsList class="space-view-tabs" aria-label="Space views">
      <TabsTab value={BUILTIN_SPACE_VIEW_LIST}>Notes</TabsTab>
      <TabsTab value={BUILTIN_SPACE_VIEW_TABLE}>Table</TabsTab>
      {#each views as view (view.id)}
        <TabsTab value={view.id}>{view.name}</TabsTab>
      {/each}
    </TabsList>
    <TabsPanel value={activeViewId}>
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
    <input bind:value={viewName} placeholder="Save view as..." aria-label="View name" />
    <button type="button" class="space-view-save" onclick={() => void saveCurrentView()}>
      Save view
    </button>
  </div>

  {#if Object.keys(totals).length > 0}
    <div class="space-totals">
      {#each Object.entries(totals) as [key, total] (key)}
        <span>{key}: {total}</span>
      {/each}
      <span>{visibleMemos.length} notes</span>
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
                    (memo.metadata as { custom?: Record<string, unknown> } | null)?.custom?.[column],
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
            <th>Note</th>
            {#each columns as column (column)}
              <th>{column}</th>
            {/each}
          </tr>
        </thead>
        <tbody>
          {#each visibleMemos as memo (memo.id)}
            <tr>
              <td>
                <button type="button" class="space-note-link" onclick={() => onOpenNote(memo)}>
                  {memo.content.split("\n")[0] || "Untitled"}
                </button>
              </td>
              {#each columns as column (column)}
                <td>{formatValue((memo.metadata as { custom?: Record<string, unknown> } | null)?.custom?.[column])}</td>
              {/each}
            </tr>
          {:else}
            <tr>
              <td colspan={columns.length + 1}>
                <div class="space-empty">
                  <p>{emptyViewMessage}</p>
                  {#if spaceIsEmpty}
                    <button type="button" class="space-empty-create" onclick={onCreateNote}>New note</button>
                  {/if}
                </div>
              </td>
            </tr>
          {/each}
        </tbody>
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
  .pulse-strip,
  .space-view-controls,
  .space-totals,
  .pulse-group {
    display: flex;
    flex-wrap: wrap;
    gap: 0.45rem;
    align-items: center;
  }
  .pulse-chip,
  .space-view-save,
  .space-note-link,
  .space-view-controls select,
  .space-view-controls input {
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
  .space-view-controls input {
    color: var(--color-primary, #1c1917);
    background: var(--color-surface, #fff);
    border: 1px solid var(--color-border, #e6ddd2);
    border-radius: 8px;
    padding: 0.25rem 0.45rem;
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
  .space-totals {
    color: var(--color-secondary, #655d53);
    font-variant-numeric: tabular-nums;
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
