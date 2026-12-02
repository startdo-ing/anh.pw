<script lang="ts">
  import { onMount } from "svelte"
  import type { MemoItem } from "../lib/models/memos"
  import { closeDialogSmoothly, wireDialogDismiss } from "../lib/ui/overlay"

  interface Props {
    open: boolean
    memos: MemoItem[]
    copiedNoteId: string | null
    hasMorePinned?: boolean
    isLoadingMore?: boolean
    renderMemoHtml: (content: string) => string
    formatRelativeDate: (isoStr: string | Date) => string
    onClose: () => void
    onTogglePin: (memo: MemoItem) => void
    onView?: (memo: MemoItem) => void
    onEdit: (memo: MemoItem) => void
    onDelete: (id: string) => void
    onCopyLink: (id: string) => void
    onContentClick: (e: MouseEvent, memo: MemoItem) => void
    onLoadMore?: () => void
  }

  const {
    open,
    memos,
    copiedNoteId,
    hasMorePinned = false,
    isLoadingMore = false,
    renderMemoHtml,
    formatRelativeDate,
    onClose,
    onTogglePin,
    onView,
    onEdit,
    onDelete,
    onCopyLink,
    onContentClick,
    onLoadMore,
  }: Props = $props()

  let dialogEl = $state<HTMLDialogElement | null>(null)

  $effect(() => {
    const el = dialogEl
    if (!el) return
    if (open && !el.open) {
      el.showModal()
    } else if (!open && el.open) {
      void closeDialogSmoothly(el)
    }
  })

  onMount(() => {
    if (!dialogEl) return
    return wireDialogDismiss(dialogEl, () => {
      onClose()
    })
  })

  function requestClose() {
    if (dialogEl?.open) {
      void closeDialogSmoothly(dialogEl)
    } else {
      onClose()
    }
  }

  function handleView(memo: MemoItem) {
    requestClose()
    onView?.(memo)
  }

  function handleEdit(memo: MemoItem) {
    requestClose()
    onEdit(memo)
  }
</script>

<dialog
  bind:this={dialogEl}
  closedby="any"
  class="pinned-sheet-dialog"
  aria-labelledby="pinned-sheet-title"
