<script lang="ts">
  import type { MemoItem } from "../lib/models/memos"
  import { isTaskMemo } from "../lib/notes/metadata"
  import type { NotesViewMode } from "../lib/notes/urlState"
  import VirtualWindow from "./VirtualWindow.svelte"

  interface Props {
    memos: MemoItem[]
    isLoading: boolean
    isEmptying?: boolean
    columnCount?: number
    layoutMode?: NotesViewMode
    renderMemoHtml: (content: string) => string
    formatRelativeDate: (date: Date | string) => string
    onRestore: (memo: MemoItem) => Promise<void> | void
    onHardDelete: (memo: MemoItem) => Promise<void> | void
    onEmptyTrash: () => Promise<void> | void
    onContentClick?: (e: MouseEvent, memo: MemoItem) => void
  }

  const {
    memos,
    isLoading,
    isEmptying = false,
    columnCount = 1,
    layoutMode = "auto",
    renderMemoHtml,
    formatRelativeDate,
    onRestore,
    onHardDelete,
    onEmptyTrash,
    onContentClick,
  }: Props = $props()

  const effectiveColumnCount = $derived(Math.max(1, Math.min(4, Math.floor(columnCount))))

</script>

{#snippet trashCard(memo: MemoItem)}
  {@const isTask = isTaskMemo(memo)}
  <article class="trash-card">
    <div class="trash-card-meta">
      <div class="trash-card-badges">
        <span class="trash-type-badge" data-type={isTask ? "task" : "note"}>
          {isTask ? "☑️ Task" : "📝 Note"}
        </span>
        {#if memo.isPinned}
          <span class="trash-meta-badge">📌 Pinned</span>
        {/if}
        {#if memo.space}
          <span class="trash-meta-badge">📁 {memo.space}</span>
        {/if}
      </div>
      <span class="trash-deleted-at" title={memo.deletedAt ? new Date(memo.deletedAt).toLocaleString() : ""}>
        Deleted {formatRelativeDate(memo.deletedAt ?? memo.updatedAt)}
      </span>
    </div>

    <!-- svelte-ignore a11y_click_events_have_key_events -->
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div
      class="trash-card-content memo-html-content"
      onclick={(e) => onContentClick?.(e, memo)}
    >
      {@html renderMemoHtml(memo.content)}
    </div>

    <div class="trash-card-actions">
      <button
        type="button"
        class="trash-action-btn restore"
        onclick={() => void onRestore(memo)}
      >
        <span aria-hidden="true">↩️</span>
        <span>Restore</span>
      </button>
      <button
        type="button"
        class="trash-action-btn danger"
        onclick={() => void onHardDelete(memo)}
      >
        <span aria-hidden="true">🗑️</span>
        <span>Delete forever</span>
      </button>
    </div>
  </article>
{/snippet}

<div class="trash-view" data-layout={layoutMode}>
  <div class="trash-header">
    <div class="trash-header-info">
      <h2 class="trash-title">
        <span aria-hidden="true">🗑️</span>
        <span>Recycle Bin</span>
        {#if !isLoading || memos.length > 0}
          <span class="trash-count">{memos.length}</span>
        {/if}
      </h2>
      <p class="trash-subtitle">
        Deleted notes and tasks are moved here. Deleting an item again permanently removes it.
      </p>
    </div>

    {#if memos.length > 0}
      <button
        type="button"
        class="empty-trash-btn"
        disabled={isEmptying}
        onclick={() => void onEmptyTrash()}
      >
        {isEmptying ? "Emptying..." : "Empty Recycle Bin"}
      </button>
    {/if}
  </div>

  <div class="trash-body">
  {#if isLoading && memos.length === 0}
    <div class="trash-empty-state">Loading Recycle Bin...</div>
  {:else if memos.length === 0}
    <div class="trash-empty-state">
      <div class="trash-empty-icon" aria-hidden="true">🗑️</div>
      <div class="trash-empty-title">Recycle Bin is empty</div>
      <div class="trash-empty-desc">Notes and tasks you delete will appear here so you can restore or permanently delete them.</div>
    </div>
  {:else if effectiveColumnCount <= 1}
    <VirtualWindow
      items={memos}
      getKey={(memo) => memo.id}
      layout="list"
      estimateSize={220}
      gap={12}
      class="trash-list"
    >
      {#snippet item(memo)}
        {@render trashCard(memo)}
      {/snippet}
    </VirtualWindow>
  {:else}
    <VirtualWindow
      items={memos}
      getKey={(memo) => memo.id}
      layout="masonry"
      columnCount={effectiveColumnCount}
      estimateSize={220}
      gap={16}
      class="trash-masonry-grid"
      columnClass="trash-masonry-col"
    >
      {#snippet item(memo)}
        {@render trashCard(memo)}
      {/snippet}
    </VirtualWindow>
  {/if}
  </div>
</div>

<style>
  .trash-view {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 0;
    width: 100%;
    min-width: 0;
    min-height: 0;
    overflow: hidden;
  }

  .trash-body {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding: 1rem 1.25rem 3rem;
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    gap: 1rem;
  }

  .trash-header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 1rem;
    flex-wrap: wrap;
    flex-shrink: 0;
    padding: 0.85rem 1rem;
    border: none;
    border-bottom: 1px solid var(--color-border, #e2e8f0);
    border-radius: 0;
    background: var(--color-surface, #ffffff);
  }

  .trash-header-info {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    min-width: 0;
  }

  .trash-title {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    margin: 0;
    font-size: 1.05rem;
    font-weight: 700;
    color: var(--color-primary, #0f172a);
  }

  .trash-count {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 1.4rem;
    height: 1.4rem;
    padding: 0 0.4rem;
    border-radius: 999px;
    font-size: 0.75rem;
    font-weight: 600;
    background: color-mix(in srgb, var(--color-secondary, #64748b) 14%, transparent);
    color: var(--color-secondary, #475569);
  }

  .trash-subtitle {
    margin: 0;
    font-size: 0.82rem;
    color: var(--color-secondary, #64748b);
  }

  .empty-trash-btn {
    padding: 0.48rem 0.85rem;
    border: 1px solid #dc2626;
    border-radius: 8px;
    background: rgba(239, 68, 68, 0.08);
    color: #dc2626;
    font-size: 0.82rem;
    font-weight: 600;
    font-family: inherit;
    cursor: pointer;
    white-space: nowrap;
    transition: background-color 0.15s ease, color 0.15s ease;
  }

  .empty-trash-btn:hover:not(:disabled) {
    background: #dc2626;
    color: #ffffff;
  }

  .empty-trash-btn:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }

  .trash-empty-state {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    text-align: center;
    gap: 0.4rem;
    padding: 3rem 1.25rem;
    border: 1px dashed var(--color-border, #cbd5e1);
    border-radius: 12px;
    color: var(--color-secondary, #64748b);
  }

  .trash-empty-icon {
    font-size: 2rem;
    opacity: 0.7;
  }

  .trash-empty-title {
    font-size: 0.95rem;
    font-weight: 600;
    color: var(--color-primary, #0f172a);
  }

  .trash-empty-desc {
    font-size: 0.82rem;
    max-width: 28rem;
  }

  :global(.trash-list) {
    display: flex;
    flex-direction: column;
    gap: var(--notes-listing-gap, 0.75rem);
  }

  :global(.trash-masonry-grid) {
    display: flex;
    gap: var(--notes-listing-gap, 1rem);
    align-items: flex-start;
    width: 100%;
    min-width: 0;
  }

  :global(.trash-masonry-col) {
    display: flex;
    flex-direction: column;
    gap: var(--notes-listing-gap, 1rem);
    flex: 1 1 0%;
    min-width: 0;
  }

  @media (max-width: 679px) {
    :global(.trash-masonry-grid) {
      flex-direction: column;
    }

    :global(.trash-masonry-col) {
      width: 100%;
    }
  }

  .trash-card {
    display: flex;
    flex-direction: column;
    gap: 0.65rem;
    width: 100%;
    box-sizing: border-box;
    padding: 0.9rem 1rem 0;
    border: 1px solid var(--color-border, #e2e8f0);
    border-radius: 12px;
    background: var(--color-surface, #ffffff);
    overflow: hidden;
  }

  .trash-card-meta {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    flex-wrap: wrap;
    font-size: 0.75rem;
    color: var(--color-secondary, #64748b);
  }

  .trash-card-badges {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    flex-wrap: wrap;
  }

  .trash-type-badge,
  .trash-meta-badge {
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
    padding: 0.16rem 0.5rem;
    border-radius: 999px;
    font-weight: 600;
    background: color-mix(in srgb, var(--color-secondary, #64748b) 12%, transparent);
    color: var(--color-secondary, #475569);
  }

  .trash-type-badge[data-type="task"] {
    background: rgba(2, 132, 199, 0.12);
    color: #0284c7;
  }

  .trash-card-content {
    max-height: 14rem;
    overflow: hidden;
    font-size: 0.9rem;
    line-height: 1.55;
    color: var(--color-primary, #0f172a);
    mask-image: linear-gradient(to bottom, #000 78%, transparent 100%);
    -webkit-mask-image: linear-gradient(to bottom, #000 78%, transparent 100%);
  }

  .trash-card-actions {
    display: flex;
    align-items: stretch;
    margin: 0 -1rem;
    border-top: 1px solid var(--color-border, #e2e8f0);
  }

  .trash-action-btn {
    flex: 1 1 0;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.4rem;
    min-height: 38px;
    padding: 0.45rem 0.75rem;
    border: none;
    background: transparent;
    color: var(--color-secondary, #475569);
    font-size: 0.8rem;
    font-weight: 600;
    font-family: inherit;
    cursor: pointer;
    transition: background-color 0.14s ease, color 0.14s ease;
  }

  .trash-action-btn + .trash-action-btn {
    border-inline-start: 1px solid var(--color-border, #e2e8f0);
  }

  .trash-action-btn.restore:hover {
    background: rgba(2, 132, 199, 0.1);
    color: #0284c7;
  }

  .trash-action-btn.danger:hover {
    background: rgba(239, 68, 68, 0.12);
    color: #dc2626;
  }

  :global(html[data-theme="dark"]) .trash-header,
  :global(html.dark) .trash-header,
  :global(html[data-theme="dark"]) .trash-card,
  :global(html.dark) .trash-card {
    background: #1e293b;
    border-color: rgba(255, 255, 255, 0.1);
  }

  :global(html[data-theme="dark"]) .trash-card-actions,
  :global(html.dark) .trash-card-actions,
  :global(html[data-theme="dark"]) .trash-action-btn + .trash-action-btn,
  :global(html.dark) .trash-action-btn + .trash-action-btn {
    border-color: rgba(255, 255, 255, 0.1);
  }

  :global(html[data-theme="dark"]) .trash-action-btn,
  :global(html.dark) .trash-action-btn {
    color: #cbd5e1;
  }

  :global(html[data-theme="dark"]) .trash-action-btn.restore:hover,
  :global(html.dark) .trash-action-btn.restore:hover {
    background: rgba(56, 189, 248, 0.14);
    color: #38bdf8;
  }

  :global(html[data-theme="dark"]) .trash-action-btn.danger:hover,
  :global(html.dark) .trash-action-btn.danger:hover {
    background: rgba(239, 68, 68, 0.18);
    color: #f87171;
  }

  :global(html[data-theme="dark"]) .empty-trash-btn,
  :global(html.dark) .empty-trash-btn {
    border-color: rgba(248, 113, 113, 0.55);
    color: #f87171;
  }

  :global(html[data-theme="dark"]) .empty-trash-btn:hover:not(:disabled),
  :global(html.dark) .empty-trash-btn:hover:not(:disabled) {
    background: #dc2626;
    border-color: #dc2626;
    color: #ffffff;
  }
</style>
