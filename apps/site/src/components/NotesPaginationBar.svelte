<script lang="ts">
  import type { Pagination } from "../lib/dash/listParams"

  interface Props {
    pagination: Pagination
    isLoading?: boolean
    hasError?: boolean
    onPageChange: (page: number) => void
    onRetry?: () => void
  }

  const {
    pagination,
    isLoading = false,
    hasError = false,
    onPageChange,
    onRetry,
  }: Props = $props()

  function handleSelectPage(target: number) {
    if (isLoading) return
    onPageChange(target)
  }
</script>

<footer class="notes-pagination-bar" aria-busy={isLoading ? "true" : undefined}>
  <div class="notes-pagination-inner">
    <div class="notes-pagination-meta" role="status" aria-live="polite">
      {#if hasError}
        <span class="notes-pagination-error">Could not load this page.</span>
        {#if onRetry}
          <button
            type="button"
            class="notes-page-retry"
            disabled={isLoading}
            onclick={onRetry}
          >
            Retry
          </button>
        {/if}
      {:else if isLoading}
        <span class="notes-pagination-spinner" aria-hidden="true"></span>
        <span>Loading page {pagination.page}…</span>
      {:else if pagination.total === 0}
        <span>0 notes</span>
      {:else if pagination.pageCount === 1}
        <span>{pagination.total} {pagination.total === 1 ? "note" : "notes"}</span>
      {:else}
        <span class="notes-pagination-range">
          Showing <strong>{pagination.from}–{pagination.to}</strong> of
          <strong>{pagination.total}</strong> notes
        </span>
        <span class="notes-pagination-range-compact">
          {pagination.from}–{pagination.to} / {pagination.total}
        </span>
      {/if}
    </div>

    <nav class="notes-pagination-nav" aria-label="Notes pages">
      <button
        type="button"
        class="notes-page-btn notes-page-nav-btn"
        disabled={!pagination.hasPrev || isLoading}
        aria-label="Previous page"
        title="Previous page"
        onclick={() => handleSelectPage(pagination.page - 1)}
      >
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
          <polyline points="15 18 9 12 15 6"></polyline>
        </svg>
        <span class="notes-page-nav-label">Prev</span>
      </button>

      <div class="notes-page-numbers">
        {#each pagination.pages as entry, idx (entry === "gap" ? `gap-${idx}` : entry)}
          {#if entry === "gap"}
            <span class="notes-page-gap" aria-hidden="true">…</span>
          {:else}
            <button
              type="button"
              class="notes-page-btn notes-page-num-btn"
              class:active={entry === pagination.page}
              disabled={isLoading && entry !== pagination.page}
              aria-current={entry === pagination.page ? "page" : undefined}
              aria-label={`Page ${entry}`}
              onclick={() => handleSelectPage(entry)}
            >
              {entry}
            </button>
          {/if}
        {/each}
      </div>

      <span class="notes-page-mobile-indicator" aria-hidden="true">
        {pagination.page} / {pagination.pageCount}
      </span>

      <button
        type="button"
        class="notes-page-btn notes-page-nav-btn"
        disabled={!pagination.hasNext || isLoading}
        aria-label="Next page"
        title="Next page"
        onclick={() => handleSelectPage(pagination.page + 1)}
      >
        <span class="notes-page-nav-label">Next</span>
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
          <polyline points="9 18 15 12 9 6"></polyline>
        </svg>
      </button>
    </nav>
  </div>
</footer>

<style>
  .notes-pagination-bar {
    flex-shrink: 0;
    width: 100%;
    background: var(--color-surface, #ffffff);
    border-top: 1px solid var(--color-border, #e2e8f0);
    padding: 0.5rem 1rem max(0.5rem, env(safe-area-inset-bottom, 0px));
    box-sizing: border-box;
    z-index: 20;
  }

  :global(html[data-theme="dark"]) .notes-pagination-bar,
  :global(html.dark) .notes-pagination-bar {
    background: #18181b;
    border-top-color: rgba(255, 255, 255, 0.09);
  }

  .notes-pagination-inner {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    min-height: 32px;
  }

  .notes-pagination-meta {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    font-size: 0.8rem;
    color: var(--color-secondary, #655d53);
    font-variant-numeric: tabular-nums;
    min-width: 0;
    white-space: nowrap;
  }

  .notes-pagination-meta strong {
    font-weight: 600;
    color: var(--color-primary, #1c1917);
  }

  :global(html[data-theme="dark"]) .notes-pagination-meta,
  :global(html.dark) .notes-pagination-meta {
    color: #94a3b8;
  }

  :global(html[data-theme="dark"]) .notes-pagination-meta strong,
  :global(html.dark) .notes-pagination-meta strong {
    color: #f1f5f9;
  }

  .notes-pagination-range-compact {
    display: none;
  }

  .notes-pagination-error {
    color: var(--color-accent-rose, #be123c);
    font-weight: 500;
  }

  :global(html[data-theme="dark"]) .notes-pagination-error,
  :global(html.dark) .notes-pagination-error {
    color: #fda4af;
  }

  .notes-page-retry,
  button.notes-page-retry {
    display: inline-flex !important;
    align-items: center !important;
    justify-content: center !important;
    height: 26px !important;
    padding: 0 0.55rem !important;
    border-radius: 5px !important;
    border: 1px solid var(--color-border-strong, #cbd5e1) !important;
    background: var(--color-surface, #ffffff) !important;
    color: var(--color-primary, #1c1917) !important;
    font-size: 0.76rem !important;
    font-weight: 600 !important;
    cursor: pointer !important;
    transition: background-color 140ms var(--ease-out, ease), border-color 140ms var(--ease-out, ease) !important;
  }

  .notes-page-retry:hover:not(:disabled),
  button.notes-page-retry:hover:not(:disabled) {
    background: var(--color-surface-hover, #f0ebe1) !important;
  }

  :global(html[data-theme="dark"]) .notes-page-retry,
  :global(html[data-theme="dark"]) button.notes-page-retry,
  :global(html.dark) .notes-page-retry,
  :global(html.dark) button.notes-page-retry {
    background: rgba(255, 255, 255, 0.06) !important;
    border-color: rgba(255, 255, 255, 0.16) !important;
    color: #f1f5f9 !important;
  }

  .notes-pagination-spinner {
    width: 13px;
    height: 13px;
    border: 2px solid color-mix(in srgb, var(--color-secondary, #655d53) 28%, transparent);
    border-top-color: var(--color-tertiary, #c84b31);
    border-radius: 9999px;
    animation: notesPageSpin 0.75s linear infinite;
    flex-shrink: 0;
  }

  @keyframes notesPageSpin {
    to {
      transform: rotate(360deg);
    }
  }

  .notes-pagination-nav {
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
    flex-shrink: 0;
  }

  .notes-page-numbers {
    display: inline-flex;
    align-items: center;
    gap: 0.2rem;
  }

  .notes-page-mobile-indicator {
    display: none;
    font-size: 0.8rem;
    font-weight: 600;
    color: var(--color-primary, #1c1917);
    font-variant-numeric: tabular-nums;
    padding: 0 0.4rem;
    white-space: nowrap;
  }

  :global(html[data-theme="dark"]) .notes-page-mobile-indicator,
  :global(html.dark) .notes-page-mobile-indicator {
    color: #f1f5f9;
  }

  .notes-page-gap {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 24px;
    height: 30px;
    font-size: 0.8rem;
    color: var(--color-secondary, #655d53);
    user-select: none;
  }

  :global(html[data-theme="dark"]) .notes-page-gap,
  :global(html.dark) .notes-page-gap {
    color: #94a3b8;
  }

  .notes-page-btn,
  button.notes-page-btn {
    display: inline-flex !important;
    align-items: center !important;
    justify-content: center !important;
    gap: 0.25rem !important;
    height: 30px !important;
    min-width: 30px !important;
    padding: 0 0.5rem !important;
    border-radius: 6px !important;
    border: 1px solid transparent !important;
    background: transparent !important;
    color: var(--color-secondary, #655d53) !important;
    font-size: 0.8rem !important;
    font-weight: 500 !important;
    font-variant-numeric: tabular-nums !important;
    line-height: 1 !important;
    cursor: pointer !important;
    user-select: none;
    -webkit-user-select: none;
    touch-action: manipulation;
    transition:
      background-color 140ms var(--ease-out, ease),
      border-color 140ms var(--ease-out, ease),
      color 140ms var(--ease-out, ease),
      transform 140ms var(--ease-out, ease) !important;
  }

  .notes-page-nav-btn,
  button.notes-page-nav-btn {
    border-color: var(--color-border, #e2e8f0) !important;
    background: var(--color-surface, #ffffff) !important;
    color: var(--color-primary, #1c1917) !important;
    padding: 0 0.6rem !important;
  }

  .notes-page-btn:hover:not(:disabled):not(.active),
  button.notes-page-btn:hover:not(:disabled):not(.active) {
    background: var(--color-surface-hover, #f0ebe1) !important;
    color: var(--color-primary, #1c1917) !important;
  }

  .notes-page-nav-btn:hover:not(:disabled),
  button.notes-page-nav-btn:hover:not(:disabled) {
    border-color: var(--color-border-strong, #cbd5e1) !important;
  }

  .notes-page-btn:active:not(:disabled),
  button.notes-page-btn:active:not(:disabled) {
    transform: scale(0.97) !important;
  }

  .notes-page-btn.active,
  button.notes-page-btn.active {
    background: var(--color-primary, #1c1917) !important;
    border-color: var(--color-primary, #1c1917) !important;
    color: var(--color-on-primary, #ffffff) !important;
    font-weight: 600 !important;
    cursor: default !important;
  }

  .notes-page-btn:disabled,
  button.notes-page-btn:disabled {
    opacity: 0.42 !important;
    cursor: not-allowed !important;
    transform: none !important;
  }

  .notes-page-btn:focus-visible,
  button.notes-page-btn:focus-visible {
    outline: 2px solid var(--color-tertiary, #c84b31) !important;
    outline-offset: 1px !important;
  }

  :global(html[data-theme="dark"]) .notes-page-btn,
  :global(html[data-theme="dark"]) button.notes-page-btn,
  :global(html.dark) .notes-page-btn,
  :global(html.dark) button.notes-page-btn {
    color: #94a3b8 !important;
  }

  :global(html[data-theme="dark"]) .notes-page-nav-btn,
  :global(html[data-theme="dark"]) button.notes-page-nav-btn,
  :global(html.dark) .notes-page-nav-btn,
  :global(html.dark) button.notes-page-nav-btn {
    background: rgba(255, 255, 255, 0.04) !important;
    border-color: rgba(255, 255, 255, 0.12) !important;
    color: #e2e8f0 !important;
  }

  :global(html[data-theme="dark"]) .notes-page-btn:hover:not(:disabled):not(.active),
  :global(html[data-theme="dark"]) button.notes-page-btn:hover:not(:disabled):not(.active),
  :global(html.dark) .notes-page-btn:hover:not(:disabled):not(.active),
  :global(html.dark) button.notes-page-btn:hover:not(:disabled):not(.active) {
    background: rgba(255, 255, 255, 0.08) !important;
    color: #f8fafc !important;
  }

  :global(html[data-theme="dark"]) .notes-page-btn.active,
  :global(html[data-theme="dark"]) button.notes-page-btn.active,
  :global(html.dark) .notes-page-btn.active,
  :global(html.dark) button.notes-page-btn.active {
    background: #f1f5f9 !important;
    border-color: #f1f5f9 !important;
    color: #0f172a !important;
  }

  @media (max-width: 679px) {
    .notes-pagination-bar {
      padding: 0.45rem 0.75rem max(0.45rem, env(safe-area-inset-bottom, 0px));
    }

    .notes-pagination-range {
      display: none;
    }

    .notes-pagination-range-compact {
      display: inline;
    }
  }

  @media (max-width: 519px) {
    .notes-page-numbers {
      display: none;
    }

    .notes-page-mobile-indicator {
      display: inline-flex;
      align-items: center;
    }

    .notes-page-nav-label {
      display: none;
    }

    .notes-page-nav-btn,
    button.notes-page-nav-btn {
      width: 34px !important;
      height: 32px !important;
      padding: 0 !important;
    }
  }
</style>