>
  <div class="pinned-sheet-panel">
    <div class="pinned-sheet-grabber" aria-hidden="true"></div>

    <header class="pinned-sheet-header">
      <div class="pinned-sheet-title-group">
        <span class="pinned-sheet-icon" aria-hidden="true">📌</span>
        <h1 id="pinned-sheet-title" class="pinned-sheet-title">Pinned notes</h1>
        <span class="pinned-sheet-count">{memos.length}{hasMorePinned ? "+" : ""}</span>
      </div>

      <button
        type="button"
        class="pinned-sheet-close"
        aria-label="Close pinned notes"
        title="Close"
        onclick={requestClose}
      >
        ✕
      </button>
    </header>

    <div class="pinned-sheet-body">
      {#each memos as memo (memo.id)}
        <article class="pinned-sheet-card">
          <div class="pinned-card-header">
            <div class="pinned-card-meta">
              <span class="pinned-card-time">{formatRelativeDate(memo.createdAt)}</span>
              {#if memo.space}
                <span class="pinned-card-space">{memo.space}</span>
              {/if}
              {#if memo.visibility === "public" || memo.visibility === "protected"}
                {@const isPub = memo.visibility === "public"}
                <div class="pinned-link-group">
                  <button
                    type="button"
                    class={[
                      "pinned-vis-pill",
                      {
                        "is-public": isPub,
                        "is-protected": !isPub,
                        copied: copiedNoteId === memo.id,
                      },
                    ]}
                    title={copiedNoteId === memo.id
                      ? "Link copied to clipboard!"
                      : `Copy ${isPub ? "public" : "protected"} link`}
                    aria-label={`Copy ${isPub ? "public" : "protected"} link`}
                    onclick={() => onCopyLink(memo.id)}
                  >
                    <span aria-hidden="true">{isPub ? "🌐" : "🛡️"}</span>
                    <span>{isPub ? "Public" : "Protected"}</span>
                    <span aria-hidden="true">{copiedNoteId === memo.id ? "✓" : "🔗"}</span>
                  </button>
                  <a
                    href="/notes/{memo.id}"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="pinned-open-link"
                    title="Open note in new tab"
                    aria-label="Open note in new tab"
                  >
                    ↗
                  </a>
                </div>
              {/if}
            </div>

            <div class="pinned-card-actions">
              <button
                type="button"
                class="pinned-card-btn is-pinned"
                title="Unpin note"
                aria-label="Unpin note"
                onclick={() => onTogglePin(memo)}
              >
                📌
              </button>
              {#if onView}
                <button
                  type="button"
                  class="pinned-card-btn"
                  title="Open note in right drawer"
                  aria-label="Open note in right drawer"
                  onclick={() => handleView(memo)}
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <polyline points="15 3 21 3 21 9"></polyline>
                    <polyline points="9 21 3 21 3 15"></polyline>
                    <line x1="21" y1="3" x2="14" y2="10"></line>
                    <line x1="3" y1="21" x2="10" y2="14"></line>
                  </svg>
                </button>
              {/if}
              <button
                type="button"
                class="pinned-card-btn"
                title="Edit note"
                aria-label="Edit note"
                onclick={() => handleEdit(memo)}
              >
                ✏️
              </button>
              <button
                type="button"
                class="pinned-card-btn is-danger"
                title="Delete note"
                aria-label="Delete note"
                onclick={() => onDelete(memo.id)}
              >
                🗑️
              </button>
            </div>
          </div>

          <!-- svelte-ignore a11y_click_events_have_key_events -->
          <!-- svelte-ignore a11y_no_static_element_interactions -->
          <div
            class="memo-html-content pinned-card-content"
            onclick={(e) => onContentClick(e, memo)}
          >
            {@html renderMemoHtml(memo.content)}
          </div>
        </article>
      {/each}

      {#if hasMorePinned && onLoadMore}
        <button
          type="button"
          class="pinned-load-more-btn"
          disabled={isLoadingMore}
          onclick={onLoadMore}
        >
          {isLoadingMore ? "Loading more pinned notes..." : "Load more pinned notes"}
        </button>
      {/if}
    </div>
  </div>
</dialog>

<style>
  .pinned-sheet-dialog {
    position: fixed;
    inset: auto 0 0 0;
    margin: auto 0 0 0;
    padding: 0;
    width: 100vw;
    max-width: 100vw;
    max-height: 84dvh;
    border: none;
    border-top: 1px solid var(--color-border, #e2e8f0);
    border-radius: 18px 18px 0 0;
    background: var(--color-surface, #ffffff);
    color: var(--color-primary, #0f172a);
    box-shadow: 0 -12px 36px rgba(15, 23, 42, 0.2);
    overflow: hidden;

    opacity: 0;
    transition-property: opacity, transform, display, overlay;
    transition-duration: 0.22s;
    transition-timing-function: cubic-bezier(0.22, 1, 0.36, 1);
    transition-behavior: allow-discrete;
  }

  dialog.pinned-sheet-dialog:modal {
    overscroll-behavior: contain;
  }

  @media (prefers-reduced-motion: no-preference) {
    .pinned-sheet-dialog {
      transform: translateY(28px);
    }
  }

  :is(.pinned-sheet-dialog[open]):where(:not([data-closing])) {
    opacity: 1;
    transform: translateY(0);

    @starting-style {
      opacity: 0;
      @media (prefers-reduced-motion: no-preference) {
        transform: translateY(28px);
      }
    }
  }

  .pinned-sheet-dialog::backdrop {
    background: rgba(15, 23, 42, 0.42);
    backdrop-filter: blur(2px);
    overflow: hidden;
    overscroll-behavior: contain;
    opacity: 0;
    transition-property: opacity, display, overlay;
    transition-duration: 0.22s;
    transition-timing-function: ease;
    transition-behavior: allow-discrete;
  }

  :is(.pinned-sheet-dialog[open]):where(:not([data-closing]))::backdrop {
    opacity: 1;
    @starting-style {
      opacity: 0;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .pinned-sheet-dialog,
    .pinned-sheet-dialog::backdrop {
      transition-duration: 0.05s;
      transform: none;
    }
  }

  :global(html[data-theme="dark"]) .pinned-sheet-dialog,
  :global(html.dark) .pinned-sheet-dialog {
    background: #18181b;
    color: #f8fafc;
    border-top-color: rgba(255, 255, 255, 0.12);
    box-shadow: 0 -16px 40px rgba(0, 0, 0, 0.55);
  }

  .pinned-sheet-panel {
    display: flex;
    flex-direction: column;
    max-height: 84dvh;
    min-height: 0;
  }

  .pinned-sheet-grabber {
    width: 36px;
    height: 4px;
    border-radius: 9999px;
    background: color-mix(in srgb, var(--color-secondary, #64748b) 32%, transparent);
    margin: 0.55rem auto 0.2rem;
    flex-shrink: 0;
  }

  .pinned-sheet-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    padding: 0.45rem 0.9rem 0.7rem;
    border-bottom: 1px solid var(--color-border, #e2e8f0);
    flex-shrink: 0;
  }

  :global(html[data-theme="dark"]) .pinned-sheet-header,
  :global(html.dark) .pinned-sheet-header {
    border-bottom-color: rgba(255, 255, 255, 0.09);
  }

  .pinned-sheet-title-group {
    display: inline-flex;
    align-items: center;
    gap: 0.45rem;
    min-width: 0;
  }

  .pinned-sheet-icon {
    font-size: 0.95rem;
    line-height: 1;
  }

  .pinned-sheet-title {
    margin: 0;
    font-size: 0.96rem;
    font-weight: 700;
    line-height: 1.25;
  }

  .pinned-sheet-count {
    font-size: 0.74rem;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    padding: 0.1rem 0.48rem;
    border-radius: 9999px;
    background: color-mix(in srgb, #0284c7 14%, transparent);
    color: #0369a1;
  }

  :global(html[data-theme="dark"]) .pinned-sheet-count,
  :global(html.dark) .pinned-sheet-count {
    background: rgba(56, 189, 248, 0.16);
    color: #7dd3fc;
  }

  .pinned-sheet-close,
  button.pinned-sheet-close {
    width: 30px !important;
    height: 30px !important;
    padding: 0 !important;
    display: inline-flex !important;
    align-items: center !important;
    justify-content: center !important;
    border-radius: 8px !important;
    border: 1px solid var(--color-border, #cbd5e1) !important;
    background: transparent !important;
    color: var(--color-secondary, #64748b) !important;
    font-size: 0.85rem !important;
    cursor: pointer !important;
    touch-action: manipulation;
  }

  :global(html[data-theme="dark"]) .pinned-sheet-close,
  :global(html.dark) .pinned-sheet-close {
    border-color: rgba(255, 255, 255, 0.14) !important;
    color: #94a3b8 !important;
  }

  .pinned-sheet-body {
    flex: 1 1 auto;
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: 0.75rem 0.85rem max(1.1rem, env(safe-area-inset-bottom, 0px));
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
  }

  .pinned-sheet-card {
    background: color-mix(in srgb, #0284c7 3.5%, var(--color-surface, #ffffff));
    border: 1px solid var(--color-border, #e2e8f0);
    border-left: 3.5px solid #0284c7;
    border-radius: 12px;
    padding: 0.75rem 0.85rem 0.85rem;
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
  }

  :global(html[data-theme="dark"]) .pinned-sheet-card,
  :global(html.dark) .pinned-sheet-card {
    background: rgba(2, 132, 199, 0.08);
    border-color: rgba(255, 255, 255, 0.1);
    border-left-color: #38bdf8;
  }

  .pinned-card-header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 0.5rem;
  }

  .pinned-card-meta {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.35rem;
    min-width: 0;
    flex: 1 1 auto;
    font-size: 0.78rem;
    color: var(--color-secondary, #64748b);
  }

  :global(html[data-theme="dark"]) .pinned-card-meta,
  :global(html.dark) .pinned-card-meta {
    color: #94a3b8;
  }

  .pinned-card-space {
    background: #e0f2fe;
    color: #0369a1;
    padding: 0.08rem 0.42rem;
    border-radius: 4px;
    font-weight: 600;
    font-size: 0.72rem;
  }

  :global(html[data-theme="dark"]) .pinned-card-space,
  :global(html.dark) .pinned-card-space {
    background: rgba(14, 165, 233, 0.18);
    color: #7dd3fc;
  }

  .pinned-link-group {
    display: inline-flex;
    align-items: center;
    gap: 0.2rem;
  }

  .pinned-vis-pill,
  button.pinned-vis-pill {
    display: inline-flex !important;
    align-items: center !important;
    gap: 0.22rem !important;
    padding: 0.08rem 0.4rem !important;
    border-radius: 4px !important;
    font-size: 0.7rem !important;
    font-weight: 600 !important;
    border: 1px solid transparent !important;
    cursor: pointer !important;
    line-height: 1.25 !important;
  }

  .pinned-vis-pill.is-public {
    background: #ecfdf5 !important;
    color: #047857 !important;
    border-color: #a7f3d0 !important;
  }

  .pinned-vis-pill.is-protected {
    background: #fffbeb !important;
    color: #b45309 !important;
    border-color: #fde68a !important;
  }

  .pinned-vis-pill.copied {
    background: #10b981 !important;
    color: #ffffff !important;
    border-color: #059669 !important;
  }

  :global(html[data-theme="dark"]) .pinned-vis-pill.is-public,
  :global(html.dark) .pinned-vis-pill.is-public {
    background: rgba(6, 78, 59, 0.4) !important;
    color: #6ee7b7 !important;
    border-color: rgba(5, 150, 105, 0.45) !important;
  }

  :global(html[data-theme="dark"]) .pinned-vis-pill.is-protected,
  :global(html.dark) .pinned-vis-pill.is-protected {
    background: rgba(120, 53, 15, 0.4) !important;
    color: #fde68a !important;
    border-color: rgba(180, 83, 9, 0.45) !important;
  }

  .pinned-open-link {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 20px;
    height: 18px;
    border-radius: 4px;
    font-size: 0.74rem;
    text-decoration: none;
    color: var(--color-secondary, #64748b);
    border: 1px solid var(--color-border, #e2e8f0);
  }

  .pinned-card-actions {
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
    flex-shrink: 0;
  }

  .pinned-card-btn,
  button.pinned-card-btn {
    width: 28px !important;
    height: 26px !important;
    padding: 0 !important;
    display: inline-flex !important;
    align-items: center !important;
    justify-content: center !important;
    border-radius: 6px !important;
    border: 1px solid var(--color-border, #e2e8f0) !important;
    background: var(--color-surface, #ffffff) !important;
    font-size: 0.78rem !important;
    line-height: 1 !important;
    cursor: pointer !important;
    touch-action: manipulation;
  }

  .pinned-card-btn.is-pinned {
    border-color: rgba(2, 132, 199, 0.45) !important;
    background: rgba(2, 132, 199, 0.12) !important;
  }

  :global(html[data-theme="dark"]) .pinned-card-btn,
  :global(html.dark) .pinned-card-btn {
    background: rgba(255, 255, 255, 0.05) !important;
    border-color: rgba(255, 255, 255, 0.12) !important;
  }

  :global(html[data-theme="dark"]) .pinned-card-btn.is-pinned,
  :global(html.dark) .pinned-card-btn.is-pinned {
    background: rgba(56, 189, 248, 0.16) !important;
    border-color: rgba(56, 189, 248, 0.45) !important;
  }

  .pinned-card-btn.is-danger:active {
    background: rgba(220, 38, 38, 0.14) !important;
  }

  .pinned-card-content {
    font-size: 0.92rem;
    line-height: 1.55;
    word-break: break-word;
  }

  .pinned-load-more-btn,
  button.pinned-load-more-btn {
    align-self: center !important;
    padding: 0.45rem 0.9rem !important;
    border-radius: 9999px !important;
    border: 1px solid var(--color-border, #cbd5e1) !important;
    background: transparent !important;
    color: var(--color-secondary, #475569) !important;
    font-size: 0.8rem !important;
    font-weight: 600 !important;
    cursor: pointer !important;
  }

  .pinned-load-more-btn:disabled {
    opacity: 0.6;
    cursor: default !important;
  }
</style>
