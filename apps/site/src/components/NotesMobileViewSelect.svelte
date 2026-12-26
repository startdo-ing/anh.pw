<script lang="ts">
  import {
    Select,
    SelectContent,
    SelectItem,
    SelectItemIndicator,
    SelectLabel,
    SelectTrigger,
    SelectValue,
  } from "@ui-sdk/svelte/select"
  import type { Messages } from "../lib/i18n"
  import { isNotesModuleView } from "../lib/notes/modules"
  import { visibleNotesPrimaryViews } from "../lib/notes/primaryViews"
  import type { NotesPrimaryView } from "../lib/notes/urlState"
  import ModuleViewIcon from "./notes-modules/ModuleViewIcon.svelte"

  interface Props {
    activeView: NotesPrimaryView
    trashCount?: number
    inboxCount?: number
    hiddenViews?: readonly NotesPrimaryView[]
    labels: Record<NotesPrimaryView, string>
    titles: Record<NotesPrimaryView, string>
    messages: Messages
    onSelect: (view: NotesPrimaryView) => void | Promise<void>
  }

  const {
    activeView,
    trashCount = 0,
    inboxCount = 0,
    hiddenViews: disabledViews = [],
    labels,
    titles,
    messages,
    onSelect,
  }: Props = $props()

  // Keep the active view selectable even when switched off in settings; Assistant stays out of the list (FAB).
  const allViews = $derived(
    visibleNotesPrimaryViews(disabledViews.filter((view) => view !== activeView)),
  )

  const selectItems = $derived(
    allViews.map((view) => ({
      value: view,
      label: labels[view],
    })),
  )

  const selectedValue = $derived<NotesPrimaryView | null>(
    allViews.includes(activeView) ? activeView : null,
  )

  const listLabel = $derived(messages["notesView.listLabel"])
  const activeCount = $derived(viewCount(activeView))

  function viewCount(view: NotesPrimaryView): string {
    const count = view === "trash" ? trashCount : view === "inbox" ? inboxCount : 0
    return count > 99 ? "99+" : count > 0 ? String(count) : ""
  }

  function itemAriaLabel(view: NotesPrimaryView): string | undefined {
    if (view === "inbox" && inboxCount > 0) {
      return `${labels[view]}, ${messages["notesView.inbox.count"].replace("{count}", String(inboxCount))}`
    }
    return undefined
  }
</script>

