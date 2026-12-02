<script lang="ts">
  import { onMount } from "svelte"
  import type { MemoItem } from "../lib/models/memos"
  import { closeDialogSmoothly, wireDialogDismiss } from "../lib/ui/overlay"

  interface Props {
    open: boolean
    loading: boolean
    error: string | null
    memo: MemoItem | null
    renderMemoHtml: (content: string) => string
    onClose: () => void
    onEdit: (memo: MemoItem) => void
    onTogglePin: (memo: MemoItem) => void
    onDelete?: (memo: MemoItem) => void | Promise<unknown>
    onContentClick?: (e: MouseEvent, memo: MemoItem) => void
    onSelectDate?: (dateStr: string) => void
  }

  const {
    open,
    loading,
    error,
    memo,
    renderMemoHtml,
    onClose,
    onEdit,
    onTogglePin,
    onDelete,
    onContentClick,
    onSelectDate,
  }: Props = $props()

  let dialogEl = $state<HTMLDialogElement | null>(null)
  let isDeleting = $state(false)

  async function handleDeleteClick(target: MemoItem) {
    if (!onDelete || isDeleting) return
    isDeleting = true
    try {
      await onDelete(target)
    } finally {
      isDeleting = false
    }
  }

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

  const formattedDateTime = $derived.by(() => {
    if (!memo) return ""
    const d = new Date(memo.createdAt)
    if (Number.isNaN(d.getTime())) return ""
    return d.toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
    })
  })

  const visibilityLabel = $derived.by(() => {
    if (!memo) return ""
    if (memo.visibility === "public") return "🌐 Public"
    if (memo.visibility === "protected") return "🛡️ Protected"
    return "🔒 Private"
  })

  const memoTags = $derived.by(() => {
    const meta = memo?.metadata as { tags?: string[] } | null | undefined
    return Array.isArray(meta?.tags) ? meta.tags : []
  })

  const memoLocalDate = $derived.by(() => {
    if (!memo) return ""
    const d = new Date(memo.createdAt)
    if (Number.isNaN(d.getTime())) return ""
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
  })
</script>

<dialog
  bind:this={dialogEl}
  closedby="any"
  class="note-right-drawer"
  aria-labelledby="note-drawer-title"
