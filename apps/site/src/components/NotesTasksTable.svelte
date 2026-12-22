<script lang="ts">
  import { Menu, MenuContent, MenuItem, MenuTrigger } from "@ui-sdk/svelte/menu"
  import {
    Popover,
    PopoverClose,
    PopoverContent,
    PopoverTitle,
    PopoverTrigger,
  } from "@ui-sdk/svelte/popover"
  import type { MemoItem } from "../lib/models/memos"
  import {
    formatDueBadgeLabel,
    type MemoTaskMeta,
    type MemoTaskSummary,
    TASK_PRIORITY_ICONS,
    TASK_PRIORITY_LABELS,
    TASK_STATUS_ICONS,
    TASK_STATUS_LABELS,
    type TaskPriority,
    type TaskScope,
    type TaskStatus,
  } from "../lib/notes/metadata"
  import type { PendingDoneState } from "../lib/notes/taskCompletion"
  import {
    DEFAULT_TASK_TABLE_COLUMNS,
    type EnrichedTask,
    extractMemoTags,
    extractTaskTitle,
    filterTaskTableItems,
    formatTableTimestamp,
    sortTaskTableItems,
    type TaskTableColumnKey,
    type TaskTableDueFilter,
    type TaskTableFilterState,
    type TaskTableSortDir,
    type TaskTableSortKey,
  } from "../lib/notes/taskTable"
  import VirtualWindow from "./VirtualWindow.svelte"

  interface Props {
    items: EnrichedTask[]
    scope: TaskScope
    priorityFilter: TaskPriority | null
    onlyWithGeo: boolean
    pendingDoneTasks: Map<string, PendingDoneState>
    copiedId: string | null
    onPriorityFilterChange: (priority: TaskPriority | null) => void
    onOnlyWithGeoChange: (next: boolean) => void
    onToggleComplete: (memo: MemoItem, summary: MemoTaskSummary) => void
    onCancelPendingDone: (memoId: string) => void
    onOpenReschedule: (e: MouseEvent, memo: MemoItem, summary: MemoTaskSummary) => void
    onUpdateTaskMeta: (memo: MemoItem, patch: Partial<MemoTaskMeta>) => Promise<void> | void
    onViewMemo: (memo: MemoItem) => void
    onEditMemo: (memo: MemoItem) => void
    onDeleteMemo?: (memo: MemoItem) => Promise<void> | void
    onCopyMemo: (memo: MemoItem) => Promise<void> | void
    onNewTask: () => void
  }

  const {
    items,
    scope,
    priorityFilter,
    onlyWithGeo,
    pendingDoneTasks,
    copiedId,
    onPriorityFilterChange,
    onOnlyWithGeoChange,
    onToggleComplete,
    onCancelPendingDone,
    onOpenReschedule,
    onUpdateTaskMeta,
    onViewMemo,
    onEditMemo,
    onDeleteMemo,
    onCopyMemo,
    onNewTask,
  }: Props = $props()

  let searchQuery = $state("")
  let statusFilter = $state<"all" | TaskStatus>("all")
  let priorityNoValue = $state(false)
  let dueFilter = $state<TaskTableDueFilter>("all")
  let spaceFilter = $state("all")
  let tagFilter = $state("all")
  let onlyPinned = $state(false)

  let sortKey = $state<TaskTableSortKey>("default")
  let sortDir = $state<TaskTableSortDir>("asc")

  let visibleColumns = $state<Record<TaskTableColumnKey, boolean>>({
    ...DEFAULT_TASK_TABLE_COLUMNS,
  })

  const COLUMN_OPTIONS: Array<{ key: TaskTableColumnKey; label: string }> = [
    { key: "status", label: "Status" },
    { key: "priority", label: "Priority" },
    { key: "due", label: "Due Date" },
    { key: "checklist", label: "Checklist" },
    { key: "space", label: "Space" },
    { key: "tags", label: "Tags" },
    { key: "location", label: "Location" },
    { key: "updated", label: "Updated" },
    { key: "created", label: "Created" },
  ]

  const availableSpaces = $derived.by(() => {
    const set = new Set<string>()
    let hasUnspaced = false
    for (const item of items) {
      if (item.memo.space) {
        set.add(item.memo.space)
      } else {
        hasUnspaced = true
      }
    }
    return {
      spaces: Array.from(set).sort((a, b) => a.localeCompare(b)),
      hasUnspaced,
    }
  })

  const availableTags = $derived.by(() => {
    const set = new Set<string>()
    for (const item of items) {
      for (const tag of extractMemoTags(item.memo.metadata)) {
        set.add(tag)
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b))
  })

  const effectivePriorityFilter = $derived<TaskTableFilterState["priority"]>(
    priorityNoValue ? "none" : (priorityFilter ?? "all"),
  )

  const filterState = $derived<TaskTableFilterState>({
    search: searchQuery,
    status: statusFilter,
    priority: effectivePriorityFilter,
    due: dueFilter,
    space: spaceFilter,
    tag: tagFilter,
    onlyPinned,
    onlyWithGeo,
  })

  const filteredRows = $derived(filterTaskTableItems(items, filterState))
  const sortedRows = $derived(sortTaskTableItems(filteredRows, sortKey, sortDir))

  const hasActiveTableFilters = $derived(
    searchQuery.trim().length > 0 ||
      statusFilter !== "all" ||
      priorityNoValue ||
      priorityFilter !== null ||
      dueFilter !== "all" ||
      spaceFilter !== "all" ||
      tagFilter !== "all" ||
      onlyPinned ||
      onlyWithGeo,
  )

  const visibleColumnCount = $derived(
    Object.values(visibleColumns).filter(Boolean).length + 3, // Done + Task + Actions
  )

  function toggleSort(key: Exclude<TaskTableSortKey, "default">) {
    if (sortKey !== key) {
      sortKey = key
      sortDir = key === "priority" || key === "updated" || key === "created" ? "desc" : "asc"
      return
    }
    if (
      (key === "priority" || key === "updated" || key === "created") &&
      sortDir === "desc"
    ) {
      sortDir = "asc"
      return
    }
    if (
      key !== "priority" &&
      key !== "updated" &&
      key !== "created" &&
      sortDir === "asc"
    ) {
      sortDir = "desc"
      return
    }
    sortKey = "default"
    sortDir = "asc"
  }

  function getAriaSort(key: Exclude<TaskTableSortKey, "default">): "ascending" | "descending" | "none" {
    if (sortKey !== key) return "none"
    return sortDir === "asc" ? "ascending" : "descending"
  }

  function clearAllTableFilters() {
    searchQuery = ""
    statusFilter = "all"
    priorityNoValue = false
    onPriorityFilterChange(null)
    dueFilter = "all"
    spaceFilter = "all"
    tagFilter = "all"
    onlyPinned = false
    onOnlyWithGeoChange(false)
  }

  function resetColumns() {
    visibleColumns = { ...DEFAULT_TASK_TABLE_COLUMNS }
  }
