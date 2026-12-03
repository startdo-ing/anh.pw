<script lang="ts">
  import { onDestroy } from "svelte"
  import { toast } from "../lib/toast"
  import { copyToClipboard } from "../lib/ui/overlay"

  interface Props {
    title: string
    text?: string | null
    url?: string
    shareLabel?: string
    copiedLabel?: string
  }

  const {
    title,
    text = null,
    url,
    shareLabel = "Share",
    copiedLabel = "Copied page link!",
  }: Props = $props()

  let copied = $state(false)
  let restoreTimer: ReturnType<typeof setTimeout> | undefined

  const ariaLabel = $derived(copied ? copiedLabel : shareLabel)

  function triggerCopiedFeedback() {
    copied = true
    if (restoreTimer) clearTimeout(restoreTimer)
    restoreTimer = setTimeout(() => {
      copied = false
      restoreTimer = undefined
    }, 2000)
  }

  async function handleShare(event: MouseEvent) {
    event.preventDefault()
    event.stopPropagation()

    const shareUrl = url || (typeof window !== "undefined" ? window.location.href : "")
    const shareTitle = title || (typeof document !== "undefined" ? document.title : "")
    const shareText = text || shareTitle

    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share({
          title: shareTitle,
          text: shareText,
          url: shareUrl,
        })
        return
      } catch (err) {
        if ((err as Error)?.name === "AbortError") {
          return
        }
      }
    }

    if (await copyToClipboard(shareUrl)) {
      toast.success(copiedLabel)
      triggerCopiedFeedback()
    }
  }

  onDestroy(() => {
    if (restoreTimer) clearTimeout(restoreTimer)
  })
</script>

<button
  type="button"
  class="share-button hit-area"
  aria-label={ariaLabel}
  title={ariaLabel}
  onclick={handleShare}
>
  <span class="share-button__icon t-icon-swap" data-state={copied ? "b" : "a"}>
    <span class="t-icon" data-icon="a" aria-hidden="true">
      <svg
        viewBox="0 0 24 24"
        width="16"
        height="16"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
      >
        <circle cx="18" cy="5" r="3" />
        <circle cx="6" cy="12" r="3" />
        <circle cx="18" cy="19" r="3" />
        <line x1="8.59" y1="13.51" x2="15.42" y2="17.49" />
        <line x1="15.41" y1="6.51" x2="8.59" y2="10.49" />
      </svg>
    </span>
    <span class="t-icon" data-icon="b" aria-hidden="true">
      <svg
        viewBox="0 0 24 24"
        width="16"
        height="16"
        fill="none"
        stroke="currentColor"
        stroke-width="2.5"
        stroke-linecap="round"
        stroke-linejoin="round"
      >
        <polyline points="20 6 9 17 4 12" />
      </svg>
    </span>
  </span>
  {#if copied}
    <span class="share-tooltip" role="status">{copiedLabel}</span>
  {/if}
</button>

<style>
  .share-button {
    --share-hit-size: 34px;
    flex-shrink: 0;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    position: relative;
    vertical-align: middle;
    width: var(--share-hit-size);
    height: var(--share-hit-size);
    padding: 0;
    border-radius: var(--radius-full, 9999px);
    border: 1px solid var(--color-border);
    background: var(--color-surface);
    color: var(--color-secondary);
    cursor: pointer;
    line-height: 1;
    transition:
      color 150ms ease,
      background-color 150ms ease,
      border-color 150ms ease,
      box-shadow 150ms ease,
      transform var(--duration-press) var(--ease-out);
    box-shadow: var(--shadow-sm, 0 1px 2px rgba(0, 0, 0, 0.04));
  }

  @media (hover: hover) and (pointer: fine) {
    .share-button:hover {
      color: var(--color-tertiary);
      border-color: var(--color-tertiary);
      background: color-mix(in srgb, var(--color-tertiary) 10%, var(--color-surface));
      box-shadow: var(--shadow-md, 0 2px 4px rgba(0, 0, 0, 0.08));
    }
  }

  .share-button:active,
  .share-button.is-pressed {
    transform: scale(0.96);
  }

  .share-button:focus-visible {
    outline: 2px solid var(--color-tertiary);
    outline-offset: 2px;
  }

  .share-button__icon {
    display: inline-grid;
    width: 16px;
    height: 16px;
  }

  .t-icon-swap {
    position: relative;
  }

  .t-icon-swap .t-icon {
    grid-area: 1 / 1;
    display: flex;
    align-items: center;
    justify-content: center;
    transition:
      opacity 180ms var(--ease-out),
      filter 180ms var(--ease-out),
      transform 180ms var(--ease-out);
  }

  .t-icon-swap[data-state="a"] .t-icon[data-icon="a"],
  .t-icon-swap[data-state="b"] .t-icon[data-icon="b"] {
    opacity: 1;
    filter: blur(0);
    transform: scale(1);
  }

  .t-icon-swap[data-state="a"] .t-icon[data-icon="b"],
  .t-icon-swap[data-state="b"] .t-icon[data-icon="a"] {
    opacity: 0;
    filter: blur(2px);
    transform: scale(0.85);
  }

  .share-tooltip {
    position: absolute;
    bottom: calc(100% + 8px);
    left: 50%;
    transform: translate(-50%, 0) scale(1);
    transform-origin: bottom center;
    padding: 4px 8px;
    font-size: 0.75rem;
    font-weight: 600;
    line-height: 1.2;
    white-space: nowrap;
    border-radius: var(--radius-sm, 4px);
    background: var(--color-primary);
    color: var(--color-bg);
    pointer-events: none;
    box-shadow: var(--shadow-md, 0 4px 6px -1px rgba(0, 0, 0, 0.15));
    z-index: 10;
    opacity: 1;
    transition:
      opacity 150ms var(--ease-out),
      transform 150ms var(--ease-out);

    @starting-style {
      opacity: 0;
      transform: translate(-50%, 4px) scale(0.95);
    }
  }

  .share-tooltip::after {
    content: "";
    position: absolute;
    top: 100%;
    left: 50%;
    transform: translateX(-50%);
    border: 4px solid transparent;
    border-top-color: var(--color-primary);
  }

  @media (prefers-reduced-motion: reduce) {
    .t-icon-swap .t-icon {
      transition: opacity 140ms ease;
    }
    .t-icon-swap[data-state="a"] .t-icon[data-icon="b"],
    .t-icon-swap[data-state="b"] .t-icon[data-icon="a"] {
      filter: none;
      transform: none;
    }
    .share-button {
      transition: color 150ms ease, background-color 150ms ease, border-color 150ms ease;
    }
    .share-button:active,
    .share-button.is-pressed {
      transform: none;
    }
    .share-tooltip {
      transition: opacity 140ms ease;
      @starting-style {
        opacity: 0;
        transform: translate(-50%, 0);
      }
    }
  }
</style>