>
  <div class="note-drawer-panel">
    <header class="note-drawer-header">
      <div class="note-drawer-meta">
        <span id="note-drawer-title" class="note-drawer-date">
          {formattedDateTime || "Original Note"}
        </span>
        {#if memo}
          <span class="note-drawer-vis">{visibilityLabel}</span>
          {#if memo.isPinned}
            <span class="note-drawer-pin" title="Pinned note">📌 Pinned</span>
          {/if}
          {#if memo.space}
            <span class="note-drawer-space">📁 {memo.space}</span>
          {/if}
        {/if}
      </div>

      <div class="note-drawer-actions">
        {#if memo}
          <button
            type="button"
            class="note-drawer-icon-btn"
            class:active={memo.isPinned}
            title={memo.isPinned ? "Unpin note" : "Pin note"}
            aria-label={memo.isPinned ? "Unpin note" : "Pin note"}
            onclick={() => onTogglePin(memo)}
          >
            📌
          </button>
          <button
            type="button"
            class="note-drawer-btn"
            onclick={() => {
              const current = memo
              requestClose()
              onEdit(current)
            }}
          >
            ✏️ Edit
          </button>
          {#if onDelete}
            <button
              type="button"
              class="note-drawer-icon-btn danger"
              title="Delete note"
              aria-label="Delete note"
              disabled={isDeleting}
              onclick={() => void handleDeleteClick(memo)}
            >
              🗑️
            </button>
          {/if}
          <a
            href="/notes/{memo.id}"
            target="_blank"
            rel="noopener noreferrer"
            class="note-drawer-btn"
            title="Open standalone note page"
          >
            ↗
          </a>
        {/if}
        <button
          type="button"
          class="note-drawer-close"
          aria-label="Close note drawer"
          title="Close (Esc)"
          onclick={requestClose}
        >
          ✕
        </button>
      </div>
    </header>

    <div class="note-drawer-body">
      {#if loading}
        <div class="note-drawer-state">Loading original note…</div>
      {:else if error}
        <div class="note-drawer-state error">{error}</div>
      {:else if memo}
        <!-- svelte-ignore a11y_click_events_have_key_events -->
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <div
          class="memo-html-content note-drawer-content"
          onclick={(e) => onContentClick?.(e, memo)}
        >
          {@html renderMemoHtml(memo.content)}
        </div>

        {#if memoTags.length > 0}
          <div class="note-drawer-tags">
            {#each memoTags as tag (tag)}
              <span class="note-drawer-tag">#{tag}</span>
            {/each}
          </div>
        {/if}
      {/if}
    </div>

    {#if memo}
      <footer class="note-drawer-footer">
        <div class="note-drawer-footer-left">
          {#if onSelectDate && memoLocalDate}
            <button
              type="button"
              class="note-drawer-footer-btn"
              onclick={() => {
                const dateKey = memoLocalDate
                requestClose()
                onSelectDate(dateKey)
              }}
            >
              View day in Timeline ↗
            </button>
          {/if}
        </div>
        <button type="button" class="note-drawer-footer-btn primary" onclick={requestClose}>
          Done
        </button>
      </footer>
    {/if}
  </div>
</dialog>

<style>
  .note-right-drawer {
    margin: 0 0 0 auto;
    padding: 0;
    border: none;
    border-left: 1px solid var(--color-border, #e2e8f0);
    width: min(640px, 100vw);
    max-width: 100vw;
    height: 100dvh;
    max-height: 100dvh;
    background: var(--color-surface, #ffffff);
    color: var(--color-primary, #0f172a);
    box-shadow: -12px 0 36px rgba(15, 23, 42, 0.16);
    overflow: hidden;

    opacity: 0;
    transition-property: opacity, transform, display, overlay;
    transition-duration: 0.22s;
    transition-timing-function: cubic-bezier(0.22, 1, 0.36, 1);
    transition-behavior: allow-discrete;
  }

  @media (prefers-reduced-motion: no-preference) {
    .note-right-drawer {
      transform: translateX(24px);
    }
  }

  :is(.note-right-drawer[open]):where(:not([data-closing])) {
    opacity: 1;
    transform: translateX(0);

    @starting-style {
      opacity: 0;
      @media (prefers-reduced-motion: no-preference) {
        transform: translateX(24px);
      }
    }
  }

  .note-right-drawer::backdrop {
    background: rgba(15, 23, 42, 0.45);
    backdrop-filter: blur(2px);
    opacity: 0;
    transition-property: opacity, display, overlay;
    transition-duration: 0.22s;
    transition-timing-function: ease;
    transition-behavior: allow-discrete;
  }

  :is(.note-right-drawer[open]):where(:not([data-closing]))::backdrop {
    opacity: 1;
    @starting-style {
      opacity: 0;
    }
  }

  :global(html[data-theme="dark"]) .note-right-drawer,
  :global(html.dark) .note-right-drawer {
    background: #18181b;
    color: #f8fafc;
    border-left-color: rgba(255, 255, 255, 0.1);
  }

  .note-drawer-panel {
    display: flex;
    flex-direction: column;
    height: 100%;
    min-height: 0;
  }

  .note-drawer-header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 0.75rem;
    padding: 0.95rem 1.15rem;
    border-bottom: 1px solid var(--color-border, #e2e8f0);
    flex-shrink: 0;
  }

  :global(html[data-theme="dark"]) .note-drawer-header,
  :global(html.dark) .note-drawer-header {
    border-bottom-color: rgba(255, 255, 255, 0.08);
  }

  .note-drawer-meta {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.45rem;
    min-width: 0;
  }

  .note-drawer-date {
    font-size: 0.88rem;
    font-weight: 700;
  }

  .note-drawer-vis,
  .note-drawer-pin,
  .note-drawer-space {
    font-size: 0.73rem;
    font-weight: 600;
    padding: 0.14rem 0.5rem;
    border-radius: 9999px;
    background: color-mix(in srgb, var(--color-secondary, #64748b) 12%, transparent);
    color: var(--color-secondary, #475569);
  }

  :global(html[data-theme="dark"]) .note-drawer-vis,
  :global(html[data-theme="dark"]) .note-drawer-pin,
  :global(html[data-theme="dark"]) .note-drawer-space,
  :global(html.dark) .note-drawer-vis,
  :global(html.dark) .note-drawer-pin,
  :global(html.dark) .note-drawer-space {
    color: #cbd5e1;
  }

  .note-drawer-actions {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    flex-shrink: 0;
  }

  .note-drawer-btn,
  .note-drawer-icon-btn,
  .note-drawer-close {
    height: 30px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: 7px;
    border: 1px solid var(--color-border, #cbd5e1);
    background: transparent;
    color: inherit;
    font-size: 0.78rem;
    font-weight: 600;
    text-decoration: none;
    cursor: pointer;
    padding: 0 0.55rem;
  }

  .note-drawer-icon-btn,
  .note-drawer-close {
    width: 30px;
    padding: 0;
  }

  .note-drawer-icon-btn.active {
    border-color: #0284c7;
    background: rgba(2, 132, 199, 0.12);
  }

  .note-drawer-btn:hover,
  .note-drawer-icon-btn:hover,
  .note-drawer-close:hover {
    background: color-mix(in srgb, var(--color-secondary, #64748b) 10%, transparent);
  }

  .note-drawer-icon-btn:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  .note-drawer-icon-btn.danger:hover:not(:disabled) {
    border-color: rgba(239, 68, 68, 0.45);
    background: rgba(239, 68, 68, 0.12);
    color: #dc2626;
  }

  :global(html[data-theme="dark"]) .note-drawer-btn,
  :global(html[data-theme="dark"]) .note-drawer-icon-btn,
  :global(html[data-theme="dark"]) .note-drawer-close,
  :global(html.dark) .note-drawer-btn,
  :global(html.dark) .note-drawer-icon-btn,
  :global(html.dark) .note-drawer-close {
    border-color: rgba(255, 255, 255, 0.14);
  }

  :global(html[data-theme="dark"]) .note-drawer-icon-btn.danger:hover:not(:disabled),
  :global(html.dark) .note-drawer-icon-btn.danger:hover:not(:disabled) {
    border-color: rgba(248, 113, 113, 0.5);
    background: rgba(239, 68, 68, 0.18);
    color: #f87171;
  }

  .note-drawer-body {
    flex: 1;
    overflow-y: auto;
    padding: 1.15rem 1.25rem;
    display: flex;
    flex-direction: column;
    gap: 1rem;
  }

  .note-drawer-state {
    padding: 2.5rem 1rem;
    text-align: center;
    color: var(--color-secondary, #64748b);
    font-size: 0.9rem;
  }

  .note-drawer-state.error {
    color: #dc2626;
  }

  .note-drawer-content {
    font-size: 0.96rem;
    line-height: 1.65;
    word-break: break-word;
  }

  .note-drawer-content :global(img) {
    max-width: 100%;
    height: auto;
    border-radius: 10px;
    margin: 0.5rem 0;
    cursor: zoom-in;
  }

  .note-drawer-content :global(a img) {
    cursor: pointer;
  }

  .note-drawer-tags {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
    padding-top: 0.5rem;
    border-top: 1px dashed var(--color-border, #e2e8f0);
  }

  .note-drawer-tag {
    font-size: 0.76rem;
    font-weight: 600;
    padding: 0.15rem 0.55rem;
    border-radius: 9999px;
    background: color-mix(in srgb, var(--color-secondary, #64748b) 12%, transparent);
    color: var(--color-secondary, #475569);
  }

  .note-drawer-footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    padding: 0.8rem 1.15rem;
    border-top: 1px solid var(--color-border, #e2e8f0);
    flex-shrink: 0;
  }

  :global(html[data-theme="dark"]) .note-drawer-footer,
  :global(html.dark) .note-drawer-footer {
    border-top-color: rgba(255, 255, 255, 0.08);
  }

  .note-drawer-footer-btn {
    padding: 0.4rem 0.85rem;
    border-radius: 8px;
    border: 1px solid var(--color-border, #cbd5e1);
    background: transparent;
    color: inherit;
    font-size: 0.82rem;
    font-weight: 600;
    cursor: pointer;
  }

  .note-drawer-footer-btn.primary {
    border-color: #0284c7;
    background: #0284c7;
    color: #ffffff;
  }

  @media (max-width: 679px) {
    .note-right-drawer {
      width: 100vw;
      border-left: none;
    }
  }
</style>
