<script lang="ts">
  import { Button } from "@ui-sdk/svelte/button"
  import {
    Popover,
    PopoverContent,
    PopoverTitle,
    PopoverTrigger,
  } from "@ui-sdk/svelte/popover"
  import {
    SegmentedControl,
    SegmentedControlItem,
  } from "@ui-sdk/svelte/segmented-control"
  import { isNotesModuleView } from "../lib/notes/modules"
  import {
    NOTES_MAIN_VIEWS,
    visibleNotesPrimaryViews,
  } from "../lib/notes/primaryViews"
  import type { NotesPrimaryView } from "../lib/notes/urlState"
  import ModuleViewIcon from "./notes-modules/ModuleViewIcon.svelte"

  interface Props {
    activeView: NotesPrimaryView
    trashCount?: number
    lifeLabel: string
    /** Views switched off in settings: left out of the tabs. */
    hiddenViews?: readonly NotesPrimaryView[]
    /** Localised labels for views that have one (the module views). */
    labels?: Partial<Record<NotesPrimaryView, string>>
    /** Localised tooltips for the same views. */
    titles?: Partial<Record<NotesPrimaryView, string>>
    onSelect: (view: NotesPrimaryView) => void | Promise<void>
  }

  const {
    activeView,
    trashCount = 0,
    lifeLabel,
    hiddenViews: disabledViews = [],
    labels = {},
    titles = {},
    onSelect,
  }: Props = $props()

  // The active view stays in the list even when it is switched off, so the bar never loses its selection.
  const allViews = $derived(
    visibleNotesPrimaryViews(disabledViews.filter((view) => view !== activeView)),
  )

  let moreOpen = $state(false)
  let containerEl = $state<HTMLDivElement | null>(null)
  let measureEl = $state<HTMLDivElement | null>(null)
  let visibleCount = $state<number>(NOTES_MAIN_VIEWS.length)

  const visibleViews = $derived<readonly NotesPrimaryView[]>(
    allViews.slice(0, visibleCount),
  )
  const hiddenViews = $derived<readonly NotesPrimaryView[]>(
    allViews.slice(visibleCount),
  )
  const mainValue = $derived(
    visibleViews.includes(activeView) ? activeView : null,
  )
  const overflowActive = $derived(hiddenViews.includes(activeView))
  const moreCols = $derived(Math.min(3, Math.max(1, hiddenViews.length)))
  const listLabel = "Notes view mode"
  const moreLabel = $derived(
    overflowActive
      ? `More views, currently ${viewLabel(activeView)}`
      : "More views",
  )

  const TRACK_PADDING = 6 // 3px left + 3px right
  const ITEM_GAP = 3

  function computeVisibleCount() {
    if (!containerEl || !measureEl) return
    const available = containerEl.clientWidth - TRACK_PADDING
    if (available <= 0) return

    const itemNodes = measureEl.querySelectorAll<HTMLElement>("[data-measure-view]")
    const moreNode = measureEl.querySelector<HTMLElement>("[data-measure-more]")
    if (itemNodes.length !== allViews.length) return

    const widths = Array.from(itemNodes, (el) => Math.ceil(el.getBoundingClientRect().width))
    const totalAll =
      widths.reduce((sum, w) => sum + w, 0) + ITEM_GAP * (widths.length - 1)

    if (totalAll <= available) {
      if (visibleCount !== allViews.length) {
        visibleCount = allViews.length
      }
      if (moreOpen) moreOpen = false
      return
    }

    const baseMoreWidth = moreNode
      ? Math.ceil(moreNode.getBoundingClientRect().width)
      : 72

    // If the currently active view ends up hidden, the More button displays that
    // view's label/icon instead of "More", so account for its width cleanly.
    const maxBudget = available - baseMoreWidth - ITEM_GAP
    let used = 0
    let count = 0
    for (let i = 0; i < widths.length; i++) {
      const nextUsed = count === 0 ? widths[i] : used + ITEM_GAP + widths[i]
      if (nextUsed <= maxBudget) {
        used = nextUsed
        count++
      } else {
        break
      }
    }

    // Re-check if activeView is hidden and wider than the "More" trigger.
    if (count < widths.length) {
      const activeIdx = allViews.indexOf(activeView)
      if (activeIdx >= count) {
        const activeTriggerWidth = Math.max(baseMoreWidth, widths[activeIdx] ?? 0)
        const adjustedBudget = available - activeTriggerWidth - ITEM_GAP
        let adjUsed = 0
        let adjCount = 0
        for (let i = 0; i < count; i++) {
          const nextUsed = adjCount === 0 ? widths[i] : adjUsed + ITEM_GAP + widths[i]
          if (nextUsed <= adjustedBudget) {
            adjUsed = nextUsed
            adjCount++
          } else {
            break
          }
        }
        count = adjCount
      }
    }

    if (visibleCount !== count) {
      visibleCount = count
    }
  }

  $effect(() => {
    // Re-measure when container resizes or dynamic labels/counts change.
    void lifeLabel
    void trashCount
    void activeView
    void allViews
    void labels
    if (!containerEl || !measureEl) return

    computeVisibleCount()
    const observer = new ResizeObserver(() => {
      computeVisibleCount()
    })
    observer.observe(containerEl)
    return () => observer.disconnect()
  })

  function viewLabel(view: NotesPrimaryView): string {
    switch (view) {
      case "timeline":
        return "Timeline"
      case "journal":
        return "Journal"
      case "people":
        return "People"
      case "goals":
        return "Goals"
      case "tasks":
        return "Tasks"
      case "calendar":
        return "Calendar"
      case "life":
        return lifeLabel
      case "attachments":
        return "Attachments"
      case "trash":
        return "Trash"
      case "assistant":
        return labels.assistant ?? "Assistant"
      case "inbox":
        return labels.inbox ?? "Inbox"
      case "habits":
        return labels.habits ?? "Habits"
      case "money":
        return labels.money ?? "Money"
    }
  }

  function viewTitle(view: NotesPrimaryView): string {
    switch (view) {
      case "timeline":
        return "Timeline"
      case "journal":
        return "Diary & Self-Reflections (Day · Week · Month · Quarter · Year)"
      case "people":
        return "Relationship Management (People, MRs & Events)"
      case "goals":
        return "Personal Goals Compass"
      case "tasks":
        return "Tasks & Agenda"
      case "calendar":
        return "Calendar"
      case "life":
        return "Life Calendar (Years, Months, Weeks & Days)"
      case "attachments":
        return "Attachments"
      case "trash":
        return "Recycle Bin"
      case "assistant":
      case "inbox":
      case "habits":
      case "money":
        return titles[view] ?? viewLabel(view)
    }
  }

  async function selectView(view: NotesPrimaryView) {
    moreOpen = false
    await onSelect(view)
  }
