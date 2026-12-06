<script lang="ts">
  import { onDestroy, onMount } from "svelte"
  import type { MemoItem } from "../lib/models/memos"
  import { createLinkHoverController, type LinkHoverTarget } from "../lib/notes/linkPreview"
  import type { TaskDropPosition } from "../lib/notes/taskList"
  import { attachTaskReorder } from "../lib/notes/taskReorder"
  import {
    buildGeoMapUrl,
    formatDueBadgeLabel,
    formatGeoDisplay,
    type MemoGeoMeta,
    resolveMemoTaskSummary,
    TASK_PRIORITY_ICONS,
    TASK_PRIORITY_LABELS,
    TASK_STATUS_LABELS,
    getCustomMetadataEntries,
  } from "../lib/notes/metadata"
  import { toast } from "../lib/toast"
  import { closeDialogSmoothly, copyToClipboard, wireDialogDismiss } from "../lib/ui/overlay"
  import LinkHoverCard from "./LinkHoverCard.svelte"

  interface Props {
    open: boolean
    loading: boolean
    error: string | null
    memo: MemoItem | null
    copiedContentNoteId?: string | null
    renderMemoHtml: (content: string) => string
    onClose: () => void
    onEdit: (memo: MemoItem) => void
    onTogglePin: (memo: MemoItem) => void
    onCopyNote?: (memo: MemoItem) => void | Promise<unknown>
    onDelete?: (memo: MemoItem) => void | Promise<unknown>
    onContentClick?: (e: MouseEvent, memo: MemoItem) => void
    onReorderTask?: (
      memo: MemoItem,
      fromIndex: number,
      targetIndex: number,
      position: TaskDropPosition,
    ) => Promise<void> | void
    onSelectDate?: (dateStr: string) => void
  }

  const {
    open,
    loading,
    error,
    memo,
    copiedContentNoteId = null,
    renderMemoHtml,
    onClose,
    onEdit,
    onTogglePin,
    onCopyNote,
    onDelete,
    onContentClick,
    onReorderTask,
    onSelectDate,
  }: Props = $props()

  let dialogEl = $state<HTMLDialogElement | null>(null)
  let isDeleting = $state(false)
  let localCopiedId = $state<string | null>(null)
  let localCopyTimer: ReturnType<typeof setTimeout> | undefined
  let linkHoverTarget = $state<LinkHoverTarget | null>(null)

  const linkHoverController = createLinkHoverController({
    isDisabled: () => !open,
    onChange: (target) => {
      linkHoverTarget = target
    },
  })

  const drawerTaskReorderAttachment = attachTaskReorder({
    enabled: () => Boolean(onReorderTask && memo),
    onReorder: (fromIndex, targetIndex, position) => {
      if (memo && onReorderTask) {
        return onReorderTask(memo, fromIndex, targetIndex, position)
      }
    },
  })

  const isContentCopied = $derived(
    Boolean(memo && (copiedContentNoteId === memo.id || localCopiedId === memo.id)),
  )

  async function handleCopyClick(target: MemoItem) {
    if (onCopyNote) {
      await onCopyNote(target)
      return
    }
    const ok = await copyToClipboard(target.content)
    if (ok) {
      localCopiedId = target.id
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
    linkHoverController.dismiss()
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
    if (!memo) return { icon: "", text: "" }
    if (memo.visibility === "public") return { icon: "🌐", text: "Public" }
    if (memo.visibility === "protected") return { icon: "🛡️", text: "Protected" }
    return { icon: "🔒", text: "Private" }
  })

  const memoTags = $derived.by(() => {
    const meta = memo?.metadata as { tags?: string[] } | null | undefined
    return Array.isArray(meta?.tags) ? meta.tags : []
  })

  const memoTaskSummary = $derived(memo ? resolveMemoTaskSummary(memo) : null)
  const memoGeo = $derived((memo?.metadata as { geo?: MemoGeoMeta } | null | undefined)?.geo ?? null)
  const memoGeoLabel = $derived(formatGeoDisplay(memoGeo))
  const memoGeoUrl = $derived(buildGeoMapUrl(memoGeo))
  const memoCustomProps = $derived(memo ? getCustomMetadataEntries(memo.metadata) : [])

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
          <span class="note-drawer-vis" title={visibilityLabel.text} aria-label={visibilityLabel.text}>
            <span aria-hidden="true">{visibilityLabel.icon}</span>
            <span class="note-drawer-chip-label">{visibilityLabel.text}</span>
          </span>
          {#if memo.isPinned}
            <span class="note-drawer-pin" title="Pinned note"><span aria-hidden="true">📌</span> <span class="note-drawer-chip-label">Pinned</span></span>
          {/if}
          {#if memo.space}
            <span class="note-drawer-space">📁 {memo.space}</span>
          {/if}
        {/if}
      </div>

      {#if memo && onSelectDate && memoLocalDate}
        <div class="note-drawer-actions">
          <button
            type="button"
            class="note-drawer-btn"
            onclick={() => {
              const dateKey = memoLocalDate
              requestClose()
              onSelectDate(dateKey)
            }}
          >
            <span class="note-drawer-btn-long">View day in Timeline</span>
            <span class="note-drawer-btn-short">Timeline</span>
            <span aria-hidden="true">↗</span>
          </button>
        </div>
      {/if}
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
          {@attach linkHoverController.attachContainer}
          {@attach drawerTaskReorderAttachment}
          onclick={(e) => onContentClick?.(e, memo)}
        >
          {@html renderMemoHtml(memo.content)}
        </div>

        {#if memoTaskSummary?.hasExplicitTaskMeta || memoGeoLabel || memoCustomProps.length > 0}
          <div class="note-drawer-structured-meta">
            {#if memoTaskSummary?.hasExplicitTaskMeta}
              {@const dueBadge = formatDueBadgeLabel(memoTaskSummary)}
              <span
                class="note-drawer-meta-pill task"
                class:overdue={memoTaskSummary.isOverdue}
                class:done={memoTaskSummary.isCompleted}
              >
                {memoTaskSummary.isCompleted ? "✅" : memoTaskSummary.isOverdue ? "🔥" : "☑️"}
                {TASK_STATUS_LABELS[memoTaskSummary.status]}
                {#if dueBadge}
                  · {dueBadge}
                {/if}
              </span>
            {/if}
            {#if memoTaskSummary?.priority}
              <span class="note-drawer-meta-pill prio-{memoTaskSummary.priority}">
                {TASK_PRIORITY_ICONS[memoTaskSummary.priority]} Priority: {TASK_PRIORITY_LABELS[memoTaskSummary.priority]}
              </span>
            {/if}
            {#if memoGeoLabel}
              {#if memoGeoUrl}
                <a
                  href={memoGeoUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  class="note-drawer-meta-pill geo"
                >
                  📍 {memoGeoLabel} ↗
                </a>
              {:else}
                <span class="note-drawer-meta-pill geo">📍 {memoGeoLabel}</span>
              {/if}
            {/if}
            {#each memoCustomProps as prop (prop.key)}
              <span class="note-drawer-meta-pill">
                <strong>{prop.key}:</strong> {String(prop.value)}
              </span>
            {/each}
          </div>
        {/if}

        {#if memoTags.length > 0}
          <div class="note-drawer-tags">
            {#each memoTags as tag (tag)}
              <span class="note-drawer-tag">#{tag}</span>
            {/each}
          </div>
        {/if}
      {/if}
    </div>

    <footer class="note-drawer-footer">
      {#if memo}
        <div class="note-drawer-footer-left">
          <button
            type="button"
            class="note-drawer-footer-btn note-drawer-action-btn"
            class:copied={isContentCopied}
            title={isContentCopied ? "Note copied to clipboard!" : "Copy note"}
            aria-label={isContentCopied ? "Note copied" : "Copy note"}
            onclick={() => void handleCopyClick(memo)}
          >
            {#if isContentCopied}
              <span class="note-drawer-action-glyph" aria-hidden="true">✓</span>
            {:else}
              <svg
                class="note-drawer-action-svg"
                width="15"
                height="15"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
                <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
              </svg>
            {/if}
            <span class="note-drawer-action-label">{isContentCopied ? "Copied" : "Copy"}</span>
          </button>
          <button
            type="button"
            class="note-drawer-footer-btn note-drawer-action-btn"
            class:active={memo.isPinned}
            title={memo.isPinned ? "Unpin note" : "Pin note"}
            aria-label={memo.isPinned ? "Unpin note" : "Pin note"}
            onclick={() => onTogglePin(memo)}
          >
            <span class="note-drawer-action-glyph" aria-hidden="true">📌</span>
            <span class="note-drawer-action-label">{memo.isPinned ? "Unpin" : "Pin"}</span>
          </button>
          <button
            type="button"
            class="note-drawer-footer-btn note-drawer-action-btn"
            title="Edit note"
            aria-label="Edit note"
            onclick={() => {
              const current = memo
              requestClose()
              onEdit(current)
            }}
          >
            <span class="note-drawer-action-glyph" aria-hidden="true">✏️</span>
            <span class="note-drawer-action-label">Edit</span>
          </button>
          {#if onDelete}
            <button
              type="button"
              class="note-drawer-footer-btn note-drawer-action-btn danger"
              title="Delete note"
              aria-label="Delete note"
              disabled={isDeleting}
              onclick={() => void handleDeleteClick(memo)}
            >
              <span class="note-drawer-action-glyph" aria-hidden="true">🗑️</span>
              <span class="note-drawer-action-label">Delete</span>
            </button>
          {/if}
          <a
            href="/notes/{memo.id}"
            target="_blank"
            rel="noopener noreferrer"
            class="note-drawer-footer-btn note-drawer-action-btn"
            title="Open standalone note page"
            aria-label="Open standalone note page"
          >
            <span class="note-drawer-action-label">Open</span>
            <span class="note-drawer-action-glyph" aria-hidden="true">↗</span>
          </a>
        </div>
      {/if}
      <button type="button" class="note-drawer-footer-btn primary" onclick={requestClose}>
        Close
      </button>
    </footer>
  </div>

  <LinkHoverCard
    target={linkHoverTarget}
    onPointerEnter={() => linkHoverController.handleCardEnter()}
    onPointerLeave={() => linkHoverController.handleCardLeave()}
    onDismiss={() => linkHoverController.dismiss()}
  />
</dialog>

<style>
  .note-right-drawer {
    margin: 0 0 0 auto;
    padding: 0;
    border: none;
    border-left: 1px solid var(--color-border, #e2e8f0);
    width: min(760px, 100vw);
    max-width: 100vw;
    height: 100dvh;
    max-height: 100dvh;
    background: var(--color-surface, #ffffff);
    color: var(--color-primary, #0f172a);
    box-shadow: -12px 0 36px rgba(15, 23, 42, 0.16);
    overflow: hidden;

    opacity: 0;
    transition-property: opacity, transform, display, overlay;
    transition-duration: 280ms;
    transition-timing-function: var(--ease-drawer);
    transition-behavior: allow-discrete;
  }

  dialog.note-right-drawer:modal {
    overscroll-behavior: contain;
  }

  @media (prefers-reduced-motion: no-preference) {
    .note-right-drawer {
      transform: translateX(100%);
    }
  }

  :is(.note-right-drawer[open]):where(:not([data-closing])) {
    opacity: 1;
    transform: translateX(0);

    @starting-style {
      opacity: 0;
      @media (prefers-reduced-motion: no-preference) {
        transform: translateX(100%);
      }
    }
  }

  .note-right-drawer::backdrop {
    background: rgba(15, 23, 42, 0.45);
    backdrop-filter: blur(2px);
    overflow: hidden;
    overscroll-behavior: contain;
    opacity: 0;
    transition-property: opacity, display, overlay;
    transition-duration: 240ms;
    transition-timing-function: var(--ease-out);
    transition-behavior: allow-discrete;
  }

  :is(.note-right-drawer[open]):where(:not([data-closing]))::backdrop {
    opacity: 1;
    @starting-style {
      opacity: 0;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .note-right-drawer,
    .note-right-drawer::backdrop {
      transition-duration: 120ms;
      transform: none;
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
    align-items: stretch;
    justify-content: space-between;
    gap: 0;
    padding: 0;
    border-bottom: 1px solid var(--color-border, #e2e8f0);
    flex-shrink: 0;
  }

  :global(html[data-theme="dark"]) .note-drawer-header,
  :global(html.dark) .note-drawer-header {
    border-bottom-color: rgba(255, 255, 255, 0.08);
  }

  .note-drawer-meta {
    flex: 1 1 0;
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.45rem;
    min-width: 0;
    padding: 0.9rem 1rem 0.9rem 1.15rem;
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

  .note-drawer-btn-short {
    display: none;
  }

  .note-drawer-actions {
    display: flex;
    align-items: stretch;
    flex-shrink: 0;
  }

  .note-drawer-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.38rem;
    min-height: 44px;
    padding: 0.5rem 1.15rem;
    border: none;
    border-inline-start: 1px solid var(--color-border, #e2e8f0);
    border-radius: 0;
    background: transparent;
    color: inherit;
    font-size: 0.8rem;
    font-weight: 600;
    line-height: 1.2;
    text-decoration: none;
    white-space: nowrap;
    cursor: pointer;
    touch-action: manipulation;
    user-select: none;
    -webkit-user-select: none;
    transform: none;
    transition: background-color 0.14s ease, color 0.14s ease;
  }

  .note-drawer-btn:focus-visible {
    outline: 2px solid #0284c7;
    outline-offset: -2px;
  }

  @media (hover: hover) and (pointer: fine) {
    .note-drawer-btn:hover {
      background: color-mix(in srgb, var(--color-secondary, #64748b) 10%, transparent);
    }
  }

  .note-drawer-btn:active,
  .note-drawer-btn.is-pressed {
    background: color-mix(in srgb, var(--color-secondary, #64748b) 14%, transparent);
    transform: none;
    opacity: 1;
    filter: none;
  }

  :global(html[data-theme="dark"]) .note-drawer-btn,
  :global(html.dark) .note-drawer-btn {
    border-inline-start-color: rgba(255, 255, 255, 0.1);
  }

  @media (hover: hover) and (pointer: fine) {
    :global(html[data-theme="dark"]) .note-drawer-btn:hover,
    :global(html.dark) .note-drawer-btn:hover {
      background: rgba(255, 255, 255, 0.08);
    }
  }

  :global(html[data-theme="dark"]) .note-drawer-btn:active,
  :global(html[data-theme="dark"]) .note-drawer-btn.is-pressed,
  :global(html.dark) .note-drawer-btn:active,
  :global(html.dark) .note-drawer-btn.is-pressed {
    background: rgba(255, 255, 255, 0.12);
  }

  .note-drawer-body {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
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

  .note-drawer-structured-meta {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
    padding-top: 0.4rem;
  }

  .note-drawer-meta-pill {
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
    font-size: 0.76rem;
    font-weight: 600;
    padding: 0.18rem 0.58rem;
    border-radius: 9999px;
    background: color-mix(in srgb, var(--color-secondary, #64748b) 12%, transparent);
    color: var(--color-secondary, #475569);
    text-decoration: none;
  }

  .note-drawer-meta-pill.task {
    background: rgba(2, 132, 199, 0.12);
    color: #0369a1;
  }

  .note-drawer-meta-pill.task.overdue {
    background: rgba(220, 38, 38, 0.14);
    color: #b91c1c;
  }

  .note-drawer-meta-pill.task.done {
    background: rgba(16, 185, 129, 0.14);
    color: #047857;
  }

  .note-drawer-meta-pill.geo {
    background: rgba(16, 185, 129, 0.12);
    color: #047857;
  }

  :global(html[data-theme="dark"]) .note-drawer-meta-pill,
  :global(html.dark) .note-drawer-meta-pill {
    color: #cbd5e1;
  }

  :global(html[data-theme="dark"]) .note-drawer-meta-pill.task,
  :global(html.dark) .note-drawer-meta-pill.task {
    background: rgba(56, 189, 248, 0.18);
    color: #7dd3fc;
  }

  :global(html[data-theme="dark"]) .note-drawer-meta-pill.geo,
  :global(html.dark) .note-drawer-meta-pill.geo {
    background: rgba(52, 211, 153, 0.16);
    color: #6ee7b7;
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
    align-items: stretch;
    gap: 0;
    padding: 0;
    border-top: 1px solid var(--color-border, #e2e8f0);
    background: color-mix(in srgb, var(--color-secondary, #64748b) 4%, transparent);
    flex-shrink: 0;
  }

  .note-drawer-footer-left {
    display: flex;
    flex: 5 1 0;
    min-width: 0;
    align-items: stretch;
    gap: 0;
  }

  :global(html[data-theme="dark"]) .note-drawer-footer,
  :global(html.dark) .note-drawer-footer {
    border-top-color: rgba(255, 255, 255, 0.1);
    background: rgba(255, 255, 255, 0.03);
  }

  .note-drawer-footer-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.38rem;
    min-height: 44px;
    padding: 0.5rem 0.75rem;
    border: none;
    border-radius: 0;
    background: transparent;
    color: var(--color-secondary, #475569);
    font-size: 0.82rem;
    font-weight: 600;
    line-height: 1.2;
    text-decoration: none;
    white-space: nowrap;
    cursor: pointer;
    touch-action: manipulation;
    user-select: none;
    -webkit-user-select: none;
    transform: none;
    transition: background-color 0.14s ease, color 0.14s ease;
  }

  .note-drawer-action-btn {
    flex: 1 1 0;
    min-width: 0;
  }

  .note-drawer-action-btn + .note-drawer-action-btn {
    border-inline-start: 1px solid var(--color-border, #e2e8f0);
  }

  .note-drawer-action-glyph {
    font-size: 0.96rem;
    line-height: 1;
    flex-shrink: 0;
  }

  .note-drawer-action-svg {
    flex-shrink: 0;
  }

  .note-drawer-action-label {
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .note-drawer-footer-btn:focus-visible {
    outline: 2px solid #0284c7;
    outline-offset: -2px;
  }

  @media (hover: hover) and (pointer: fine) {
    .note-drawer-footer-btn:hover:not(:disabled):not(.primary) {
      background: color-mix(in srgb, var(--color-secondary, #64748b) 10%, transparent);
      color: var(--color-primary, #0f172a);
    }
  }

  .note-drawer-footer-btn:active:not(:disabled):not(.primary) {
    background: color-mix(in srgb, var(--color-secondary, #64748b) 14%, transparent);
  }

  .note-drawer-footer-btn:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  .note-drawer-action-btn.active {
    background: rgba(2, 132, 199, 0.12);
    color: #0284c7;
  }

  .note-drawer-action-btn.copied {
    background: rgba(16, 185, 129, 0.12);
    color: #059669;
  }

  :global(html[data-theme="dark"]) .note-drawer-footer-btn:not(.primary),
  :global(html.dark) .note-drawer-footer-btn:not(.primary) {
    color: #cbd5e1;
  }

  :global(html[data-theme="dark"]) .note-drawer-action-btn + .note-drawer-action-btn,
  :global(html.dark) .note-drawer-action-btn + .note-drawer-action-btn {
    border-inline-start-color: rgba(255, 255, 255, 0.1);
  }

  @media (hover: hover) and (pointer: fine) {
    :global(html[data-theme="dark"]) .note-drawer-footer-btn:hover:not(:disabled):not(.primary),
    :global(html.dark) .note-drawer-footer-btn:hover:not(:disabled):not(.primary) {
      background: rgba(255, 255, 255, 0.08);
      color: #f8fafc;
    }
  }

  :global(html[data-theme="dark"]) .note-drawer-footer-btn:active:not(:disabled):not(.primary),
  :global(html.dark) .note-drawer-footer-btn:active:not(:disabled):not(.primary) {
    background: rgba(255, 255, 255, 0.12);
  }

  :global(html[data-theme="dark"]) .note-drawer-action-btn.active,
  :global(html.dark) .note-drawer-action-btn.active {
    background: rgba(56, 189, 248, 0.18);
    color: #7dd3fc;
  }

  :global(html[data-theme="dark"]) .note-drawer-action-btn.copied,
  :global(html.dark) .note-drawer-action-btn.copied {
    background: rgba(16, 185, 129, 0.2);
    color: #6ee7b7;
  }

  @media (hover: hover) and (pointer: fine) {
    .note-drawer-action-btn.danger:hover:not(:disabled) {
      background: rgba(239, 68, 68, 0.12);
      color: #dc2626;
    }

    :global(html[data-theme="dark"]) .note-drawer-action-btn.danger:hover:not(:disabled),
    :global(html.dark) .note-drawer-action-btn.danger:hover:not(:disabled) {
      background: rgba(239, 68, 68, 0.18);
      color: #f87171;
    }
  }

  .note-drawer-action-btn.danger:active:not(:disabled) {
    background: rgba(239, 68, 68, 0.16);
    color: #dc2626;
  }

  :global(html[data-theme="dark"]) .note-drawer-action-btn.danger:active:not(:disabled),
  :global(html.dark) .note-drawer-action-btn.danger:active:not(:disabled) {
    background: rgba(239, 68, 68, 0.24);
    color: #fca5a5;
  }

  .note-drawer-footer-btn.primary {
    flex: 1.5 1 0;
    min-width: max-content;
    padding: 0.5rem 1.25rem;
    background: #0284c7;
    color: #ffffff;
  }

  @media (hover: hover) and (pointer: fine) {
    .note-drawer-footer-btn.primary:hover {
      background: #0369a1;
    }
  }

  .note-drawer-footer-btn.primary:active {
    background: #075985;
  }

  .note-drawer-footer-btn.primary:focus-visible {
    outline: 2px solid #bae6fd;
    outline-offset: -3px;
  }

  @media (max-width: 679px) {
    .note-right-drawer {
      width: 100vw;
      border-left: none;
    }

    .note-drawer-header {
      padding-top: env(safe-area-inset-top, 0px);
    }

    .note-drawer-meta {
      flex-wrap: nowrap;
      gap: 0.35rem;
      padding: 0.6rem 0.5rem 0.6rem 1rem;
      white-space: nowrap;
    }

    .note-drawer-chip-label,
    .note-drawer-btn-long {
      display: none;
    }

    .note-drawer-btn-short {
      display: inline;
    }

    .note-drawer-btn {
      min-height: 44px;
      padding: 0.5rem 0.85rem;
      font-size: 0.76rem;
    }

    .note-drawer-body {
      padding: 1rem;
    }

    .note-drawer-action-label {
      display: none;
    }

    .note-drawer-footer {
      padding-bottom: env(safe-area-inset-bottom, 0px);
    }

    .note-drawer-footer-btn {
      min-height: 44px;
      padding: 0.45rem 0.25rem;
      gap: 0;
    }

    .note-drawer-action-glyph {
      font-size: 1.05rem;
    }

    .note-drawer-action-svg {
      width: 17px;
      height: 17px;
    }

    .note-drawer-footer-btn.primary {
      padding: 0.45rem 1.1rem;
    }
  }
</style>
