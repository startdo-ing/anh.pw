<script lang="ts">
  import { refreshKnowledgeRefClient } from "../lib/knowledge/clientCache"
  import {
    extractKnowledgeRefMatches,
    formatKnowledgeRefToken,
    type ParsedKnowledgeRef,
    replaceKnowledgeRefAt,
  } from "../lib/knowledge/refs"

  interface Props {
    /** Container element wrapping the MarkdownEditor (or Carta editor). */
    container: HTMLElement | null
    /** Current markdown string in the editor. */
    value: string
    /** Optional locale for resolving translated article titles. */
    locale?: string
    /** Called when markdown is updated in-place (e.g. after refreshing a metadata title). */
    onChange: (nextValue: string) => void
    /** Called when the user clicks "Replace" to open the link picker for this token. */
    onRequestReplace: (ref: ParsedKnowledgeRef) => void
    /** Optional notification callback matching EditorNotice. */
    onNotice?: (kind: "info" | "success" | "warning" | "error", message: string) => void
  }

  const { container, value, locale, onChange, onRequestReplace, onNotice }: Props = $props()

  interface ActiveRefAction {
    ref: ParsedKnowledgeRef
    rect: { top: number; bottom: number; left: number; right: number }
    trigger: "hover" | "caret"
  }

  let activeAction = $state<ActiveRefAction | null>(null)
  let isRefreshing = $state(false)
  let popoverEl = $state<HTMLDivElement | null>(null)
  let isPointerInsideToolbar = false
  let hideTimer: ReturnType<typeof setTimeout> | null = null

  const normalizedValue = $derived(value.replace(/\r\n/g, "\n"))
  const parsedRefs = $derived(extractKnowledgeRefMatches(normalizedValue))

  const toolbarPos = $derived.by(() => {
    if (!activeAction || typeof window === "undefined") return null
    const margin = 8
    const approxWidth = 228
    const approxHeight = 36
    const vw = window.innerWidth
    const vh = window.innerHeight

    let left = activeAction.rect.left
    if (left + approxWidth > vw - margin) {
      left = Math.max(margin, vw - approxWidth - margin)
    }
    if (left < margin) left = margin

    const spaceAbove = activeAction.rect.top - margin
    const preferAbove = spaceAbove >= approxHeight + 6
    const top = preferAbove
      ? activeAction.rect.top - approxHeight - 6
      : Math.min(vh - approxHeight - margin, activeAction.rect.bottom + 6)

    return {
      left: Math.round(left),
      top: Math.round(Math.max(margin, top)),
      placement: preferAbove ? "above" : "below",
    }
  })

  function clearHideTimer() {
    if (hideTimer) {
      clearTimeout(hideTimer)
      hideTimer = null
    }
  }

  function scheduleHide(expectedTrigger?: "hover" | "caret") {
    clearHideTimer()
    hideTimer = setTimeout(() => {
      hideTimer = null
      if (isPointerInsideToolbar || isRefreshing) return
      if (expectedTrigger && activeAction?.trigger !== expectedTrigger) return
      activeAction = null
    }, 180)
  }

  function findTextRangeInElement(
    rootEl: HTMLElement,
    text: string,
    start: number,
    end: number,
  ): Range | null {
    const renderedText = rootEl.textContent ?? ""
    if (renderedText.slice(start, end) !== text.slice(start, end)) {
      return null
    }
    const walker = document.createTreeWalker(rootEl, NodeFilter.SHOW_TEXT)
    let currentOffset = 0
    let startNode: Text | null = null
    let startNodeOffset = 0
    let endNode: Text | null = null
    let endNodeOffset = 0

    let node = walker.nextNode() as Text | null
    while (node) {
      const len = node.data.length
      const nextOffset = currentOffset + len
      if (!startNode && start >= currentOffset && start <= nextOffset) {
        startNode = node
        startNodeOffset = start - currentOffset
      }
      if (end >= currentOffset && end <= nextOffset) {
        endNode = node
        endNodeOffset = end - currentOffset
        break
      }
      currentOffset = nextOffset
      node = walker.nextNode() as Text | null
    }

    if (!startNode || !endNode) return null
    try {
      const range = document.createRange()
      range.setStart(startNode, startNodeOffset)
      range.setEnd(endNode, endNodeOffset)
      return range
    } catch {
      return null
    }
  }

  function measureRefRects(
    highlightEl: HTMLElement,
    text: string,
    start: number,
    end: number,
  ): DOMRect[] | null {
    const range = findTextRangeInElement(highlightEl, text, start, end)
    if (!range) return null
    try {
      const rects = Array.from(range.getClientRects()).filter((r) => r.width > 0 && r.height > 0)
      return rects.length > 0 ? rects : null
    } catch {
      return null
    }
  }

  function isRectVisibleInPane(rect: DOMRect, paneRect: DOMRect): boolean {
    return (
      rect.bottom >= paneRect.top &&
      rect.top <= paneRect.bottom &&
      rect.right >= paneRect.left &&
      rect.left <= paneRect.right
    )
  }

  // Keep native popover open/closed in sync with activeAction
  $effect(() => {
    const el = popoverEl
    if (!el) return
    const supportsPopover = typeof el.showPopover === "function"
    if (activeAction) {
      if (supportsPopover) {
        try {
          if (!el.matches(":popover-open")) el.showPopover()
        } catch {
          // Ignore disconnected / already-open popover errors
        }
      }
    } else if (supportsPopover) {
      try {
        if (el.matches(":popover-open")) el.hidePopover()
      } catch {
        // Ignore already-closed popover errors
      }
    }
  })

  // Clear activeAction if the referenced token disappears from the document
  $effect(() => {
    const current = activeAction
    if (!current || isRefreshing) return
    const stillPresent = parsedRefs.some(
      (r) => r.start === current.ref.start && r.end === current.ref.end && r.raw === current.ref.raw,
    )
    if (!stillPresent) {
      activeAction = null
    }
  })

  // Observe Carta input pane, textarea, and syntax highlight mirror inside `container`
  $effect(() => {
    const root = container
    if (!root) {
      activeAction = null
      return
    }

    let observedPane: HTMLElement | null = null
    let observedTextarea: HTMLTextAreaElement | null = null
    let observedHighlight: HTMLElement | null = null
    let hoverRafId = 0
    let lastClientX = 0
    let lastClientY = 0

    const isHoverCapable = () =>
      typeof window !== "undefined" &&
      window.matchMedia("(hover: hover) and (pointer: fine)").matches

    const checkHoverAtPoint = () => {
      hoverRafId = 0
      if (!observedPane || !observedTextarea || !observedHighlight) return
      if (!isHoverCapable() || isRefreshing || isPointerInsideToolbar) return
      if (getComputedStyle(observedPane).display === "none") return

      const refs = parsedRefs
      if (refs.length === 0) {
        if (activeAction?.trigger === "hover") scheduleHide("hover")
        return
      }

      const paneRect = observedPane.getBoundingClientRect()
      if (
        lastClientX < paneRect.left ||
        lastClientX > paneRect.right ||
        lastClientY < paneRect.top ||
        lastClientY > paneRect.bottom
      ) {
        if (activeAction?.trigger === "hover") scheduleHide("hover")
        return
      }

      const text = normalizedValue
      for (const ref of refs) {
        const rects = measureRefRects(observedHighlight, text, ref.start, ref.end)
        if (!rects) continue
        const hit = rects.find(
          (r) =>
            isRectVisibleInPane(r, paneRect) &&
            lastClientX >= r.left - 4 &&
            lastClientX <= r.right + 4 &&
            lastClientY >= r.top - 3 &&
            lastClientY <= r.bottom + 3,
        )
        if (hit) {
          clearHideTimer()
          activeAction = {
            ref,
            rect: {
              top: hit.top,
              bottom: hit.bottom,
              left: hit.left,
              right: hit.right,
            },
            trigger: "hover",
          }
          return
        }
      }

      if (activeAction?.trigger === "hover" && !isPointerInsideToolbar) {
        scheduleHide("hover")
      }
    }

    const checkCaretPosition = () => {
      if (!observedPane || !observedTextarea || !observedHighlight) return
      if (isRefreshing) return
      if (getComputedStyle(observedPane).display === "none") return
      if (document.activeElement !== observedTextarea) return

      const caret = observedTextarea.selectionStart
      if (caret !== observedTextarea.selectionEnd) {
        if (activeAction?.trigger === "caret") activeAction = null
        return
      }

      const matched = parsedRefs.find((r) => caret >= r.start && caret <= r.end)
      if (!matched) {
        if (activeAction?.trigger === "caret") activeAction = null
        return
      }

      const paneRect = observedPane.getBoundingClientRect()
      const rects = measureRefRects(observedHighlight, normalizedValue, matched.start, matched.end)
      const firstVisible = rects?.find((r) => isRectVisibleInPane(r, paneRect))
      if (!firstVisible) {
        if (activeAction?.trigger === "caret") activeAction = null
        return
      }

      clearHideTimer()
      activeAction = {
        ref: matched,
        rect: {
          top: firstVisible.top,
          bottom: firstVisible.bottom,
          left: firstVisible.left,
          right: firstVisible.right,
        },
        trigger: "caret",
      }
    }

    const onMouseMove = (e: MouseEvent) => {
      lastClientX = e.clientX
      lastClientY = e.clientY
      if (!hoverRafId) {
        hoverRafId = requestAnimationFrame(checkHoverAtPoint)
      }
    }

    const onMouseLeave = () => {
      if (hoverRafId) {
        cancelAnimationFrame(hoverRafId)
        hoverRafId = 0
      }
      if (activeAction?.trigger === "hover") {
        scheduleHide("hover")
      }
    }

    const onCaretEvent = () => {
      requestAnimationFrame(checkCaretPosition)
    }

    const onBlur = () => {
      if (activeAction?.trigger === "caret") {
        scheduleHide("caret")
      }
    }

    const onScroll = () => {
      if (activeAction && !isRefreshing) {
        activeAction = null
      }
    }

    const unbind = () => {
      if (observedTextarea) {
        observedTextarea.removeEventListener("mousemove", onMouseMove)
        observedTextarea.removeEventListener("mouseleave", onMouseLeave)
        observedTextarea.removeEventListener("pointerup", onCaretEvent)
        observedTextarea.removeEventListener("click", onCaretEvent)
        observedTextarea.removeEventListener("keyup", onCaretEvent)
        observedTextarea.removeEventListener("blur", onBlur)
      }
      if (observedPane) {
        observedPane.removeEventListener("scroll", onScroll)
      }
      observedPane = null
      observedTextarea = null
      observedHighlight = null
    }

    const bind = () => {
      const nextPane = root.querySelector<HTMLElement>(".carta-input")
      const nextTextarea = nextPane?.querySelector<HTMLTextAreaElement>("textarea") ?? null
      const nextHighlight = nextPane?.querySelector<HTMLElement>(".carta-highlight") ?? null
      if (
        nextPane === observedPane &&
        nextTextarea === observedTextarea &&
        nextHighlight === observedHighlight
      ) {
        return
      }
      unbind()
      observedPane = nextPane
      observedTextarea = nextTextarea
      observedHighlight = nextHighlight
      if (observedTextarea && observedPane) {
        observedTextarea.addEventListener("mousemove", onMouseMove)
        observedTextarea.addEventListener("mouseleave", onMouseLeave)
        observedTextarea.addEventListener("pointerup", onCaretEvent)
        observedTextarea.addEventListener("click", onCaretEvent)
        observedTextarea.addEventListener("keyup", onCaretEvent)
        observedTextarea.addEventListener("blur", onBlur)
        observedPane.addEventListener("scroll", onScroll, { passive: true })
      }
    }

    const observer = new MutationObserver(() => {
      bind()
    })
    bind()
    observer.observe(root, { childList: true, subtree: true })

    return () => {
      if (hoverRafId) cancelAnimationFrame(hoverRafId)
      clearHideTimer()
      observer.disconnect()
      unbind()
    }
  })

  async function handleRefreshTitle() {
    const current = activeAction
    if (!current || isRefreshing) return
    isRefreshing = true
    clearHideTimer()

    try {
      const resolved = await refreshKnowledgeRefClient(
        current.ref.targetType,
        current.ref.targetId,
        locale,
      )
      if (!resolved) {
        onNotice?.("error", "Could not fetch latest title for this link.")
        return
      }
      if (resolved.status === "removed") {
        onNotice?.(
          "warning",
          `Referenced ${current.ref.targetType === "memo" ? "note" : "article"} was removed.`,
        )
        return
      }
      if (resolved.status === "unavailable" || !resolved.title.trim()) {
        onNotice?.("warning", "Referenced item is unavailable.")
        return
      }

      const nextToken = formatKnowledgeRefToken(current.ref.targetType, current.ref.targetId, {
        metaTitle: resolved.title,
        label: current.ref.label,
      })

      if (nextToken === current.ref.raw) {
        onNotice?.("info", "Link title is already up to date.")
        activeAction = null
        return
      }

      const updated = replaceKnowledgeRefAt(value, current.ref, nextToken)
      if (updated === null) {
        onNotice?.("warning", "Link position changed while refreshing — try again.")
        activeAction = null
        return
      }

      onChange(updated)
      onNotice?.("success", "Updated link reference title.")
      activeAction = null
    } finally {
      isRefreshing = false
    }
  }

  function handleReplace() {
    const current = activeAction
    if (!current || isRefreshing) return
    clearHideTimer()
    activeAction = null
    onRequestReplace(current.ref)
  }
