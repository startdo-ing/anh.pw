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
  import {
    isNotesMainView,
    isNotesOverflowView,
    NOTES_MAIN_VIEWS,
    NOTES_PRIMARY_VIEWS,
    type NotesMainView,
  } from "../lib/notes/primaryViews"
  import type { NotesPrimaryView } from "../lib/notes/urlState"

  interface Props {
    activeView: NotesPrimaryView
    trashCount?: number
    lifeLabel: string
    surface?: "header" | "sidebar"
    onSelect: (view: NotesPrimaryView) => void | Promise<void>
  }

  const {
    activeView,
    trashCount = 0,
    lifeLabel,
    surface = "header",
    onSelect,
  }: Props = $props()

  let moreOpen = $state(false)

  const mainValue = $derived(isNotesMainView(activeView) ? activeView : null)
  const overflowActive = $derived(isNotesOverflowView(activeView))
  const listLabel = $derived(
    surface === "sidebar" ? "Sidebar notes view mode" : "Notes view mode",
  )
  const moreLabel = $derived(
    overflowActive
      ? `More views, currently ${viewLabel(activeView)}`
      : "More views",
  )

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
  {:else}
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M3 6h18" />
      <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
      <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
    </svg>
  {/if}
{/snippet}

<div class={["primary-view-tabs", { sidebar: surface === "sidebar" }]}>
  {#key overflowActive ? "overflow" : "main"}
    <SegmentedControl
      class="primary-view-main"
      aria-label={listLabel}
      value={mainValue}
      onValueChange={(next: NotesMainView | null) => {
        if (next) void selectView(next)
      }}
    >
      {#each NOTES_MAIN_VIEWS as view (view)}
        <SegmentedControlItem
          class="primary-view-tab"
          value={view}
          data-view={view}
          title={viewTitle(view)}
        >
          {@render viewIcon(view)}
          <span class="primary-view-label">{viewLabel(view)}</span>
        </SegmentedControlItem>
      {/each}
    </SegmentedControl>
  {/key}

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
      align="end"
      sideOffset={8}
      collisionPadding={12}
    >
      <PopoverTitle class="primary-view-more-title">All views</PopoverTitle>
      <div class="primary-view-more-grid">
        {#each NOTES_PRIMARY_VIEWS as view (view)}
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
</div>

<style>
  .primary-view-tabs {
    display: flex;
    align-items: stretch;
    width: 100%;
    background: color-mix(in srgb, var(--color-secondary, #64748b) 12%, transparent);
    border-radius: 8px;
    padding: 3px;
    gap: 3px;
    box-sizing: border-box;
    min-width: 0;
  }

  :global(html[data-theme="dark"]) .primary-view-tabs,
  :global(html.dark) .primary-view-tabs {
    background: rgba(255, 255, 255, 0.08);
  }

  .primary-view-tabs.sidebar {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .primary-view-tabs.sidebar :global(.primary-view-main) {
    display: contents;
  }

  :global(.primary-view-main) {
    position: relative;
    display: flex;
    align-items: stretch;
    flex: 1 1 auto;
    min-width: 0;
    gap: 3px;
    isolation: isolate;
  }

  :global(.primary-view-tab),
  :global(button.primary-view-tab) {
    position: relative;
    z-index: 1;
    flex: 1 1 0;
    min-width: 0;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.35rem;
    height: 32px;
    padding: 0 0.55rem;
    border-radius: 6px;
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

  .primary-view-tabs.sidebar :global(.primary-view-tab),
  .primary-view-tabs.sidebar :global(button.primary-view-tab) {
    height: 36px;
    justify-content: flex-start;
    padding: 0 0.55rem;
  }

  .primary-view-tabs.sidebar .primary-view-label {
    overflow: visible;
    text-overflow: unset;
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
  :global(.primary-view-tab[data-view="more"]) {
    --pv-accent: #475569;
  }

  :global(.primary-view-tab svg) {
    flex-shrink: 0;
    width: 22px;
    height: 22px;
    padding: 3px;
    box-sizing: border-box;
    border-radius: 7px;
    background: var(--pv-soft);
    color: var(--pv-accent);
  }

  .primary-view-label {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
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
    background: linear-gradient(180deg, var(--color-surface, #ffffff), var(--pv-active-bg));
    color: var(--pv-accent);
    box-shadow:
      inset 0 0 0 1px color-mix(in srgb, var(--pv-accent) 32%, transparent),
      0 2px 9px color-mix(in srgb, var(--pv-accent) 24%, transparent);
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
    width: min(22.5rem, calc(100vw - 1.5rem));
    padding: 0.7rem;
    border-radius: 14px;
    border: 1px solid var(--color-border, #e2e8f0);
    background: var(--color-surface, #fff);
    color: var(--color-primary, #0f172a);
    box-shadow: var(--shadow-modal, 0 16px 40px rgba(15, 23, 42, 0.16));
    display: flex;
    flex-direction: column;
    gap: 0.55rem;
    transform-origin: var(--transform-origin);
  }

  :global(.primary-view-more-title) {
    margin: 0;
    font-size: 0.78rem;
    font-weight: 700;
  }

  .primary-view-more-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 0.4rem;
  }

  :global(.primary-view-more-item) {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 0.35rem;
    min-height: 4.6rem;
    padding: 0.55rem 0.35rem;
    border: 1px solid color-mix(in srgb, var(--color-border, #e2e8f0) 90%, transparent);
    border-radius: 12px;
    background: color-mix(in srgb, var(--pv-accent, #0284c7) 6%, var(--color-surface, #fff));
    color: var(--color-primary, #0f172a);
    font: inherit;
    font-size: 0.72rem;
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

  :global(.primary-view-more-item svg) {
    width: 28px;
    height: 28px;
    padding: 5px;
    box-sizing: border-box;
    border-radius: 9px;
    background: var(--pv-soft);
    color: var(--pv-accent);
  }

  .primary-view-more-item-label {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    max-width: 100%;
    text-align: center;
    line-height: 1.2;
  }

  :global(.primary-view-more-item:hover) {
    background: var(--pv-soft);
    border-color: color-mix(in srgb, var(--pv-accent) 35%, transparent);
  }

  :global(.primary-view-more-item[aria-current="page"]) {
    background: linear-gradient(180deg, var(--color-surface, #ffffff), color-mix(in srgb, var(--pv-accent) 16%, var(--color-surface, #fff)));
    border-color: color-mix(in srgb, var(--pv-accent) 45%, transparent);
    color: var(--pv-accent);
    box-shadow: 0 2px 8px color-mix(in srgb, var(--pv-accent) 18%, transparent);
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

  @media (max-width: 679px) {
    .primary-view-more-grid {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }
  }
</style>
