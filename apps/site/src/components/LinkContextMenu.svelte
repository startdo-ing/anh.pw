<script lang="ts">
  import { onMount } from "svelte"
  import {
    computeLinkMenuPosition,
    type LinkContextTarget,
  } from "../lib/notes/linkMenu"
  import { formatLinkDisplayHost } from "../lib/notes/linkPreview"
  import { toast } from "../lib/toast"
  import { closeDialogSmoothly, copyToClipboard, wireDialogDismiss } from "../lib/ui/overlay"

  interface Props {
    target: LinkContextTarget | null
    onClose: () => void
  }

  const { target, onClose }: Props = $props()

  let dialogEl = $state<HTMLDialogElement | null>(null)
  let menuListEl = $state<HTMLDivElement | null>(null)
  let failedImageRef = $state<object | null>(null)

  const detailImageSrc = $derived(
    target?.details?.image && failedImageRef !== target ? target.details.image : null,
  )
  const detailHost = $derived(target ? formatLinkDisplayHost(target.url) : "")

  const canNativeShare = $derived(
    typeof navigator !== "undefined" && typeof navigator.share === "function",
  )

  const menuPos = $derived.by(() => {
    if (!target || typeof window === "undefined") return null
    return computeLinkMenuPosition(target, {
      width: window.innerWidth,
      height: window.innerHeight,
    })
  })

  $effect(() => {
    const el = dialogEl
    if (!el) return
    if (target && !el.open) {
      el.showModal()
    } else if (!target && el.open) {
      void closeDialogSmoothly(el)
    }
  })

  onMount(() => {
    if (!dialogEl) return
    return wireDialogDismiss(dialogEl, () => {
      onClose()
    })
  })

  function closeImmediately() {
    if (dialogEl?.open) {
      dialogEl.close()
    } else {
      onClose()
    }
  }

  function requestClose() {
    if (dialogEl?.open) {
      void closeDialogSmoothly(dialogEl)
    } else {
      onClose()
    }
  }

  async function handleCopyLink() {
    if (!target) return
    const url = target.url
    // Start clipboard write synchronously inside tap gesture before closing dialog (iOS Safari requirement).
    const copyPromise = copyToClipboard(url)
    requestClose()
    const ok = await copyPromise
    if (ok) {
      toast.success("Copied link to clipboard!")
    } else {
      toast.error("Failed to copy link")
    }
  }

  async function handleShareLink() {
    if (!target) return
    const { url, label } = target
    const shareTitle = label && label !== url ? label : undefined

    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      // Invoke navigator.share synchronously before closing dialog to preserve transient user activation.
      const sharePromise = navigator.share({
        ...(shareTitle ? { title: shareTitle } : {}),
        url,
      })
      closeImmediately()
      try {
        await sharePromise
        return
      } catch (err) {
        if ((err as Error)?.name === "AbortError") return
      }
      if (await copyToClipboard(url)) {
        toast.success("Copied link to clipboard!")
      } else {
        toast.error("Failed to share link")
      }
      return
    }

    const copyPromise = copyToClipboard(url)
    closeImmediately()
    if (await copyPromise) {
      toast.success("Web Share unavailable — copied link instead!")
    } else {
      toast.error("Failed to share link")
    }
  }

  function handleMenuKeydown(e: KeyboardEvent) {
    if (!menuListEl) return
    const items = Array.from(menuListEl.querySelectorAll<HTMLElement>('[role="menuitem"]'))
    if (items.length === 0) return

    const currentIndex = items.indexOf(document.activeElement as HTMLElement)
    let nextIndex = -1

    if (e.key === "ArrowDown") {
      nextIndex = currentIndex < items.length - 1 ? currentIndex + 1 : 0
    } else if (e.key === "ArrowUp") {
      nextIndex = currentIndex > 0 ? currentIndex - 1 : items.length - 1
    } else if (e.key === "Home") {
      nextIndex = 0
    } else if (e.key === "End") {
      nextIndex = items.length - 1
    }

    if (nextIndex !== -1) {
      e.preventDefault()
      items[nextIndex]?.focus()
    }
  }