</script>

<div class="tasks-table-wrap">
  <div class="tasks-table-filterbar" role="region" aria-label="Table filters and columns">
    <div class="table-search-box">
      <svg
        class="table-search-icon"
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
        <circle cx="11" cy="11" r="8" />
        <path d="m21 21-4.3-4.3" />
      </svg>
      <input
        type="search"
        class="table-search-input"
        placeholder="Filter tasks, tags, space, notes..."
        aria-label="Filter tasks by text"
        bind:value={searchQuery}
      />
      {#if searchQuery}
        <button
          type="button"
          class="table-search-clear"
          aria-label="Clear search filter"
          onclick={() => (searchQuery = "")}
        >
          ×
        </button>
      {/if}
    </div>

    <div class="table-filter-controls">
      <select
        class="table-filter-select"
        aria-label="Filter by status"
        bind:value={statusFilter}
      >
        <option value="all">Status: All</option>
        <option value="todo">{TASK_STATUS_ICONS.todo} {TASK_STATUS_LABELS.todo}</option>
        <option value="in_progress">{TASK_STATUS_ICONS.in_progress} {TASK_STATUS_LABELS.in_progress}</option>
        <option value="done">{TASK_STATUS_ICONS.done} {TASK_STATUS_LABELS.done}</option>
        <option value="cancelled">{TASK_STATUS_ICONS.cancelled} {TASK_STATUS_LABELS.cancelled}</option>
      </select>

      <select
        class="table-filter-select"
        aria-label="Filter by priority"
        value={effectivePriorityFilter}
        onchange={(e) => {
          const val = (e.currentTarget as HTMLSelectElement).value
          if (val === "none") {
            priorityNoValue = true
            onPriorityFilterChange(null)
          } else if (val === "all") {
            priorityNoValue = false
            onPriorityFilterChange(null)
          } else {
            priorityNoValue = false
            onPriorityFilterChange(val as TaskPriority)
          }
        }}
      >
        <option value="all">Priority: All</option>
        {#each (["urgent", "high", "medium", "low"] as TaskPriority[]) as prio (prio)}
          <option value={prio}>{TASK_PRIORITY_ICONS[prio]} {TASK_PRIORITY_LABELS[prio]}</option>
        {/each}
        <option value="none">No Priority</option>
      </select>

      <select
        class="table-filter-select"
        aria-label="Filter by due date"
        bind:value={dueFilter}
      >
        <option value="all">Due: All</option>
        <option value="overdue">🔥 Overdue</option>
        <option value="today">☀️ Today</option>
        <option value="week">📆 Next 7 Days</option>
        <option value="has_due">📅 Has Due Date</option>
        <option value="no_due">📥 No Due Date</option>
      </select>

      {#if availableSpaces.spaces.length > 0 || availableSpaces.hasUnspaced}
        <select
          class="table-filter-select"
          aria-label="Filter by space"
          bind:value={spaceFilter}
        >
          <option value="all">Space: All</option>
          {#each availableSpaces.spaces as sp (sp)}
            <option value={sp}>📁 {sp}</option>
          {/each}
          {#if availableSpaces.hasUnspaced}
            <option value="__none__">No Space</option>
          {/if}
        </select>
      {/if}

      {#if availableTags.length > 0}
        <select
          class="table-filter-select"
          aria-label="Filter by tag"
          bind:value={tagFilter}
        >
          <option value="all">Tag: All</option>
          {#each availableTags as tag (tag)}
            <option value={tag}>#{tag}</option>
          {/each}
        </select>
      {/if}

      <button
        type="button"
        class={["table-chip-btn", { active: onlyPinned }]}
        aria-pressed={onlyPinned}
        onclick={() => (onlyPinned = !onlyPinned)}
      >
        📌 Pinned
      </button>

      <button
        type="button"
        class={["table-chip-btn", { active: onlyWithGeo }]}
        aria-pressed={onlyWithGeo}
        onclick={() => onOnlyWithGeoChange(!onlyWithGeo)}
      >
        📍 Geo
      </button>

      <Popover>
        <PopoverTrigger class="table-columns-btn" aria-label="Customize table columns">
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <rect width="18" height="18" x="3" y="3" rx="2" />
            <path d="M9 3v18" />
            <path d="M15 3v18" />
          </svg>
          <span>Columns</span>
        </PopoverTrigger>
        <PopoverContent
          class="table-columns-popover"
          side="bottom"
          align="end"
          sideOffset={6}
          collisionPadding={12}
        >
          <div class="table-columns-header">
            <PopoverTitle class="table-columns-title">Visible Columns</PopoverTitle>
            <div class="table-columns-header-actions">
              <button type="button" class="table-columns-reset" onclick={resetColumns}>
                Reset
              </button>
              <PopoverClose class="table-columns-close" aria-label="Close column settings">
                ×
              </PopoverClose>
            </div>
          </div>
          <div class="table-columns-list">
            {#each COLUMN_OPTIONS as col (col.key)}
              <label class="table-column-toggle">
                <input
                  type="checkbox"
                  checked={visibleColumns[col.key]}
                  onchange={(e) => {
                    visibleColumns[col.key] = (e.currentTarget as HTMLInputElement).checked
                  }}
                />
                <span>{col.label}</span>
              </label>
            {/each}
          </div>
        </PopoverContent>
      </Popover>
    </div>
  </div>

  <div class="tasks-table-meta-bar">
    <span class="table-count-label">
      Showing <strong>{sortedRows.length}</strong> of <strong>{items.length}</strong>
      {items.length === 1 ? "task" : "tasks"}
      {#if sortKey !== "default"}
        · Sorted by <strong>{sortKey}</strong> ({sortDir})
      {/if}
    </span>
    <div class="table-meta-actions">
      {#if sortKey !== "default"}
        <button
          type="button"
          class="table-clear-btn"
          onclick={() => {
            sortKey = "default"
            sortDir = "asc"
          }}
        >
          Reset sort
        </button>
      {/if}
      {#if hasActiveTableFilters}
        <button type="button" class="table-clear-btn" onclick={clearAllTableFilters}>
          Clear filters
        </button>
      {/if}
    </div>
  </div>

  {#if sortedRows.length === 0}
    <div class="tasks-table-empty">
      <p>
        {items.length === 0
          ? "No tasks in this scope yet."
          : "No tasks match your current table filters."}
      </p>
      <div class="tasks-table-empty-actions">
        {#if hasActiveTableFilters}
          <button type="button" class="table-empty-secondary" onclick={clearAllTableFilters}>
            Clear filters
          </button>
        {/if}
        <button type="button" class="table-empty-primary" onclick={onNewTask}>
          + New Task
        </button>
      </div>
    </div>
  {:else}
    <div class="tasks-table-scroll">
      <table class="tasks-table">
        <thead>
          <tr>
            <th scope="col" class="col-done">
              <span class="sr-only">Complete</span>
            </th>
            <th scope="col" class="col-task" aria-sort={getAriaSort("title")}>
              <button type="button" class="th-sort-btn" onclick={() => toggleSort("title")}>
                <span>Task</span>
                <span class="sort-indicator" aria-hidden="true">
                  {sortKey === "title" ? (sortDir === "asc" ? "↑" : "↓") : "↕"}
                </span>
              </button>
            </th>
            {#if visibleColumns.status}
              <th scope="col" class="col-status" aria-sort={getAriaSort("status")}>
                <button type="button" class="th-sort-btn" onclick={() => toggleSort("status")}>
                  <span>Status</span>
                  <span class="sort-indicator" aria-hidden="true">
                    {sortKey === "status" ? (sortDir === "asc" ? "↑" : "↓") : "↕"}
                  </span>
                </button>
              </th>
            {/if}
            {#if visibleColumns.priority}
              <th scope="col" class="col-priority" aria-sort={getAriaSort("priority")}>
                <button type="button" class="th-sort-btn" onclick={() => toggleSort("priority")}>
                  <span>Priority</span>
                  <span class="sort-indicator" aria-hidden="true">
                    {sortKey === "priority" ? (sortDir === "asc" ? "↑" : "↓") : "↕"}
                  </span>
                </button>
              </th>
            {/if}
            {#if visibleColumns.due}
              <th scope="col" class="col-due" aria-sort={getAriaSort("due")}>
                <button type="button" class="th-sort-btn" onclick={() => toggleSort("due")}>
                  <span>Due</span>
                  <span class="sort-indicator" aria-hidden="true">
                    {sortKey === "due" ? (sortDir === "asc" ? "↑" : "↓") : "↕"}
                  </span>
                </button>
              </th>
            {/if}
            {#if visibleColumns.checklist}
              <th scope="col" class="col-checklist" aria-sort={getAriaSort("checklist")}>
                <button type="button" class="th-sort-btn" onclick={() => toggleSort("checklist")}>
                  <span>Checklist</span>
                  <span class="sort-indicator" aria-hidden="true">
                    {sortKey === "checklist" ? (sortDir === "asc" ? "↑" : "↓") : "↕"}
                  </span>
                </button>
              </th>
            {/if}
            {#if visibleColumns.space}
              <th scope="col" class="col-space" aria-sort={getAriaSort("space")}>
                <button type="button" class="th-sort-btn" onclick={() => toggleSort("space")}>
                  <span>Space</span>
                  <span class="sort-indicator" aria-hidden="true">
                    {sortKey === "space" ? (sortDir === "asc" ? "↑" : "↓") : "↕"}
                  </span>
                </button>
              </th>
            {/if}
            {#if visibleColumns.tags}
              <th scope="col" class="col-tags">Tags</th>
            {/if}
            {#if visibleColumns.location}
              <th scope="col" class="col-location">Location</th>
            {/if}
            {#if visibleColumns.updated}
              <th scope="col" class="col-date" aria-sort={getAriaSort("updated")}>
                <button type="button" class="th-sort-btn" onclick={() => toggleSort("updated")}>
                  <span>Updated</span>
                  <span class="sort-indicator" aria-hidden="true">
                    {sortKey === "updated" ? (sortDir === "asc" ? "↑" : "↓") : "↕"}
                  </span>
                </button>
              </th>
            {/if}
            {#if visibleColumns.created}
              <th scope="col" class="col-date" aria-sort={getAriaSort("created")}>
                <button type="button" class="th-sort-btn" onclick={() => toggleSort("created")}>
                  <span>Created</span>
                  <span class="sort-indicator" aria-hidden="true">
                    {sortKey === "created" ? (sortDir === "asc" ? "↑" : "↓") : "↕"}
                  </span>
                </button>
              </th>
            {/if}
            <th scope="col" class="col-actions">
              <span class="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <VirtualWindow
          items={sortedRows}
          getKey={(item) => item.memo.id}
          layout="table"
          estimateSize={64}
          gap={0}
          colSpan={visibleColumnCount}
        >
          {#snippet item(item)}
            {@const memo = item.memo}
            {@const summary = item.summary}
            {@const title = extractTaskTitle(memo.content)}
            {@const tags = extractMemoTags(memo.metadata)}
            {@const dueLabel = formatDueBadgeLabel(summary)}
            {@const pendingDone = pendingDoneTasks.get(memo.id)}
            {@const isPendingDone = Boolean(pendingDone)}
            {@const isVisuallyDone = summary.isCompleted || isPendingDone}
            {@const isCopied = copiedId === memo.id}
            <tr
              class={[
                "tasks-table-row",
                {
                  completed: isVisuallyDone,
                  "pending-done": isPendingDone,
                  overdue: !isVisuallyDone && summary.isOverdue,
                  pinned: memo.isPinned,
                },
              ]}
            >
              <td class="col-done">
                {#if pendingDone}
                  <button
                    type="button"
                    class="table-pending-cancel"
                    disabled={pendingDone.isCommitting}
                    title="Undo completion ({pendingDone.remainingSeconds}s)"
                    aria-label="Cancel marking task as done ({pendingDone.remainingSeconds}s)"
                    onclick={() => onCancelPendingDone(memo.id)}
                  >
                    {scope === "all" ? "✓" : `${pendingDone.remainingSeconds}s`}
                  </button>
                {:else}
                  <button
                    type="button"
                    class={["table-check-btn", { checked: isVisuallyDone }]}
                    aria-pressed={isVisuallyDone}
                    aria-label={summary.isCompleted ? "Reopen task" : "Mark task complete"}
                    title={summary.isCompleted ? "Reopen task" : "Mark task complete"}
                    onclick={() => onToggleComplete(memo, summary)}
                  >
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
                        aria-hidden="true"
                      >
                        <path d="M20 6 9 17l-5-5" />
                      </svg>
                    {/if}
                  </button>
                {/if}
              </td>

              <td class="col-task">
                <div class="table-task-cell">
                  <button
                    type="button"
                    class="table-task-title"
                    onclick={() => onViewMemo(memo)}
                    title={title}
                  >
                    {#if memo.isPinned}
                      <span class="table-pin-icon" title="Pinned">📌</span>
                    {/if}
                    <span class="table-task-title-text">{title}</span>
                  </button>
                  {#if item.customEntries.length > 0}
                    <div class="table-custom-pills">
                      {#each item.customEntries.slice(0, 3) as prop (prop.key)}
                        <span class="table-custom-pill">{prop.key}: {String(prop.value)}</span>
                      {/each}
                    </div>
                  {/if}
                </div>
              </td>

              {#if visibleColumns.status}
                <td class="col-status">
                  <select
                    class="table-inline-select status-{summary.status}"
                    aria-label="Task status for {title}"
                    value={summary.status}
                    onchange={(e) => {
                      const nextStatus = (e.currentTarget as HTMLSelectElement).value as TaskStatus
                      void onUpdateTaskMeta(memo, { enabled: true, status: nextStatus })
                    }}
                  >
                    <option value="todo">{TASK_STATUS_ICONS.todo} {TASK_STATUS_LABELS.todo}</option>
                    <option value="in_progress">{TASK_STATUS_ICONS.in_progress} {TASK_STATUS_LABELS.in_progress}</option>
                    <option value="done">{TASK_STATUS_ICONS.done} {TASK_STATUS_LABELS.done}</option>
                    <option value="cancelled">{TASK_STATUS_ICONS.cancelled} {TASK_STATUS_LABELS.cancelled}</option>
                  </select>
                </td>
              {/if}

              {#if visibleColumns.priority}
                <td class="col-priority">
                  <select
                    class="table-inline-select prio-{summary.priority ?? 'none'}"
                    aria-label="Task priority for {title}"
                    value={summary.priority ?? ""}
                    onchange={(e) => {
                      const val = (e.currentTarget as HTMLSelectElement).value as TaskPriority | ""
                      void onUpdateTaskMeta(memo, { enabled: true, priority: val || null })
                    }}
                  >
                    <option value="">— None</option>
                    {#each (["urgent", "high", "medium", "low"] as TaskPriority[]) as prio (prio)}
                      <option value={prio}>{TASK_PRIORITY_ICONS[prio]} {TASK_PRIORITY_LABELS[prio]}</option>
                    {/each}
                  </select>
                </td>
              {/if}

              {#if visibleColumns.due}
                <td class="col-due">
                  <button
                    type="button"
                    class={[
                      "table-due-btn",
                      {
                        "is-overdue": !isVisuallyDone && summary.isOverdue,
                        "is-today": summary.bucket === "today",
                        "is-empty": !dueLabel,
                      },
                    ]}
                    title="Click to schedule due date"
                    onclick={(e) => onOpenReschedule(e, memo, summary)}
                  >
                    {#if dueLabel}
                      <span aria-hidden="true">{summary.isOverdue ? "🔥" : "📅"}</span>
                      <span>{dueLabel}</span>
                    {:else}
                      <span>+ Schedule</span>
                    {/if}
                  </button>
                </td>
              {/if}

              {#if visibleColumns.checklist}
                <td class="col-checklist">
                  {#if summary.checklistTotal > 0}
                    {@const pct = Math.round(
                      (summary.checklistCompleted / summary.checklistTotal) * 100,
                    )}
                    <div
                      class={[
                        "table-checklist-pill",
                        { "is-complete": summary.checklistCompleted >= summary.checklistTotal },
                      ]}
                      title="{summary.checklistCompleted}/{summary.checklistTotal} items completed"
                    >
                      <span class="table-checklist-bar" style:width="{pct}%"></span>
                      <span class="table-checklist-text">
                        {summary.checklistCompleted}/{summary.checklistTotal}
                      </span>
                    </div>
                  {:else}
                    <span class="table-muted">—</span>
                  {/if}
                </td>
              {/if}

              {#if visibleColumns.space}
                <td class="col-space">
                  {#if memo.space}
                    <button
                      type="button"
                      class="table-space-pill"
                      title="Filter by space {memo.space}"
                      onclick={() => (spaceFilter = spaceFilter === memo.space ? "all" : (memo.space ?? "all"))}
                    >
                      📁 {memo.space}
                    </button>
                  {:else}
                    <span class="table-muted">—</span>
                  {/if}
                </td>
              {/if}

              {#if visibleColumns.tags}
                <td class="col-tags">
                  {#if tags.length > 0}
                    <div class="table-tags-list">
                      {#each tags as tag (tag)}
                        <button
                          type="button"
                          class={["table-tag-pill", { active: tagFilter === tag }]}
                          onclick={() => (tagFilter = tagFilter === tag ? "all" : tag)}
                        >
                          #{tag}
                        </button>
                      {/each}
                    </div>
                  {:else}
                    <span class="table-muted">—</span>
                  {/if}
                </td>
              {/if}

              {#if visibleColumns.location}
                <td class="col-location">
                  {#if item.geoDisplay}
                    {#if item.geoMapUrl}
                      <a
                        href={item.geoMapUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        class="table-geo-link"
                        title="Open location on map"
                      >
                        📍 {item.geoDisplay}
                      </a>
                    {:else}
                      <span class="table-geo-text">📍 {item.geoDisplay}</span>
                    {/if}
                  {:else}
                    <span class="table-muted">—</span>
                  {/if}
                </td>
              {/if}

              {#if visibleColumns.updated}
                <td class="col-date">{formatTableTimestamp(memo.updatedAt)}</td>
              {/if}

              {#if visibleColumns.created}
                <td class="col-date">{formatTableTimestamp(memo.createdAt)}</td>
              {/if}

              <td class="col-actions">
                <Menu>
                  <MenuTrigger
                    class="table-row-menu-btn"
                    aria-label="Task actions"
                    title="Task actions"
                  >
                    <svg
                      width="16"
                      height="16"
                      viewBox="0 0 24 24"
                      fill="currentColor"
                      aria-hidden="true"
                    >
                      <circle cx="12" cy="5" r="1.8" />
                      <circle cx="12" cy="12" r="1.8" />
                      <circle cx="12" cy="19" r="1.8" />
                    </svg>
                  </MenuTrigger>
                  <MenuContent
                    class="table-row-menu"
                    side="bottom"
                    align="end"
                    sideOffset={6}
                    aria-label="Task actions"
                  >
                    <MenuItem
                      value="open"
                      class="table-row-menu-item"
                      onSelect={() => onViewMemo(memo)}
                    >
                      Open
                    </MenuItem>
                    <MenuItem
                      value="edit"
                      class="table-row-menu-item"
                      onSelect={() => onEditMemo(memo)}
                    >
                      Edit
                    </MenuItem>
                    <MenuItem
                      value="copy"
                      class="table-row-menu-item"
                      onSelect={() => void onCopyMemo(memo)}
                    >
                      {isCopied ? "Copied" : "Copy"}
                    </MenuItem>
                    {#if onDeleteMemo}
                      <MenuItem
                        value="delete"
                        class="table-row-menu-item danger"
                        onSelect={() => void onDeleteMemo(memo)}
                      >
                        Delete
                      </MenuItem>
                    {/if}
                  </MenuContent>
                </Menu>
              </td>
            </tr>
          {/snippet}
        </VirtualWindow>
      </table>
    </div>
  {/if}
</div>

<style>
  .tasks-table-wrap {
    display: flex;
    flex-direction: column;
    gap: 0.65rem;
    min-width: 0;
    container-type: inline-size;
    container-name: tasks-table;
  }

  .tasks-table-filterbar {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    align-items: stretch;
    gap: 0.55rem;
    padding: 0.65rem 0.8rem;
    border-radius: 12px;
    border: 1px solid var(--color-border);
    background: var(--color-surface);
    box-shadow: var(--shadow-card);
  }

  .table-search-box {
    position: relative;
    display: flex;
    align-items: center;
    min-width: 0;
    max-width: none;
  }

  .table-search-icon {
    position: absolute;
    left: 0.65rem;
    color: var(--color-secondary);
    pointer-events: none;
  }

  .table-search-input {
    width: 100%;
    height: 32px;
    padding: 0 1.75rem 0 2rem;
    border-radius: 8px;
    border: 1px solid var(--color-border);
    background: var(--color-surface-subtle);
    color: var(--color-primary);
    font-size: 0.8rem;
  }

  .table-search-input:focus {
    outline: 2px solid color-mix(in srgb, var(--color-tertiary) 35%, transparent);
    border-color: var(--color-tertiary);
  }

  .table-search-clear {
    position: absolute;
    right: 0.35rem;
    width: 22px;
    height: 22px;
    border: none;
    border-radius: 9999px;
    background: transparent;
    color: var(--color-secondary);
    font-size: 0.95rem;
    line-height: 1;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }

  .table-filter-controls {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    align-items: stretch;
    gap: 0.4rem;
    min-width: 0;
  }

  .table-filter-controls > :global(*) {
    min-width: 0;
  }

  .table-filter-select,
  .table-chip-btn,
  :global(.table-columns-btn) {
    width: 100%;
    min-width: 0;
    max-width: 100%;
    height: 32px;
    padding: 0 0.6rem;
    border-radius: 8px;
    border: 1px solid var(--color-border);
    background: var(--color-surface);
    color: var(--color-primary);
    font-size: 0.78rem;
    font-weight: 600;
    line-height: 1;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.3rem;
    white-space: nowrap;
  }

  .table-filter-select {
    justify-content: flex-start;
    padding-right: 1.6rem;
  }

  .table-chip-btn.active {
    background: var(--color-tertiary-soft);
    border-color: var(--color-tertiary);
    color: var(--color-tertiary);
  }

  :global(.table-columns-popover) {
    width: 220px;
    padding: 0.7rem;
    border-radius: 12px;
    border: 1px solid var(--color-border);
    background: var(--color-surface);
    color: var(--color-primary);
    box-shadow: 0 14px 36px rgba(15, 23, 42, 0.22);
    display: flex;
    flex-direction: column;
    gap: 0.55rem;
  }

  .table-columns-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  :global(.table-columns-title) {
    margin: 0;
    font-size: 0.8rem;
    font-weight: 700;
  }

  .table-columns-header-actions {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
  }

  .table-columns-reset {
    border: none;
    background: var(--color-tertiary-soft);
    color: var(--color-tertiary);
    font-size: 0.72rem;
    font-weight: 600;
    padding: 0.2rem 0.45rem;
    border-radius: 6px;
    cursor: pointer;
  }

  :global(.table-columns-close) {
    width: 24px;
    height: 24px;
    border: none;
    border-radius: 6px;
    background: transparent;
    color: var(--color-secondary);
    font-size: 1rem;
    cursor: pointer;
  }

  .table-columns-list {
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
  }

  .table-column-toggle {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    margin: 0;
    font-size: 0.8rem;
    font-weight: 500;
    letter-spacing: normal;
    text-transform: none;
    color: var(--color-primary);
    cursor: pointer;
    padding: 0.2rem 0.25rem;
    border-radius: 6px;
  }

  .table-column-toggle:hover {
    background: var(--color-surface-hover);
  }

  .tasks-table-meta-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    flex-wrap: wrap;
    padding: 0 0.2rem;
    font-size: 0.76rem;
    color: var(--color-secondary);
  }

  .table-meta-actions {
    display: inline-flex;
    align-items: center;
    gap: 0.45rem;
  }

  .table-clear-btn {
    border: none;
    background: transparent;
    color: var(--color-tertiary);
    font-size: 0.76rem;
    font-weight: 600;
    cursor: pointer;
    padding: 0.15rem 0.35rem;
    border-radius: 6px;
  }

  .table-clear-btn:hover {
    background: var(--color-tertiary-soft);
  }

  .tasks-table-scroll {
    width: 100%;
    max-width: 100%;
    min-width: 0;
    overflow-x: auto;
    overflow-y: hidden;
    border-radius: 12px;
    border: 1px solid var(--color-border);
    background: var(--color-surface);
    box-shadow: var(--shadow-card);
    scrollbar-width: thin;
  }

  .tasks-table {
    width: 100%;
    table-layout: fixed;
    border-collapse: separate;
    border-spacing: 0 0.5rem;
    text-align: left;
    font-size: 0.82rem;
  }

  .tasks-table thead th {
    position: sticky;
    top: 0;
    z-index: 2;
    padding: 0.5rem 0.45rem;
    font-size: 0.7rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.03em;
    color: var(--color-secondary);
    background: var(--color-surface-subtle);
    border-bottom: 1px solid var(--color-border);
    white-space: nowrap;
  }

  .th-sort-btn {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    padding: 0;
    border: none;
    background: transparent;
    color: inherit;
    font: inherit;
    text-transform: inherit;
    letter-spacing: inherit;
    cursor: pointer;
  }

  .th-sort-btn:hover {
    color: var(--color-primary);
  }

  .sort-indicator {
    font-size: 0.72rem;
    opacity: 0.65;
  }

  .tasks-table-row td {
    padding: 0.62rem 0.55rem;
    border-top: 1px solid color-mix(in srgb, var(--color-border) 70%, transparent);
    border-bottom: 1px solid color-mix(in srgb, var(--color-border) 70%, transparent);
    background: var(--color-surface);
    vertical-align: middle;
  }

  .tasks-table-row td:first-child {
    border-left: 1px solid color-mix(in srgb, var(--color-border) 70%, transparent);
    border-radius: 10px 0 0 10px;
  }

  .tasks-table-row td:last-child {
    border-right: 1px solid color-mix(in srgb, var(--color-border) 70%, transparent);
    border-radius: 0 10px 10px 0;
  }

  .tasks-table-row:hover td {
    background: var(--color-surface-hover);
  }

  .tasks-table-row.completed .table-task-title-text {
    text-decoration: line-through;
    opacity: 0.62;
  }

  .tasks-table-row.overdue td {
    background: color-mix(in srgb, #ef4444 4%, var(--color-surface));
  }

  .col-done {
    width: 2.2rem;
    text-align: center;
  }

  .col-status {
    width: 7.8rem;
  }

  .col-priority {
    width: 7.5rem;
  }

  .col-due {
    width: 6rem;
  }

  .col-checklist {
    width: 5.8rem;
  }

  .col-space {
    width: 4.4rem;
  }

  .col-location {
    width: 6.4rem;
  }

  .col-date {
    width: 5.6rem;
  }

  .col-actions {
    width: 2.8rem;
    white-space: nowrap;
    overflow: visible;
    text-align: center;
  }

  .table-check-btn {
    width: 20px;
    height: 20px;
    border-radius: 9999px;
    border: 1.8px solid var(--color-border-strong, var(--color-border));
    background: transparent;
    color: var(--color-on-primary);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    padding: 0;
  }

  .table-check-btn:hover {
    border-color: var(--color-tertiary);
  }

  .table-check-btn.checked {
    background: var(--color-tertiary);
    border-color: var(--color-tertiary);
  }

  .table-pending-cancel {
    height: 22px;
    padding: 0 0.4rem;
    border-radius: 9999px;
    border: 1px solid var(--color-tertiary);
    background: var(--color-tertiary-soft);
    color: var(--color-tertiary);
    font-size: 0.7rem;
    font-weight: 700;
    cursor: pointer;
  }

  .col-task {
    width: auto;
    min-width: 9rem;
  }

  .col-task,
  .col-status,
  .col-priority,
  .col-due,
  .col-checklist,
  .col-space,
  .col-location,
  .col-date {
    overflow: hidden;
  }

  .table-task-cell {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
  }

  .table-task-title {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    border: none;
    background: transparent;
    padding: 0;
    color: var(--color-primary);
    font-size: 0.84rem;
    font-weight: 600;
    text-align: left;
    cursor: pointer;
    max-width: 100%;
  }

  .table-task-title:hover {
    color: var(--color-tertiary);
  }

  .table-task-title-text {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .table-custom-pills {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem;
  }

  .table-custom-pill {
    font-size: 0.68rem;
    padding: 0.08rem 0.35rem;
    border-radius: 5px;
    background: var(--color-surface-subtle);
    color: var(--color-secondary);
    border: 1px solid var(--color-border);
  }

  .table-inline-select {
    width: auto;
    max-width: 100%;
    height: 26px;
    padding: 0 1.35rem 0 0.4rem;
    border-radius: 6px;
    border: 1px solid var(--color-border);
    background: var(--color-surface-subtle);
    color: var(--color-primary);
    font-size: 0.75rem;
    font-weight: 600;
    cursor: pointer;
  }

  .table-inline-select.prio-urgent {
    border-color: color-mix(in srgb, #ef4444 45%, transparent);
    color: #dc2626;
  }

  .table-inline-select.prio-high {
    border-color: color-mix(in srgb, #f59e0b 45%, transparent);
    color: #d97706;
  }

  .table-due-btn {
    height: 26px;
    padding: 0 0.5rem;
    border-radius: 6px;
    border: 1px solid var(--color-border);
    background: var(--color-surface-subtle);
    color: var(--color-primary);
    font-size: 0.75rem;
    font-weight: 600;
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
    white-space: nowrap;
    cursor: pointer;
  }

  .table-due-btn.is-overdue {
    border-color: color-mix(in srgb, #ef4444 50%, transparent);
    background: color-mix(in srgb, #ef4444 10%, transparent);
    color: #dc2626;
  }

  .table-due-btn.is-today {
    border-color: color-mix(in srgb, var(--color-tertiary) 50%, transparent);
    background: var(--color-tertiary-soft);
    color: var(--color-tertiary);
  }

  .table-due-btn.is-empty {
    color: var(--color-secondary);
    border-style: dashed;
  }

  .table-checklist-pill {
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 54px;
    height: 22px;
    padding: 0 0.45rem;
    border-radius: 9999px;
    border: 1px solid var(--color-border);
    background: var(--color-surface-subtle);
    overflow: hidden;
    font-size: 0.72rem;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }

  .table-checklist-bar {
    position: absolute;
    inset: 0 auto 0 0;
    background: color-mix(in srgb, var(--color-tertiary) 22%, transparent);
    pointer-events: none;
  }

  .table-checklist-pill.is-complete .table-checklist-bar {
    background: color-mix(in srgb, #10b981 26%, transparent);
  }

  .table-checklist-text {
    position: relative;
    z-index: 1;
  }

  .table-space-pill,
  .table-tag-pill {
    height: 22px;
    max-width: 100%;
    padding: 0 0.45rem;
    border-radius: 6px;
    border: 1px solid var(--color-border);
    background: var(--color-surface-subtle);
    color: var(--color-primary);
    font-size: 0.72rem;
    font-weight: 600;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    flex: 0 0 auto;
    cursor: pointer;
  }

  .table-tag-pill.active {
    background: var(--color-tertiary-soft);
    border-color: var(--color-tertiary);
    color: var(--color-tertiary);
  }

  .col-tags {
    width: 11.2rem;
  }

  .table-tags-list {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.45rem;
    max-width: 100%;
  }

  .table-geo-link,
  .table-geo-text {
    font-size: 0.75rem;
    color: var(--color-secondary);
    white-space: nowrap;
  }

  .table-geo-link:hover {
    color: var(--color-tertiary);
    text-decoration: underline;
  }

  .col-date {
    white-space: nowrap;
    font-size: 0.75rem;
    color: var(--color-secondary);
    font-variant-numeric: tabular-nums;
  }

  @container tasks-table (max-width: 899px) {
    .tasks-table {
      width: max-content;
      min-width: 100%;
      table-layout: auto;
    }

    .col-task {
      width: 11rem;
      min-width: 11rem;
      max-width: 11rem;
    }

    .col-done,
    .col-task,
    .col-actions {
      position: sticky;
      z-index: 1;
      background: var(--color-surface);
    }

    .col-done {
      left: 0;
    }

    .col-task {
      left: 2.2rem;
      box-shadow: 8px 0 8px -8px color-mix(in srgb, var(--color-primary) 18%, transparent);
    }

    .col-actions {
      right: 0;
      box-shadow: -8px 0 8px -8px color-mix(in srgb, var(--color-primary) 18%, transparent);
    }

    .tasks-table thead .col-done,
    .tasks-table thead .col-task,
    .tasks-table thead .col-actions {
      z-index: 3;
      background: var(--color-surface-subtle);
    }

    .tasks-table-row:hover .col-done,
    .tasks-table-row:hover .col-task,
    .tasks-table-row:hover .col-actions {
      background: var(--color-surface-hover);
    }

    .tasks-table-row.overdue .col-done,
    .tasks-table-row.overdue .col-task,
    .tasks-table-row.overdue .col-actions {
      background: color-mix(in srgb, #ef4444 4%, var(--color-surface));
    }
  }

  .table-muted {
    color: var(--color-secondary);
    opacity: 0.6;
  }

  :global(.table-row-menu-btn) {
    width: 28px;
    min-width: 28px;
    height: 28px;
    padding: 0;
    border-radius: 8px;
    border: 1px solid transparent;
    background: transparent;
    color: var(--color-secondary);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
  }

  :global(.table-row-menu-btn:hover),
  :global(.table-row-menu-btn[data-popup-open]),
  :global(.table-row-menu-btn[aria-expanded="true"]) {
    background: var(--color-surface-subtle);
    border-color: var(--color-border);
    color: var(--color-primary);
  }

  :global(.table-row-menu) {
    min-width: 148px;
    padding: 6px;
    border-radius: 12px;
    border: 1px solid var(--color-border);
    background: var(--color-surface);
    color: var(--color-primary);
    box-shadow: 0 14px 36px rgba(15, 23, 42, 0.22);
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  :global(.table-row-menu-item) {
    display: flex;
    align-items: center;
    width: 100%;
    height: auto;
    justify-content: flex-start;
    text-align: left;
    padding: 0.45rem 0.6rem;
    border: none;
    border-radius: 8px;
    background: transparent;
    color: var(--color-primary);
    font-size: 0.8rem;
    font-weight: 600;
    cursor: pointer;
  }

  :global(.table-row-menu-item:hover),
  :global(.table-row-menu-item[data-highlighted]) {
    background: var(--color-surface-hover);
    color: var(--color-primary);
  }

  :global(.table-row-menu-item.danger) {
    color: #dc2626;
  }

  :global(.table-row-menu-item.danger:hover),
  :global(.table-row-menu-item.danger[data-highlighted]) {
    background: color-mix(in srgb, #ef4444 10%, transparent);
    color: #dc2626;
  }

  .tasks-table-empty {
    padding: 2.2rem 1rem;
    text-align: center;
    border-radius: 12px;
    border: 1px dashed var(--color-border);
    background: var(--color-surface);
    color: var(--color-secondary);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.75rem;
  }

  .tasks-table-empty-actions {
    display: inline-flex;
    gap: 0.5rem;
  }

  .table-empty-primary,
  .table-empty-secondary {
    height: 32px;
    padding: 0 0.85rem;
    border-radius: 8px;
    font-size: 0.8rem;
    font-weight: 600;
    cursor: pointer;
  }

  .table-empty-primary {
    border: none;
    background: var(--color-tertiary);
    color: var(--color-on-primary);
  }

  .table-empty-secondary {
    border: 1px solid var(--color-border);
    background: var(--color-surface);
    color: var(--color-primary);
  }

  @container tasks-table (max-width: 720px) {
    .table-filter-controls {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }

  @container tasks-table (max-width: 460px) {
    .table-filter-controls {
      grid-template-columns: minmax(0, 1fr);
    }

    .col-task {
      width: 8.5rem;
      min-width: 8.5rem;
      max-width: 8.5rem;
    }
  }
</style>
