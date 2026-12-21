<script lang="ts">
  import { onDestroy, onMount } from "svelte"
  import type { MemoItem } from "../lib/models/memos"
  import { createLinkHoverController, type LinkHoverTarget } from "../lib/notes/linkPreview"
  import type { TaskDropPosition } from "../lib/notes/taskList"
  import { attachTaskReorder } from "../lib/notes/taskReorder"
  import { toast } from "../lib/toast"
  import { closeDialogSmoothly, copyToClipboard, wireDialogDismiss } from "../lib/ui/overlay"
  import LinkHoverCard from "./LinkHoverCard.svelte"
  import VirtualWindow from "./VirtualWindow.svelte"

  interface Props {
    open: boolean
    memos: MemoItem[]
    copiedNoteId: string | null
    copiedContentNoteId?: string | null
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
    onCopyNote?: (memo: MemoItem) => void | Promise<unknown>
    onContentClick: (e: MouseEvent, memo: MemoItem) => void
    onReorderTask?: (
      memo: MemoItem,
      fromIndex: number,
      targetIndex: number,
      position: TaskDropPosition,
    ) => Promise<void> | void
    onLoadMore?: () => void
  }

  const {
    open,
    memos,
    copiedNoteId,
    copiedContentNoteId = null,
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
    onCopyNote,
    onContentClick,
    onReorderTask,
    onLoadMore,
  }: Props = $props()

  let dialogEl = $state<HTMLDialogElement | null>(null)
  let localCopiedId = $state<string | null>(null)
  let localCopyTimer: ReturnType<typeof setTimeout> | undefined
  let linkHoverTarget = $state<LinkHoverTarget | null>(null)

  const linkHoverController = createLinkHoverController({
    isDisabled: () => !open,
    onChange: (target) => {
      linkHoverTarget = target
    },
  })

  const pinnedTaskReorderAttachment = attachTaskReorder({
    enabled: () => Boolean(onReorderTask),
    onReorder: (fromIndex, targetIndex, position, container) => {
      const memoId = container.dataset.memoId
      if (!memoId || !onReorderTask) return
      const targetMemo = memos.find((m) => m.id === memoId)
      if (targetMemo) {
        return onReorderTask(targetMemo, fromIndex, targetIndex, position)
      }
    },
  })

  async function handleCopyNote(memo: MemoItem) {
    if (onCopyNote) {
      await onCopyNote(memo)
      return
    }
    const ok = await copyToClipboard(memo.content)
    if (ok) {
      localCopiedId = memo.id
      toast.success("Copied note content!")
      if (localCopyTimer) clearTimeout(localCopyTimer)
      localCopyTimer = setTimeout(() => {
        localCopiedId = null
        localCopyTimer = undefined
      }, 2000)
    } else {
      toast.error("Failed to copy note")
    }
  }

  onDestroy(() => {
    if (localCopyTimer) clearTimeout(localCopyTimer)
  })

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
    linkHoverController.dismiss()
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

    <div class="pinned-sheet-body" {@attach linkHoverController.attachContainer}>
      <VirtualWindow
        items={memos}
        getKey={(memo) => memo.id}
        layout="list"
        estimateSize={180}
        gap={12}
      >
        {#snippet item(memo)}
        {@const isContentCopied =
          copiedContentNoteId === memo.id || localCopiedId === memo.id}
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
              <button
                type="button"
                class={["pinned-card-btn", { "is-copied": isContentCopied }]}
                title={isContentCopied ? "Note copied to clipboard!" : "Copy note"}
                aria-label={isContentCopied ? "Note copied" : "Copy note"}
                onclick={() => void handleCopyNote(memo)}
              >
                {#if isContentCopied}
                  <span aria-hidden="true">✓</span>
                {:else}
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
                    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
                  </svg>
                {/if}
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
            data-memo-id={memo.id}
            {@attach pinnedTaskReorderAttachment}
            onclick={(e) => onContentClick(e, memo)}
          >
            {@html renderMemoHtml(memo.content)}
          </div>
        </article>
        {/snippet}
      </VirtualWindow>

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

  <LinkHoverCard
    target={linkHoverTarget}
    onPointerEnter={() => linkHoverController.handleCardEnter()}
    onPointerLeave={() => linkHoverController.handleCardLeave()}
    onDismiss={() => linkHoverController.dismiss()}
  />
</dialog>

<style>
  .pinned-sheet-dialog {
    position: fixed;
    inset: 0;
    margin: 0;
    padding: 0;
    width: 100vw;
    max-width: 100vw;
    height: 100dvh;
    max-height: 100dvh;
    border: none;
    border-radius: 0;
    background: var(--color-surface, #ffffff);
    color: var(--color-primary, #0f172a);
    box-shadow: none;
    overflow: hidden;

    opacity: 0;
    transition-property: opacity, transform, display, overlay;
    transition-duration: 300ms;
    transition-timing-function: var(--ease-drawer);
    transition-behavior: allow-discrete;
  }

  dialog.pinned-sheet-dialog:modal {
    overscroll-behavior: contain;
  }

  @media (prefers-reduced-motion: no-preference) {
    .pinned-sheet-dialog {
      transform: translateY(100%);
    }
  }

  :is(.pinned-sheet-dialog[open]):where(:not([data-closing])) {
    opacity: 1;
    transform: translateY(0);

    @starting-style {
      opacity: 0;
      @media (prefers-reduced-motion: no-preference) {
        transform: translateY(100%);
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
    transition-duration: 240ms;
    transition-timing-function: var(--ease-out);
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
      transition-duration: 120ms;
      transform: none;
    }
  }

  :global(html[data-theme="dark"]) .pinned-sheet-dialog,
  :global(html.dark) .pinned-sheet-dialog {
    background: #18181b;
    color: #f8fafc;
  }

  .pinned-sheet-panel {
    display: flex;
    flex-direction: column;
    height: 100%;
    min-height: 0;
  }

  .pinned-sheet-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    padding: calc(0.65rem + env(safe-area-inset-top, 0px)) 0.9rem 0.65rem;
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
    background: var(--color-accent-amber-soft);
    color: var(--color-accent-amber);
  }

  :global(html[data-theme="dark"]) .pinned-sheet-count,
  :global(html.dark) .pinned-sheet-count {
    background: var(--color-accent-amber-soft);
    color: var(--color-accent-amber);
  }

  .pinned-sheet-close,
  button.pinned-sheet-close {
    width: 34px !important;
    height: 34px !important;
    padding: 0 !important;
    display: inline-flex !important;
    align-items: center !important;
    justify-content: center !important;
    border-radius: 8px !important;
    border: 1px solid var(--color-border, #cbd5e1) !important;
    background: transparent !important;
    color: var(--color-secondary, #64748b) !important;
    font-size: 0.9rem !important;
    cursor: pointer !important;
    touch-action: manipulation;
    user-select: none;
    -webkit-user-select: none;
  }

  .pinned-sheet-close:active,
  button.pinned-sheet-close:active {
    transform: scale(0.96) !important;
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
    padding: 0.75rem 0.85rem calc(1rem + env(safe-area-inset-bottom, 0px));
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
  }

  .pinned-sheet-card {
    background: var(--color-accent-amber-soft);
    border: 2px solid color-mix(in oklab, var(--color-accent-amber) 55%, transparent);
    border-radius: 12px;
    padding: 0.75rem 0.85rem 0.85rem;
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
  }

  :global(html[data-theme="dark"]) .pinned-sheet-card,
  :global(html.dark) .pinned-sheet-card {
    background: var(--color-accent-amber-soft);
    border-color: color-mix(in oklab, var(--color-accent-amber) 60%, transparent);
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
    background: var(--color-tertiary-soft);
    color: var(--color-tertiary);
    padding: 0.08rem 0.42rem;
    border-radius: 4px;
    font-weight: 600;
    font-size: 0.72rem;
  }

  :global(html[data-theme="dark"]) .pinned-card-space,
  :global(html.dark) .pinned-card-space {
    background: var(--color-tertiary-soft);
    color: var(--color-tertiary);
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
    color: var(--color-secondary, #475569) !important;
    font-size: 0.78rem !important;
    line-height: 1 !important;
    cursor: pointer !important;
    touch-action: manipulation;
    user-select: none;
    -webkit-user-select: none;
  }

  .pinned-card-btn.is-pinned {
    border-color: rgba(2, 132, 199, 0.45) !important;
    background: rgba(2, 132, 199, 0.12) !important;
  }

  :global(html[data-theme="dark"]) .pinned-card-btn,
  :global(html.dark) .pinned-card-btn {
    background: rgba(255, 255, 255, 0.05) !important;
    border-color: rgba(255, 255, 255, 0.12) !important;
    color: #cbd5e1 !important;
  }

  :global(html[data-theme="dark"]) .pinned-card-btn.is-pinned,
  :global(html.dark) .pinned-card-btn.is-pinned {
    background: rgba(56, 189, 248, 0.16) !important;
    border-color: rgba(56, 189, 248, 0.45) !important;
  }

  .pinned-card-btn.is-danger:active {
    background: rgba(220, 38, 38, 0.14) !important;
  }

  .pinned-card-btn.is-copied,
  button.pinned-card-btn.is-copied {
    border-color: #10b981 !important;
    background: rgba(16, 185, 129, 0.14) !important;
    color: #059669 !important;
    font-weight: 700 !important;
  }

  :global(html[data-theme="dark"]) .pinned-card-btn.is-copied,
  :global(html.dark) .pinned-card-btn.is-copied {
    border-color: rgba(52, 211, 153, 0.5) !important;
    background: rgba(16, 185, 129, 0.2) !important;
    color: #6ee7b7 !important;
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
    touch-action: manipulation;
    user-select: none;
    -webkit-user-select: none;
  }

  .pinned-load-more-btn:disabled {
    opacity: 0.6;
    cursor: default !important;
  }
</style>