</script>

<svelte:window
  onkeydown={(e) => {
    if (e.key === "Escape" && activeAction && !isRefreshing) {
      activeAction = null
    }
  }}
/>

<div
  bind:this={popoverEl}
  popover="manual"
  role="toolbar"
  aria-label="Knowledge link actions"
  class={["kg-ref-toolbar", activeAction && "is-open"]}
  aria-hidden={activeAction ? undefined : "true"}
  style:left={toolbarPos ? `${toolbarPos.left}px` : undefined}
  style:top={toolbarPos ? `${toolbarPos.top}px` : undefined}
  onpointerenter={() => {
    isPointerInsideToolbar = true
    clearHideTimer()
  }}
  onpointerleave={() => {
    isPointerInsideToolbar = false
    if (activeAction?.trigger === "hover") {
      scheduleHide("hover")
    }
  }}
>
  {#if activeAction}
    <button
      type="button"
      class="kg-ref-toolbar__btn"
      disabled={isRefreshing}
      title="Fetch latest title and update metadata in markdown"
      onmousedown={(e) => e.preventDefault()}
      onclick={() => void handleRefreshTitle()}
    >
      <span class="kg-ref-toolbar__icon" aria-hidden="true">{isRefreshing ? "⏳" : "↻"}</span>
      <span>{isRefreshing ? "Refreshing…" : "Refresh title"}</span>
    </button>

    <span class="kg-ref-toolbar__sep" aria-hidden="true"></span>

    <button
      type="button"
      class="kg-ref-toolbar__btn"
      disabled={isRefreshing}
      title="Replace with another note or article"
      onmousedown={(e) => e.preventDefault()}
      onclick={handleReplace}
    >
      <span class="kg-ref-toolbar__icon" aria-hidden="true">⇄</span>
      <span>Replace</span>
    </button>
  {/if}
</div>

<style>
  .kg-ref-toolbar {
    position: fixed;
    inset: auto;
    margin: 0;
    padding: 3px;
    border-radius: 9px;
    border: 1px solid var(--color-border, #d1d9e0);
    background: var(--color-surface, #ffffff);
    color: var(--color-primary, #1f2328);
    box-shadow:
      0 10px 26px rgba(15, 23, 42, 0.14),
      0 2px 6px rgba(15, 23, 42, 0.08);
    z-index: 1300;
    align-items: center;
    gap: 2px;
    white-space: nowrap;
  }

  .kg-ref-toolbar:not(.is-open) {
    display: none;
  }

  .kg-ref-toolbar.is-open,
  .kg-ref-toolbar:is(:popover-open, :global(.\:popover-open)) {
    display: inline-flex;
  }

  :global(html[data-theme="dark"]) .kg-ref-toolbar,
  :global(html.dark) .kg-ref-toolbar {
    background: #1e293b;
    color: #f8fafc;
    border-color: rgba(255, 255, 255, 0.14);
    box-shadow: 0 12px 28px rgba(0, 0, 0, 0.48);
  }

  .kg-ref-toolbar__btn {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    border: none;
    background: transparent;
    color: inherit;
    font-size: 0.76rem;
    font-weight: 500;
    line-height: 1;
    padding: 6px 8px;
    border-radius: 6px;
    cursor: pointer;
    transition: background-color 120ms ease;
  }

  .kg-ref-toolbar__btn:hover:not(:disabled) {
    background: var(--color-neutral, rgba(15, 23, 42, 0.07));
  }

  :global(html[data-theme="dark"]) .kg-ref-toolbar__btn:hover:not(:disabled),
  :global(html.dark) .kg-ref-toolbar__btn:hover:not(:disabled) {
    background: rgba(255, 255, 255, 0.1);
  }

  .kg-ref-toolbar__btn:disabled {
    opacity: 0.6;
    cursor: wait;
  }

  .kg-ref-toolbar__icon {
    font-size: 0.82rem;
    line-height: 1;
  }

  .kg-ref-toolbar__sep {
    width: 1px;
    height: 16px;
    background: var(--color-border, #d1d9e0);
    flex-shrink: 0;
  }

  :global(html[data-theme="dark"]) .kg-ref-toolbar__sep,
  :global(html.dark) .kg-ref-toolbar__sep {
    background: rgba(255, 255, 255, 0.14);
  }
</style>