</script>

{#snippet viewIcon(view: NotesPrimaryView)}
  {#if view === "timeline"}
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M4 19V5" />
      <path d="M8 19V5" />
      <path d="M12 19V5" />
      <path d="m16 6 4 13" />
    </svg>
  {:else if view === "journal"}
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a1 1 0 0 1 0-5H20" />
    </svg>
  {:else if view === "people"}
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
    </svg>
  {:else if view === "goals"}
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="10" />
      <circle cx="12" cy="12" r="6" />
      <circle cx="12" cy="12" r="2" />
    </svg>
  {:else if view === "tasks"}
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <rect x="3" y="5" width="6" height="6" rx="1" />
      <path d="m3 17 2 2 4-4" />
      <path d="M13 6h8" />
      <path d="M13 12h8" />
      <path d="M13 18h8" />
    </svg>
  {:else if view === "calendar"}
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <rect x="3" y="4" width="18" height="18" rx="2" />
      <line x1="16" y1="2" x2="16" y2="6" />
      <line x1="8" y1="2" x2="8" y2="6" />
      <line x1="3" y1="10" x2="21" y2="10" />
    </svg>
  {:else if view === "life"}
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <rect x="3" y="3" width="7" height="7" rx="1" />
      <rect x="14" y="3" width="7" height="7" rx="1" />
      <rect x="3" y="14" width="7" height="7" rx="1" />
      <rect x="14" y="14" width="7" height="7" rx="1" />
    </svg>
  {:else if view === "attachments"}
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48" />
    </svg>
  {:else if isNotesModuleView(view)}
    <ModuleViewIcon {view} />
  {:else}
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M3 6h18" />
      <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
      <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
    </svg>
  {/if}
{/snippet}

<div class="primary-view-tabs" bind:this={containerEl}>
  <!-- Off-flow measurement row for dynamic overflow calculation -->
  <div class="primary-view-measure" aria-hidden="true" inert bind:this={measureEl}>
    {#each allViews as view (view)}
      <span class="primary-view-tab" data-view={view} data-measure-view={view}>
        {@render viewIcon(view)}
        <span class="primary-view-label">
          {viewLabel(view)}
          {#if view === "trash" && trashCount > 0}
            <span class="primary-view-count">{trashCount}</span>
          {/if}
        </span>
      </span>
    {/each}
    <span class="primary-view-tab primary-view-more" data-view="more" data-measure-more>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <rect x="3" y="3" width="7" height="7" rx="1.5" />
        <rect x="14" y="3" width="7" height="7" rx="1.5" />
        <rect x="3" y="14" width="7" height="7" rx="1.5" />
        <rect x="14" y="14" width="7" height="7" rx="1.5" />
      </svg>
      <span class="primary-view-label">More</span>
    </span>
  </div>

  {#if visibleViews.length > 0}
    {#key overflowActive ? "overflow" : "main"}
      <SegmentedControl
        class="primary-view-main"
        aria-label={listLabel}
        value={mainValue}
        onValueChange={(next: NotesPrimaryView | null) => {
          if (next) void selectView(next)
        }}
      >
        {#each visibleViews as view (view)}
          <SegmentedControlItem
            class="primary-view-tab"
            value={view}
            data-view={view}
            title={viewTitle(view)}
          >
            {@render viewIcon(view)}
            <span class="primary-view-label">
              {viewLabel(view)}
              {#if view === "trash" && trashCount > 0}
                <span class="primary-view-count">{trashCount}</span>
              {/if}
            </span>
          </SegmentedControlItem>
        {/each}
      </SegmentedControl>
    {/key}
  {/if}

  {#if hiddenViews.length > 0}
    <Popover bind:open={moreOpen}>
      <PopoverTrigger
        class="primary-view-tab primary-view-more{overflowActive ? ' active' : ''}"
        data-view={overflowActive ? activeView : "more"}
        title={overflowActive ? viewTitle(activeView) : "More views"}
        aria-label={moreLabel}
      >
        {#if overflowActive}
          {@render viewIcon(activeView)}
          <span class="primary-view-label">
            {viewLabel(activeView)}
            {#if activeView === "trash" && trashCount > 0}
              <span class="primary-view-count">{trashCount}</span>
            {/if}
          </span>
        {:else}
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <rect x="3" y="3" width="7" height="7" rx="1.5" />
            <rect x="14" y="3" width="7" height="7" rx="1.5" />
            <rect x="3" y="14" width="7" height="7" rx="1.5" />
            <rect x="14" y="14" width="7" height="7" rx="1.5" />
          </svg>
          <span class="primary-view-label">More</span>
        {/if}
      </PopoverTrigger>
      <PopoverContent
        class="primary-view-more-popover"
        side="bottom"
        align="center"
        sideOffset={8}
        collisionPadding={12}
      >
        <PopoverTitle class="primary-view-more-title">More notes views</PopoverTitle>
        <div class="primary-view-more-grid" style:--more-cols={moreCols}>
          {#each hiddenViews as view (view)}
            <Button
              class="primary-view-more-item"
              data-view={view}
              title={viewTitle(view)}
              aria-label="{viewLabel(view)} view"
              aria-current={activeView === view ? "page" : undefined}
              onclick={() => void selectView(view)}
            >
              {@render viewIcon(view)}
              <span class="primary-view-more-item-label">
                {viewLabel(view)}
                {#if view === "trash" && trashCount > 0}
                  <span class="primary-view-count">{trashCount}</span>
                {/if}
              </span>
            </Button>
          {/each}
        </div>
      </PopoverContent>
    </Popover>
  {/if}
</div>

<style>
  .primary-view-tabs {
    position: relative;
    display: flex;
    align-items: center;
    width: 100%;
    max-width: 100%;
    min-width: 0;
    background: color-mix(in srgb, var(--color-secondary, #64748b) 12%, transparent);
    border-radius: 6px;
    padding: 3px;
    gap: 3px;
    box-sizing: border-box;
    min-height: 38px;
  }

  .primary-view-measure {
    position: absolute;
    top: 0;
    left: 0;
    display: flex;
    align-items: center;
    gap: 3px;
    height: 0;
    overflow: hidden;
    visibility: hidden;
    pointer-events: none;
    white-space: nowrap;
  }

  .primary-view-measure :global(.primary-view-tab) {
    flex: 0 0 auto;
  }

  :global(html[data-theme="dark"]) .primary-view-tabs,
  :global(html.dark) .primary-view-tabs {
    background: rgba(255, 255, 255, 0.08);
  }

  :global(.primary-view-main) {
    position: relative;
    display: flex;
    align-items: center;
    flex: 1 1 auto;
    min-width: 0;
    min-height: 32px;
    gap: 3px;
    padding: 0;
    border: none;
    border-radius: 0;
    background: transparent;
    overflow: hidden;
    isolation: isolate;
  }

  :global(.primary-view-tab),
  :global(button.primary-view-tab) {
    position: relative;
    z-index: 1;
    flex: 1 1 auto;
    min-width: max-content;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.35rem;
    height: 32px;
    padding: 0 0.55rem;
    border-radius: 4px;
    border: none;
    background: transparent;
    color: color-mix(in srgb, var(--pv-accent) 48%, var(--color-secondary, #64748b));
    font-size: 0.78rem;
    font-weight: 600;
    font-family: inherit;
    cursor: pointer;
    touch-action: manipulation;
    user-select: none;
    white-space: nowrap;
    --pv-accent: #0284c7;
    --pv-soft: color-mix(in srgb, var(--pv-accent) 12%, transparent);
    --pv-active-bg: color-mix(in srgb, var(--pv-accent) 13%, var(--color-surface, #fff));
  }

  :global(.primary-view-tab[data-view="timeline"]) {
    --pv-accent: #2563eb;
  }
  :global(.primary-view-tab[data-view="journal"]) {
    --pv-accent: #7c3aed;
  }
  :global(.primary-view-tab[data-view="people"]) {
    --pv-accent: #0f766e;
  }
  :global(.primary-view-tab[data-view="goals"]) {
    --pv-accent: #b45309;
  }
  :global(.primary-view-tab[data-view="tasks"]) {
    --pv-accent: #15803d;
  }
  :global(.primary-view-tab[data-view="calendar"]) {
    --pv-accent: #0891b2;
  }
  :global(.primary-view-tab[data-view="life"]) {
    --pv-accent: #c2410c;
  }
  :global(.primary-view-tab[data-view="attachments"]) {
    --pv-accent: #4f46e5;
  }
  :global(.primary-view-tab[data-view="trash"]) {
    --pv-accent: #9f1239;
  }
  :global(.primary-view-tab[data-view="assistant"]) {
    --pv-accent: #be185d;
  }
  :global(.primary-view-tab[data-view="inbox"]) {
    --pv-accent: #0369a1;
  }
  :global(.primary-view-tab[data-view="habits"]) {
    --pv-accent: #4d7c0f;
  }
  :global(.primary-view-tab[data-view="money"]) {
    --pv-accent: #a16207;
  }
  :global(.primary-view-tab[data-view="more"]) {
    --pv-accent: #475569;
  }

  :global(.primary-view-tab svg) {
    flex-shrink: 0;
    width: 22px;
    height: 22px;
    padding: 3px;
    box-sizing: border-box;
    border-radius: 4px;
    background: var(--pv-soft);
    color: var(--pv-accent);
  }

  .primary-view-label {
    flex: 0 0 auto;
    overflow: visible;
    white-space: nowrap;
  }

  :global(.primary-view-tab.primary-view-more),
  :global(button.primary-view-tab.primary-view-more) {
    flex: 0 0 auto;
  }

  .primary-view-count {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 1.05rem;
    height: 1.05rem;
    margin-left: 0.28rem;
    padding: 0 0.24rem;
    border-radius: 9999px;
    background: color-mix(in srgb, #9f1239 16%, transparent);
    color: #9f1239;
    font-size: 0.64rem;
    font-weight: 800;
    line-height: 1;
    vertical-align: middle;
  }

  :global(html[data-theme="dark"]) .primary-view-count,
  :global(html.dark) .primary-view-count {
    background: color-mix(in srgb, #fb7185 20%, transparent);
    color: #fda4af;
  }

  :global(.primary-view-tab:hover),
  :global(button.primary-view-tab:hover) {
    background: var(--pv-soft);
    color: var(--pv-accent);
  }

  :global(.primary-view-tab[data-checked]),
  :global(.primary-view-more.active),
  :global(.primary-view-more[data-open]) {
    background: var(--color-surface, #ffffff);
    color: var(--pv-accent);
    box-shadow:
      inset 0 0 0 1px color-mix(in srgb, var(--pv-accent) 28%, transparent),
      0 1px 2px rgba(28, 25, 23, 0.08);
  }

  :global(.primary-view-tab[data-checked] svg),
  :global(.primary-view-more.active svg),
  :global(.primary-view-more[data-open] svg) {
    background: var(--pv-accent);
    color: #ffffff;
  }

  :global(html[data-theme="dark"]) :global(.primary-view-tab[data-view="timeline"]),
  :global(html.dark) :global(.primary-view-tab[data-view="timeline"]) {
    --pv-accent: #60a5fa;
  }
  :global(html[data-theme="dark"]) :global(.primary-view-tab[data-view="journal"]),
  :global(html.dark) :global(.primary-view-tab[data-view="journal"]) {
    --pv-accent: #a78bfa;
  }
  :global(html[data-theme="dark"]) :global(.primary-view-tab[data-view="people"]),
  :global(html.dark) :global(.primary-view-tab[data-view="people"]) {
    --pv-accent: #2dd4bf;
  }
  :global(html[data-theme="dark"]) :global(.primary-view-tab[data-view="goals"]),
  :global(html.dark) :global(.primary-view-tab[data-view="goals"]) {
    --pv-accent: #fbbf24;
  }
  :global(html[data-theme="dark"]) :global(.primary-view-tab[data-view="tasks"]),
  :global(html.dark) :global(.primary-view-tab[data-view="tasks"]) {
    --pv-accent: #4ade80;
  }
  :global(html[data-theme="dark"]) :global(.primary-view-tab[data-view="calendar"]),
  :global(html.dark) :global(.primary-view-tab[data-view="calendar"]) {
    --pv-accent: #22d3ee;
  }
  :global(html[data-theme="dark"]) :global(.primary-view-tab[data-view="life"]),
  :global(html.dark) :global(.primary-view-tab[data-view="life"]) {
    --pv-accent: #fb923c;
  }
  :global(html[data-theme="dark"]) :global(.primary-view-tab[data-view="attachments"]),
  :global(html.dark) :global(.primary-view-tab[data-view="attachments"]) {
    --pv-accent: #818cf8;
  }
  :global(html[data-theme="dark"]) :global(.primary-view-tab[data-view="trash"]),
  :global(html.dark) :global(.primary-view-tab[data-view="trash"]) {
    --pv-accent: #fb7185;
  }
  :global(html[data-theme="dark"]) :global(.primary-view-tab[data-view="assistant"]),
  :global(html.dark) :global(.primary-view-tab[data-view="assistant"]) {
    --pv-accent: #f472b6;
  }
  :global(html[data-theme="dark"]) :global(.primary-view-tab[data-view="inbox"]),
  :global(html.dark) :global(.primary-view-tab[data-view="inbox"]) {
    --pv-accent: #38bdf8;
  }
  :global(html[data-theme="dark"]) :global(.primary-view-tab[data-view="habits"]),
  :global(html.dark) :global(.primary-view-tab[data-view="habits"]) {
    --pv-accent: #a3e635;
  }
  :global(html[data-theme="dark"]) :global(.primary-view-tab[data-view="money"]),
  :global(html.dark) :global(.primary-view-tab[data-view="money"]) {
    --pv-accent: #facc15;
  }
  :global(html[data-theme="dark"]) :global(.primary-view-tab[data-view="more"]),
  :global(html.dark) :global(.primary-view-tab[data-view="more"]) {
    --pv-accent: #cbd5e1;
  }

  :global(html[data-theme="dark"]) :global(.primary-view-tab[data-checked]),
  :global(html.dark) :global(.primary-view-tab[data-checked]),
  :global(html[data-theme="dark"]) :global(.primary-view-more.active),
  :global(html.dark) :global(.primary-view-more.active),
  :global(html[data-theme="dark"]) :global(.primary-view-more[data-open]),
  :global(html.dark) :global(.primary-view-more[data-open]) {
    background: linear-gradient(
      180deg,
      #1e293b,
      color-mix(in srgb, var(--pv-accent) 18%, #18181b)
    );
    color: var(--pv-accent);
  }

  :global(html[data-theme="dark"]) :global(.primary-view-tab[data-checked] svg),
  :global(html.dark) :global(.primary-view-tab[data-checked] svg),
  :global(html[data-theme="dark"]) :global(.primary-view-more.active svg),
  :global(html.dark) :global(.primary-view-more.active svg) {
    color: #111827;
  }

  :global(.primary-view-more-popover) {
    width: max-content;
    max-width: calc(100vw - 1.5rem);
    padding: 0.75rem;
    border-radius: 8px;
    border: 1px solid var(--color-border, #e2e8f0);
    background: var(--color-surface, #fff);
    color: var(--color-primary, #0f172a);
    box-shadow: 0 10px 28px rgba(28, 25, 23, 0.14);
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    transform-origin: var(--transform-origin);
  }

  :global(.primary-view-more-title) {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    white-space: nowrap;
    border: 0;
  }

  .primary-view-more-grid {
    display: grid;
    grid-template-columns: repeat(var(--more-cols, 3), minmax(8.5rem, 1fr));
    gap: 0.5rem;
  }

  :global(.primary-view-more-item) {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 0.4375rem;
    width: 100%;
    min-width: 8.5rem;
    min-height: 5.75rem;
    padding: 0.75rem 0.75rem;
    box-sizing: border-box;
    overflow: visible;
    border: 1px solid color-mix(in srgb, var(--color-border, #e2e8f0) 90%, transparent);
    border-radius: 6px;
    background: color-mix(in srgb, var(--pv-accent, #0284c7) 6%, var(--color-surface, #fff));
    color: var(--color-primary, #0f172a);
    font: inherit;
    font-size: 0.9rem;
    font-weight: 650;
    cursor: pointer;
    --pv-accent: #0284c7;
    --pv-soft: color-mix(in srgb, var(--pv-accent) 14%, transparent);
  }

  :global(.primary-view-more-item[data-view="timeline"]) { --pv-accent: #2563eb; }
  :global(.primary-view-more-item[data-view="journal"]) { --pv-accent: #7c3aed; }
  :global(.primary-view-more-item[data-view="people"]) { --pv-accent: #0f766e; }
  :global(.primary-view-more-item[data-view="goals"]) { --pv-accent: #b45309; }
  :global(.primary-view-more-item[data-view="tasks"]) { --pv-accent: #15803d; }
  :global(.primary-view-more-item[data-view="calendar"]) { --pv-accent: #0891b2; }
  :global(.primary-view-more-item[data-view="life"]) { --pv-accent: #c2410c; }
  :global(.primary-view-more-item[data-view="attachments"]) { --pv-accent: #4f46e5; }
  :global(.primary-view-more-item[data-view="trash"]) { --pv-accent: #9f1239; }
  :global(.primary-view-more-item[data-view="assistant"]) { --pv-accent: #be185d; }
  :global(.primary-view-more-item[data-view="inbox"]) { --pv-accent: #0369a1; }
  :global(.primary-view-more-item[data-view="habits"]) { --pv-accent: #4d7c0f; }
  :global(.primary-view-more-item[data-view="money"]) { --pv-accent: #a16207; }

  :global(.primary-view-more-item svg) {
    width: 35px;
    height: 35px;
    padding: 6.25px;
    box-sizing: border-box;
    border-radius: 5px;
    background: var(--pv-soft);
    color: var(--pv-accent);
  }

  .primary-view-more-item-label {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    max-width: none;
    padding: 0 0.15rem;
    text-align: center;
    line-height: 1.2;
    white-space: nowrap;
  }

  :global(.primary-view-more-item:hover) {
    background: var(--pv-soft);
    border-color: color-mix(in srgb, var(--pv-accent) 35%, transparent);
  }

  :global(.primary-view-more-item[aria-current="page"]) {
    background: color-mix(in srgb, var(--pv-accent) 12%, var(--color-surface, #fff));
    border-color: color-mix(in srgb, var(--pv-accent) 42%, transparent);
    color: var(--pv-accent);
    box-shadow: 0 1px 3px color-mix(in srgb, var(--pv-accent) 12%, transparent);
  }

  :global(.primary-view-more-item[aria-current="page"] svg) {
    background: var(--pv-accent);
    color: #fff;
  }

  :global(html[data-theme="dark"]) :global(.primary-view-more-item),
  :global(html.dark) :global(.primary-view-more-item) {
    background: color-mix(in srgb, var(--pv-accent) 12%, #18181b);
    color: #f8fafc;
    border-color: rgba(255, 255, 255, 0.08);
  }

  :global(html[data-theme="dark"]) :global(.primary-view-more-item[data-view="timeline"]),
  :global(html.dark) :global(.primary-view-more-item[data-view="timeline"]) { --pv-accent: #60a5fa; }
  :global(html[data-theme="dark"]) :global(.primary-view-more-item[data-view="journal"]),
  :global(html.dark) :global(.primary-view-more-item[data-view="journal"]) { --pv-accent: #a78bfa; }
  :global(html[data-theme="dark"]) :global(.primary-view-more-item[data-view="people"]),
  :global(html.dark) :global(.primary-view-more-item[data-view="people"]) { --pv-accent: #2dd4bf; }
  :global(html[data-theme="dark"]) :global(.primary-view-more-item[data-view="goals"]),
  :global(html.dark) :global(.primary-view-more-item[data-view="goals"]) { --pv-accent: #fbbf24; }
  :global(html[data-theme="dark"]) :global(.primary-view-more-item[data-view="tasks"]),
  :global(html.dark) :global(.primary-view-more-item[data-view="tasks"]) { --pv-accent: #4ade80; }
  :global(html[data-theme="dark"]) :global(.primary-view-more-item[data-view="calendar"]),
  :global(html.dark) :global(.primary-view-more-item[data-view="calendar"]) { --pv-accent: #22d3ee; }
  :global(html[data-theme="dark"]) :global(.primary-view-more-item[data-view="life"]),
  :global(html.dark) :global(.primary-view-more-item[data-view="life"]) { --pv-accent: #fb923c; }
  :global(html[data-theme="dark"]) :global(.primary-view-more-item[data-view="attachments"]),
  :global(html.dark) :global(.primary-view-more-item[data-view="attachments"]) { --pv-accent: #818cf8; }
  :global(html[data-theme="dark"]) :global(.primary-view-more-item[data-view="trash"]),
  :global(html.dark) :global(.primary-view-more-item[data-view="trash"]) { --pv-accent: #fb7185; }
  :global(html[data-theme="dark"]) :global(.primary-view-more-item[data-view="assistant"]),
  :global(html.dark) :global(.primary-view-more-item[data-view="assistant"]) { --pv-accent: #f472b6; }
  :global(html[data-theme="dark"]) :global(.primary-view-more-item[data-view="inbox"]),
  :global(html.dark) :global(.primary-view-more-item[data-view="inbox"]) { --pv-accent: #38bdf8; }
  :global(html[data-theme="dark"]) :global(.primary-view-more-item[data-view="habits"]),
  :global(html.dark) :global(.primary-view-more-item[data-view="habits"]) { --pv-accent: #a3e635; }
  :global(html[data-theme="dark"]) :global(.primary-view-more-item[data-view="money"]),
  :global(html.dark) :global(.primary-view-more-item[data-view="money"]) { --pv-accent: #facc15; }

  @media (max-width: 679px) {
    .primary-view-more-grid {
      grid-template-columns: repeat(var(--more-cols, 3), minmax(8.5rem, 1fr));
    }
  }
</style>