</script>

<dialog
  bind:this={dialogEl}
  closedby="any"
  class="link-context-dialog"
  aria-labelledby="link-context-url"
  style:left={menuPos ? `${menuPos.left}px` : undefined}
  style:top={menuPos && menuPos.top !== null ? `${menuPos.top}px` : undefined}
  style:bottom={menuPos && menuPos.bottom !== null ? `${menuPos.bottom}px` : undefined}
  style:width={menuPos ? `${menuPos.width}px` : undefined}
  style:max-height={menuPos ? `${menuPos.maxHeight}px` : undefined}
  style:transform-origin={menuPos ? (menuPos.bottom !== null ? "bottom center" : "top center") : undefined}
>
  {#if target}
    <div class="link-context-panel">
      <div class="link-context-header">
        <span class="link-context-badge" aria-hidden="true">🔗</span>
        <span id="link-context-url" class="link-context-url" title={target.url}>
          {target.url}
        </span>
      </div>

      <div
        bind:this={menuListEl}
        class="link-context-list"
        role="menu"
        aria-label="Link actions"
        tabindex="-1"
        onkeydown={handleMenuKeydown}
      >
        <button
          type="button"
          class="link-context-item"
          role="menuitem"
          onclick={handleCopyLink}
        >
          <span class="link-context-icon" aria-hidden="true">📋</span>
          <span class="link-context-text">
            <span class="link-context-title">Copy link</span>
            <span class="link-context-desc">Copy URL to clipboard</span>
          </span>
        </button>

        <button
          type="button"
          class="link-context-item"
          role="menuitem"
          onclick={handleShareLink}
        >
          <span class="link-context-icon" aria-hidden="true">📤</span>
          <span class="link-context-text">
            <span class="link-context-title">Share link</span>
            <span class="link-context-desc">
              {canNativeShare ? "Share via system sheet" : "Copy link (share sheet unavailable)"}
            </span>
          </span>
        </button>

        <a
          href={target.url}
          target="_blank"
          rel="noopener noreferrer"
          class="link-context-item"
          role="menuitem"
          onclick={closeImmediately}
        >
          <span class="link-context-icon" aria-hidden="true">↗</span>
          <span class="link-context-text">
            <span class="link-context-title">Open link</span>
            <span class="link-context-desc">Open in browser</span>
          </span>
        </a>
      </div>

      {#if target.details}
        <div class="link-context-details" aria-label="Link preview details">
          {#if detailImageSrc}
            <div class="link-context-details-media">
              <img
                src={detailImageSrc}
                alt={target.details.title || detailHost || "Link preview"}
                loading="lazy"
                decoding="async"
                referrerpolicy="no-referrer"
                onerror={() => {
                  failedImageRef = target
                }}
              />
            </div>
          {/if}
          <div class="link-context-details-body">
            <div class="link-context-details-host">{detailHost}</div>
            {#if target.details.title}
              <div class="link-context-details-title">{target.details.title}</div>
            {/if}
            {#if target.details.description}
              <p class="link-context-details-desc">{target.details.description}</p>
            {/if}
          </div>
        </div>
      {/if}
    </div>
  {/if}
</dialog>

<style>
  .link-context-dialog {
    position: fixed;
    inset: auto;
    margin: 0;
    padding: 0;
    max-width: none;
    max-height: none;
    border-radius: 14px;
    border: 1px solid var(--color-border, #e2e8f0);
    background: var(--color-surface, #ffffff);
    color: var(--color-primary, #0f172a);
    box-shadow:
      0 14px 36px rgba(15, 23, 42, 0.18),
      0 3px 10px rgba(15, 23, 42, 0.08);
    overflow: hidden;

    opacity: 0;
    transition-property: opacity, transform, display, overlay;
    transition-duration: 160ms;
    transition-timing-function: var(--ease-out);
    transition-behavior: allow-discrete;
  }

  @media (prefers-reduced-motion: no-preference) {
    .link-context-dialog {
      transform: scale(0.96);
    }
  }

  :is(.link-context-dialog[open]):where(:not([data-closing])) {
    opacity: 1;
    transform: scale(1);

    @starting-style {
      opacity: 0;
      @media (prefers-reduced-motion: no-preference) {
        transform: scale(0.96);
      }
    }
  }

  .link-context-dialog::backdrop {
    background: rgba(15, 23, 42, 0.24);
    backdrop-filter: blur(2px);
    opacity: 0;
    transition-property: opacity, display, overlay;
    transition-duration: 0.16s;
    transition-timing-function: ease;
    transition-behavior: allow-discrete;
  }

  :is(.link-context-dialog[open]):where(:not([data-closing]))::backdrop {
    opacity: 1;
    @starting-style {
      opacity: 0;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .link-context-dialog,
    .link-context-dialog::backdrop {
      transition-duration: 0.05s;
      transform: none;
    }
  }

  :global(html[data-theme="dark"]) .link-context-dialog,
  :global(html.dark) .link-context-dialog {
    background: #1e293b;
    color: #f8fafc;
    border-color: rgba(255, 255, 255, 0.14);
    box-shadow: 0 16px 38px rgba(0, 0, 0, 0.5);
  }

  .link-context-panel {
    display: flex;
    flex-direction: column;
    max-height: inherit;
    overflow-y: auto;
    overscroll-behavior: contain;
  }

  .link-context-header {
    display: flex;
    align-items: flex-start;
    gap: 0.5rem;
    padding: 0.6rem 0.75rem 0.55rem;
    border-bottom: 1px solid var(--color-border, #e2e8f0);
    background: color-mix(in srgb, var(--color-secondary, #64748b) 5%, transparent);
  }

  :global(html[data-theme="dark"]) .link-context-header,
  :global(html.dark) .link-context-header {
    border-bottom-color: rgba(255, 255, 255, 0.09);
    background: rgba(255, 255, 255, 0.03);
  }

  .link-context-badge {
    font-size: 0.8rem;
    line-height: 1.35;
    flex-shrink: 0;
  }

  .link-context-url {
    font-size: 0.76rem;
    line-height: 1.35;
    color: var(--color-secondary, #64748b);
    word-break: break-all;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }

  :global(html[data-theme="dark"]) .link-context-url,
  :global(html.dark) .link-context-url {
    color: #94a3b8;
  }

  .link-context-list {
    display: flex;
    flex-direction: column;
    gap: 0.15rem;
    padding: 0.35rem;
  }

  .link-context-item,
  button.link-context-item,
  a.link-context-item {
    width: 100% !important;
    display: flex !important;
    align-items: center !important;
    gap: 0.65rem !important;
    padding: 0.55rem 0.65rem !important;
    border: none !important;
    border-radius: 9px !important;
    background: transparent !important;
    color: var(--color-primary, #0f172a) !important;
    text-align: left !important;
    text-decoration: none !important;
    font-family: inherit !important;
    font-weight: 500 !important;
    white-space: normal !important;
    cursor: pointer !important;
    transform: none !important;
    filter: none !important;
    opacity: 1 !important;
    touch-action: manipulation;
    user-select: none;
    -webkit-user-select: none;
    -webkit-touch-callout: none;
    transition:
      background-color 120ms var(--ease-out),
      transform var(--duration-press) var(--ease-out) !important;
  }

  :global(html[data-theme="dark"]) .link-context-item,
  :global(html[data-theme="dark"]) button.link-context-item,
  :global(html[data-theme="dark"]) a.link-context-item,
  :global(html.dark) .link-context-item,
  :global(html.dark) button.link-context-item,
  :global(html.dark) a.link-context-item {
    color: #f8fafc !important;
  }

  @media (hover: hover) and (pointer: fine) {
    .link-context-item:hover,
    button.link-context-item:hover,
    a.link-context-item:hover {
      background: color-mix(in srgb, var(--color-secondary, #64748b) 9%, transparent) !important;
    }
  }

  .link-context-item:active,
  button.link-context-item:active,
  a.link-context-item:active,
  .link-context-item:global(.is-pressed),
  button.link-context-item:global(.is-pressed),
  a.link-context-item:global(.is-pressed) {
    background: color-mix(in srgb, var(--color-secondary, #64748b) 14%, transparent) !important;
    transform: scale(0.985) !important;
  }

  .link-context-item:focus-visible,
  button.link-context-item:focus-visible,
  a.link-context-item:focus-visible {
    outline: 2px solid var(--color-tertiary) !important;
    outline-offset: -2px !important;
  }

  .link-context-icon {
    width: 1.8rem;
    height: 1.8rem;
    flex-shrink: 0;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: 8px;
    font-size: 0.92rem;
    line-height: 1;
    background: color-mix(in srgb, var(--color-secondary, #64748b) 10%, transparent);
  }

  .link-context-text {
    display: flex;
    flex-direction: column;
    gap: 0.08rem;
    min-width: 0;
    flex: 1 1 auto;
  }

  .link-context-title {
    font-size: 0.88rem;
    font-weight: 600;
    line-height: 1.25;
    color: inherit;
  }

  .link-context-desc {
    font-size: 0.74rem;
    font-weight: 400;
    line-height: 1.25;
    color: var(--color-secondary, #64748b);
  }

  :global(html[data-theme="dark"]) .link-context-desc,
  :global(html.dark) .link-context-desc {
    color: #94a3b8;
  }

  .link-context-details {
    border-top: 1px solid var(--color-border, #e2e8f0);
    background: color-mix(in srgb, var(--color-secondary, #64748b) 4%, transparent);
    display: flex;
    flex-direction: column;
  }

  :global(html[data-theme="dark"]) .link-context-details,
  :global(html.dark) .link-context-details {
    border-top-color: rgba(255, 255, 255, 0.09);
    background: rgba(255, 255, 255, 0.02);
  }

  .link-context-details-media {
    width: 100%;
    max-height: 140px;
    overflow: hidden;
    border-bottom: 1px solid color-mix(in srgb, var(--color-border, #e2e8f0) 75%, transparent);
  }

  :global(html[data-theme="dark"]) .link-context-details-media,
  :global(html.dark) .link-context-details-media {
    border-bottom-color: rgba(255, 255, 255, 0.08);
  }

  .link-context-details-media img {
    display: block;
    width: 100%;
    max-height: 140px;
    object-fit: cover;
  }

  .link-context-details-body {
    padding: 0.6rem 0.75rem 0.7rem;
    display: flex;
    flex-direction: column;
    gap: 0.22rem;
  }

  .link-context-details-host {
    font-size: 0.68rem;
    font-weight: 600;
    color: var(--color-tertiary);
    letter-spacing: 0.01em;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  :global(html[data-theme="dark"]) .link-context-details-host,
  :global(html.dark) .link-context-details-host {
    color: var(--color-tertiary);
  }

  .link-context-details-title {
    font-size: 0.84rem;
    font-weight: 700;
    line-height: 1.3;
    color: inherit;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }

  .link-context-details-desc {
    margin: 0;
    font-size: 0.74rem;
    line-height: 1.4;
    color: var(--color-secondary, #64748b);
    display: -webkit-box;
    -webkit-line-clamp: 3;
    line-clamp: 3;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }

  :global(html[data-theme="dark"]) .link-context-details-desc,
  :global(html.dark) .link-context-details-desc {
    color: #cbd5e1;
  }
</style>