{#snippet viewIcon(view: NotesPrimaryView)}
  {#if view === "timeline"}
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M4 19V5" />
      <path d="M8 19V5" />
      <path d="M12 19V5" />
      <path d="m16 6 4 13" />
    </svg>
  {:else if view === "journal"}
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a1 1 0 0 1 0-5H20" />
    </svg>
  {:else if view === "people"}
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
    </svg>
  {:else if view === "goals"}
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="10" />
      <circle cx="12" cy="12" r="6" />
      <circle cx="12" cy="12" r="2" />
    </svg>
  {:else if view === "tasks"}
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <rect x="3" y="5" width="6" height="6" rx="1" />
      <path d="m3 17 2 2 4-4" />
      <path d="M13 6h8" />
      <path d="M13 12h8" />
      <path d="M13 18h8" />
    </svg>
  {:else if view === "calendar"}
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <rect x="3" y="4" width="18" height="18" rx="2" />
      <line x1="16" y1="2" x2="16" y2="6" />
      <line x1="8" y1="2" x2="8" y2="6" />
      <line x1="3" y1="10" x2="21" y2="10" />
    </svg>
  {:else if view === "life"}
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <rect x="3" y="3" width="7" height="7" rx="1" />
      <rect x="14" y="3" width="7" height="7" rx="1" />
      <rect x="3" y="14" width="7" height="7" rx="1" />
      <rect x="14" y="14" width="7" height="7" rx="1" />
    </svg>
  {:else if view === "attachments"}
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48" />
    </svg>
  {:else if isNotesModuleView(view)}
    <ModuleViewIcon {view} size={15} />
  {:else}
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M3 6h18" />
      <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
      <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
    </svg>
  {/if}
{/snippet}

<div class="mobile-view-select">
  <Select
    items={selectItems}
    bind:value={
      () => selectedValue,
      (next) => {
        if (next) void onSelect(next as NotesPrimaryView)
      }
    }
  >
    <SelectLabel class="sr-only">{listLabel}</SelectLabel>
    <SelectTrigger
      class="mobile-view-select-trigger"
      data-view={activeView}
      title={titles[activeView]}
    >
      <SelectValue class="mobile-view-select-value">
        <span class="mobile-view-trigger-content">
          <span class="mobile-view-icon" aria-hidden="true">
            {@render viewIcon(activeView)}
          </span>
          <span class="mobile-view-trigger-label">{labels[activeView]}</span>
          {#if activeCount}
            <span class="mobile-view-count" data-count-for={activeView}>{activeCount}</span>
          {/if}
        </span>
      </SelectValue>
      <svg
        class="mobile-view-chevron"
        width="15"
        height="15"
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
      class="mobile-view-select-content"
      side="bottom"
      align="start"
      sideOffset={6}
      collisionPadding={12}
    >
      {#each allViews as view (view)}
        <SelectItem
          value={view}
          label={labels[view]}
          class="mobile-view-select-item"
          data-view={view}
          title={titles[view]}
          aria-label={itemAriaLabel(view)}
        >
          <span class="mobile-view-item-main">
            <span class="mobile-view-icon" aria-hidden="true">
              {@render viewIcon(view)}
            </span>
            <span class="mobile-view-item-label">{labels[view]}</span>
          </span>
          <span class="mobile-view-item-meta">
            {#if viewCount(view)}
              <span class="mobile-view-count" data-count-for={view}>{viewCount(view)}</span>
            {/if}
            <span class="mobile-view-check-slot" aria-hidden="true">
              <SelectItemIndicator class="mobile-view-check">
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2.4"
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

<style>
  .mobile-view-select {
    width: 100%;
  }

  :global(.mobile-view-select-trigger),
  :global(.mobile-view-select-item) {
    --pv-accent: #0284c7;
    --pv-soft: color-mix(in srgb, var(--pv-accent) 13%, transparent);
  }

  :global(.mobile-view-select-trigger[data-view="timeline"]),
  :global(.mobile-view-select-item[data-view="timeline"]) { --pv-accent: #2563eb; }
  :global(.mobile-view-select-trigger[data-view="journal"]),
  :global(.mobile-view-select-item[data-view="journal"]) { --pv-accent: #7c3aed; }
  :global(.mobile-view-select-trigger[data-view="people"]),
  :global(.mobile-view-select-item[data-view="people"]) { --pv-accent: #0f766e; }
  :global(.mobile-view-select-trigger[data-view="goals"]),
  :global(.mobile-view-select-item[data-view="goals"]) { --pv-accent: #b45309; }
  :global(.mobile-view-select-trigger[data-view="tasks"]),
  :global(.mobile-view-select-item[data-view="tasks"]) { --pv-accent: #15803d; }
  :global(.mobile-view-select-trigger[data-view="calendar"]),
  :global(.mobile-view-select-item[data-view="calendar"]) { --pv-accent: #0891b2; }
  :global(.mobile-view-select-trigger[data-view="life"]),
  :global(.mobile-view-select-item[data-view="life"]) { --pv-accent: #c2410c; }
  :global(.mobile-view-select-trigger[data-view="attachments"]),
  :global(.mobile-view-select-item[data-view="attachments"]) { --pv-accent: #4f46e5; }
  :global(.mobile-view-select-trigger[data-view="trash"]),
  :global(.mobile-view-select-item[data-view="trash"]) { --pv-accent: #9f1239; }
  :global(.mobile-view-select-trigger[data-view="assistant"]),
  :global(.mobile-view-select-item[data-view="assistant"]) { --pv-accent: #be185d; }
  :global(.mobile-view-select-trigger[data-view="inbox"]),
  :global(.mobile-view-select-item[data-view="inbox"]) { --pv-accent: #0369a1; }
  :global(.mobile-view-select-trigger[data-view="habits"]),
  :global(.mobile-view-select-item[data-view="habits"]) { --pv-accent: #4d7c0f; }
  :global(.mobile-view-select-trigger[data-view="money"]),
  :global(.mobile-view-select-item[data-view="money"]) { --pv-accent: #a16207; }

  :global(html[data-theme="dark"]) :global(.mobile-view-select-trigger[data-view="timeline"]),
  :global(html.dark) :global(.mobile-view-select-trigger[data-view="timeline"]),
  :global(html[data-theme="dark"]) :global(.mobile-view-select-item[data-view="timeline"]),
  :global(html.dark) :global(.mobile-view-select-item[data-view="timeline"]) { --pv-accent: #60a5fa; }
  :global(html[data-theme="dark"]) :global(.mobile-view-select-trigger[data-view="journal"]),
  :global(html.dark) :global(.mobile-view-select-trigger[data-view="journal"]),
  :global(html[data-theme="dark"]) :global(.mobile-view-select-item[data-view="journal"]),
  :global(html.dark) :global(.mobile-view-select-item[data-view="journal"]) { --pv-accent: #a78bfa; }
  :global(html[data-theme="dark"]) :global(.mobile-view-select-trigger[data-view="people"]),
  :global(html.dark) :global(.mobile-view-select-trigger[data-view="people"]),
  :global(html[data-theme="dark"]) :global(.mobile-view-select-item[data-view="people"]),
  :global(html.dark) :global(.mobile-view-select-item[data-view="people"]) { --pv-accent: #2dd4bf; }
  :global(html[data-theme="dark"]) :global(.mobile-view-select-trigger[data-view="goals"]),
  :global(html.dark) :global(.mobile-view-select-trigger[data-view="goals"]),
  :global(html[data-theme="dark"]) :global(.mobile-view-select-item[data-view="goals"]),
  :global(html.dark) :global(.mobile-view-select-item[data-view="goals"]) { --pv-accent: #fbbf24; }
  :global(html[data-theme="dark"]) :global(.mobile-view-select-trigger[data-view="tasks"]),
  :global(html.dark) :global(.mobile-view-select-trigger[data-view="tasks"]),
  :global(html[data-theme="dark"]) :global(.mobile-view-select-item[data-view="tasks"]),
  :global(html.dark) :global(.mobile-view-select-item[data-view="tasks"]) { --pv-accent: #4ade80; }
  :global(html[data-theme="dark"]) :global(.mobile-view-select-trigger[data-view="calendar"]),
  :global(html.dark) :global(.mobile-view-select-trigger[data-view="calendar"]),
  :global(html[data-theme="dark"]) :global(.mobile-view-select-item[data-view="calendar"]),
  :global(html.dark) :global(.mobile-view-select-item[data-view="calendar"]) { --pv-accent: #22d3ee; }
  :global(html[data-theme="dark"]) :global(.mobile-view-select-trigger[data-view="life"]),
  :global(html.dark) :global(.mobile-view-select-trigger[data-view="life"]),
  :global(html[data-theme="dark"]) :global(.mobile-view-select-item[data-view="life"]),
  :global(html.dark) :global(.mobile-view-select-item[data-view="life"]) { --pv-accent: #fb923c; }
  :global(html[data-theme="dark"]) :global(.mobile-view-select-trigger[data-view="attachments"]),
  :global(html.dark) :global(.mobile-view-select-trigger[data-view="attachments"]),
  :global(html[data-theme="dark"]) :global(.mobile-view-select-item[data-view="attachments"]),
  :global(html.dark) :global(.mobile-view-select-item[data-view="attachments"]) { --pv-accent: #818cf8; }
  :global(html[data-theme="dark"]) :global(.mobile-view-select-trigger[data-view="trash"]),
  :global(html.dark) :global(.mobile-view-select-trigger[data-view="trash"]),
  :global(html[data-theme="dark"]) :global(.mobile-view-select-item[data-view="trash"]),
  :global(html.dark) :global(.mobile-view-select-item[data-view="trash"]) { --pv-accent: #fb7185; }
  :global(html[data-theme="dark"]) :global(.mobile-view-select-trigger[data-view="assistant"]),
  :global(html.dark) :global(.mobile-view-select-trigger[data-view="assistant"]),
  :global(html[data-theme="dark"]) :global(.mobile-view-select-item[data-view="assistant"]),
  :global(html.dark) :global(.mobile-view-select-item[data-view="assistant"]) { --pv-accent: #f472b6; }
  :global(html[data-theme="dark"]) :global(.mobile-view-select-trigger[data-view="inbox"]),
  :global(html.dark) :global(.mobile-view-select-trigger[data-view="inbox"]),
  :global(html[data-theme="dark"]) :global(.mobile-view-select-item[data-view="inbox"]),
  :global(html.dark) :global(.mobile-view-select-item[data-view="inbox"]) { --pv-accent: #38bdf8; }
  :global(html[data-theme="dark"]) :global(.mobile-view-select-trigger[data-view="habits"]),
  :global(html.dark) :global(.mobile-view-select-trigger[data-view="habits"]),
  :global(html[data-theme="dark"]) :global(.mobile-view-select-item[data-view="habits"]),
  :global(html.dark) :global(.mobile-view-select-item[data-view="habits"]) { --pv-accent: #a3e635; }
  :global(html[data-theme="dark"]) :global(.mobile-view-select-trigger[data-view="money"]),
  :global(html.dark) :global(.mobile-view-select-trigger[data-view="money"]),
  :global(html[data-theme="dark"]) :global(.mobile-view-select-item[data-view="money"]),
  :global(html.dark) :global(.mobile-view-select-item[data-view="money"]) { --pv-accent: #facc15; }

  :global(.mobile-view-select-trigger) {
    width: 100%;
    min-width: 0;
    height: 40px;
    padding: 0 0.65rem 0 0.5rem;
    border-radius: 6px;
    border: 1px solid color-mix(in srgb, var(--pv-accent) 28%, var(--color-border, #cbd5e1));
    background: var(--color-surface, #ffffff);
    color: var(--color-primary, #1c1917);
    font: inherit;
    font-size: 0.88rem;
    font-weight: 650;
    line-height: 1.2;
    display: inline-flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    cursor: pointer;
    touch-action: manipulation;
    box-shadow: 0 1px 2px rgba(28, 25, 23, 0.06);
    transition: border-color 150ms ease, background-color 150ms ease, box-shadow 150ms ease;
  }

  :global(.mobile-view-select-trigger:hover),
  :global(.mobile-view-select-trigger[data-open]) {
    border-color: color-mix(in srgb, var(--pv-accent) 60%, var(--color-border-strong, #94a3b8));
    box-shadow: 0 2px 6px color-mix(in srgb, var(--pv-accent) 14%, transparent);
  }

  :global(.mobile-view-select-trigger:focus-visible) {
    outline: 2px solid var(--pv-accent);
    outline-offset: 2px;
  }

  :global(.mobile-view-select-value) {
    display: inline-flex;
    align-items: center;
    min-width: 0;
    flex: 1 1 auto;
    color: inherit;
  }

  .mobile-view-trigger-content {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    min-width: 0;
  }

  .mobile-view-trigger-label,
  .mobile-view-item-label {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .mobile-view-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    width: 24px;
    height: 24px;
    border-radius: 4px;
    background: var(--pv-soft);
    color: var(--pv-accent);
    transition: background-color 150ms ease, color 150ms ease;
  }

  :global(.mobile-view-select-trigger) .mobile-view-icon {
    background: var(--pv-accent);
    color: #ffffff;
  }

  .mobile-view-chevron {
    flex-shrink: 0;
    color: var(--color-secondary, #655d53);
    transition: transform 160ms ease;
  }

  :global(.mobile-view-select-trigger[data-open]) .mobile-view-chevron {
    transform: rotate(180deg);
  }

  :global(.mobile-view-select-content) {
    width: var(--anchor-width);
    min-width: var(--anchor-width, 200px);
    max-height: min(460px, var(--available-height, 460px));
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: 0.35rem;
    border-radius: 8px;
    border: 1px solid var(--color-border-strong, #cbd5e1);
    background: var(--color-surface, #ffffff);
    color: var(--color-primary, #1c1917);
    box-shadow: 0 14px 32px rgba(28, 25, 23, 0.18);
    display: flex;
    flex-direction: column;
    gap: 2px;
    box-sizing: border-box;
    transform-origin: var(--transform-origin);
    transition:
      opacity 150ms cubic-bezier(0.23, 1, 0.32, 1),
      transform 150ms cubic-bezier(0.23, 1, 0.32, 1);
  }

  :global(.mobile-view-select-content[data-starting-style]),
  :global(.mobile-view-select-content[data-ending-style]) {
    opacity: 0;
    transform: scale(0.97);
  }

  :global(.mobile-view-select-item) {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    min-height: 36px;
    padding: 0.35rem 0.5rem;
    border-radius: 5px;
    font-size: 0.85rem;
    font-weight: 600;
    line-height: 1.2;
    color: var(--color-primary, #1c1917);
    cursor: pointer;
    user-select: none;
    touch-action: manipulation;
  }

  :global(.mobile-view-select-item[data-highlighted]) {
    background: var(--color-surface-hover, #f0ebe1);
    outline: none;
  }

  :global(.mobile-view-select-item[data-selected]) {
    background: color-mix(in srgb, var(--pv-accent) 11%, var(--color-surface, #ffffff));
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--pv-accent) 30%, transparent);
    font-weight: 700;
  }

  :global(.mobile-view-select-item[data-selected]) .mobile-view-icon {
    background: var(--pv-accent);
    color: #ffffff;
  }

  .mobile-view-item-main {
    display: inline-flex;
    align-items: center;
    gap: 0.55rem;
    min-width: 0;
  }

  .mobile-view-item-meta {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    margin-inline-start: auto;
    flex-shrink: 0;
  }

  .mobile-view-count {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 1.15rem;
    height: 1.15rem;
    padding: 0 0.28rem;
    border-radius: 9999px;
    background: color-mix(in srgb, #9f1239 16%, transparent);
    color: #9f1239;
    font-size: 0.68rem;
    font-weight: 800;
    line-height: 1;
  }

  .mobile-view-check-slot {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 16px;
    height: 16px;
    flex-shrink: 0;
  }

  :global(.mobile-view-check) {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    color: var(--pv-accent);
  }

  :global(html[data-theme="dark"]) :global(.mobile-view-select-trigger),
  :global(html.dark) :global(.mobile-view-select-trigger) {
    background: #18181b;
    color: #f8fafc;
    border-color: color-mix(in srgb, var(--pv-accent) 36%, rgba(255, 255, 255, 0.14));
  }

  :global(html[data-theme="dark"]) :global(.mobile-view-select-trigger:hover),
  :global(html.dark) :global(.mobile-view-select-trigger:hover),
  :global(html[data-theme="dark"]) :global(.mobile-view-select-trigger[data-open]),
  :global(html.dark) :global(.mobile-view-select-trigger[data-open]) {
    border-color: color-mix(in srgb, var(--pv-accent) 65%, rgba(255, 255, 255, 0.2));
  }

  :global(html[data-theme="dark"]) :global(.mobile-view-select-trigger) .mobile-view-icon,
  :global(html.dark) :global(.mobile-view-select-trigger) .mobile-view-icon,
  :global(html[data-theme="dark"]) :global(.mobile-view-select-item[data-selected]) .mobile-view-icon,
  :global(html.dark) :global(.mobile-view-select-item[data-selected]) .mobile-view-icon {
    color: #111827;
  }

  :global(html[data-theme="dark"]) .mobile-view-chevron,
  :global(html.dark) .mobile-view-chevron {
    color: #a8a29e;
  }

  :global(html[data-theme="dark"]) :global(.mobile-view-select-content),
  :global(html.dark) :global(.mobile-view-select-content) {
    background: #1c1917;
    border-color: rgba(255, 255, 255, 0.14);
    color: #f8fafc;
    box-shadow: 0 16px 36px rgba(0, 0, 0, 0.45);
  }

  :global(html[data-theme="dark"]) :global(.mobile-view-select-item),
  :global(html.dark) :global(.mobile-view-select-item) {
    color: #f8fafc;
  }

  :global(html[data-theme="dark"]) :global(.mobile-view-select-item[data-highlighted]),
  :global(html.dark) :global(.mobile-view-select-item[data-highlighted]) {
    background: rgba(255, 255, 255, 0.08);
  }

  :global(html[data-theme="dark"]) :global(.mobile-view-select-item[data-selected]),
  :global(html.dark) :global(.mobile-view-select-item[data-selected]) {
    background: color-mix(in srgb, var(--pv-accent) 16%, #18181b);
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--pv-accent) 42%, transparent);
  }

  :global(html[data-theme="dark"]) .mobile-view-count,
  :global(html.dark) .mobile-view-count {
    background: color-mix(in srgb, #fb7185 20%, transparent);
    color: #fda4af;
  }

  @media (prefers-reduced-motion: reduce) {
    :global(.mobile-view-select-content) {
      transition: opacity 120ms ease;
    }

    :global(.mobile-view-select-content[data-starting-style]),
    :global(.mobile-view-select-content[data-ending-style]) {
      transform: none;
    }

    .mobile-view-chevron {
      transition: none;
    }
  }
</style>
