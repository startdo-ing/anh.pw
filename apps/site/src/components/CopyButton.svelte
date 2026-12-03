<script lang="ts">
  import { onDestroy } from "svelte"
  import { toast } from "../lib/toast"
  import { copyToClipboard } from "../lib/ui/overlay"

  interface Props {
    value: string
    copyLabel?: string
    copiedLabel?: string
    restoreMs?: number
    variant?: "ghost" | "circle"
    toastMessage?: string
    showTooltip?: boolean
  }

  const {
    value,
    copyLabel = "Copy",
    copiedLabel = "Copied",
    restoreMs = 2000,
    variant = "ghost",
    toastMessage,
    showTooltip = false,
  }: Props = $props()

  let copied = $state(false)
  let restoreTimer: ReturnType<typeof setTimeout> | undefined

  const ariaLabel = $derived(copied ? copiedLabel : copyLabel)
  const iconSize = $derived(variant === "circle" ? 15 : 12)

  async function handleClick(event: MouseEvent) {
    event.preventDefault()
    event.stopPropagation()

    const ok = await copyToClipboard(value)
    if (!ok) return
    copied = true
    if (toastMessage) {
      toast.success(toastMessage)
    }
    if (restoreTimer) clearTimeout(restoreTimer)
    restoreTimer = setTimeout(() => {
      copied = false
      restoreTimer = undefined
    }, restoreMs)
  }

  onDestroy(() => {
    if (restoreTimer) clearTimeout(restoreTimer)
  })
</script>

<span class="copy-button-wrap" data-variant={variant}>
  <button
    type="button"
    class="copy-button hit-area"
    data-variant={variant}
    data-copied={copied ? "true" : undefined}
    aria-label={ariaLabel}
    title={ariaLabel}
    onclick={handleClick}
  >
    <span class="copy-button__icon t-icon-swap" data-state={copied ? "b" : "a"}>
      <span class="t-icon" data-icon="a" aria-hidden="true">
        <svg viewBox="0 0 24 24" width={iconSize} height={iconSize} fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
          <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
        </svg>
      </span>
      <span class="t-icon" data-icon="b" aria-hidden="true">
        <svg viewBox="0 0 24 24" width={iconSize} height={iconSize} fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M20 6L9 17l-5-5" />
        </svg>
      </span>
    </span>
  </button>
  {#if showTooltip}
    <span class="copy-tooltip" data-visible={copied ? "true" : undefined} role="status">
      {copied ? copiedLabel : ""}
    </span>
  {/if}
</span>

<style>
  .copy-button-wrap {
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }

  .copy-button {
    --copy-hit-size: 30px;
    flex-shrink: 0;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-inline-size: var(--copy-hit-size);
    min-block-size: var(--copy-hit-size);
    padding: 0;
    margin: 0;
    border: none;
    background: transparent;
    color: var(--color-secondary);
    cursor: pointer;
    line-height: 1;
    transition:
      color 150ms ease,
      background-color 150ms ease,
      border-color 150ms ease,
      box-shadow 150ms ease,
      transform var(--duration-press) var(--ease-out);
  }

  @media (hover: hover) and (pointer: fine) {
    .copy-button:hover {
      color: var(--color-tertiary);
    }
  }

  .copy-button:active,
  .copy-button.is-pressed {
    transform: scale(0.95);
  }

  .copy-button[data-variant="circle"] {
    --copy-hit-size: 34px;
    border-radius: var(--radius-full, 9999px);
    border: 1px solid var(--color-border);
    background: var(--color-surface);
    box-shadow: var(--shadow-sm, 0 1px 2px rgba(0, 0, 0, 0.04));
  }

  @media (hover: hover) and (pointer: fine) {
    .copy-button[data-variant="circle"]:hover {
      color: var(--color-tertiary);
      border-color: var(--color-tertiary);
      background: color-mix(in srgb, var(--color-tertiary) 10%, var(--color-surface));
      box-shadow: var(--shadow-md, 0 2px 4px rgba(0, 0, 0, 0.08));
    }
  }

  .copy-button[data-variant="circle"]:focus-visible {
    outline: 2px solid var(--color-tertiary);
    outline-offset: 2px;
  }

  .copy-button[data-copied="true"] {
    color: #059669;
  }

  .copy-button[data-variant="circle"][data-copied="true"] {
    border-color: #10b981;
    background: color-mix(in srgb, #10b981 12%, var(--color-surface));
  }

  .copy-button__icon {
    display: inline-grid;
    width: 12px;
    height: 12px;
  }

  .copy-button[data-variant="circle"] .copy-button__icon {
    width: 15px;
    height: 15px;
  }

  .copy-tooltip {
    position: absolute;
    bottom: calc(100% + 8px);
    left: 50%;
    transform: translate(-50%, 4px);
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
    opacity: 0;
    transform-origin: bottom center;
    transition:
      opacity 150ms var(--ease-out),
      transform 150ms var(--ease-out);
  }

  .copy-tooltip[data-visible="true"] {
    opacity: 1;
    transform: translate(-50%, 0);
  }

  .copy-tooltip::after {
    content: "";
    position: absolute;
    top: 100%;
    left: 50%;
    transform: translateX(-50%);
    border: 4px solid transparent;
    border-top-color: var(--color-primary);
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

  @media (prefers-reduced-motion: reduce) {
    .t-icon-swap .t-icon {
      transition: opacity 140ms ease;
    }
    .t-icon-swap[data-state="a"] .t-icon[data-icon="b"],
    .t-icon-swap[data-state="b"] .t-icon[data-icon="a"] {
      filter: none;
      transform: none;
    }
    .copy-button {
      transition: color 150ms ease, background-color 150ms ease, border-color 150ms ease;
    }
    .copy-button:active,
    .copy-button.is-pressed {
      transform: none;
    }
    .copy-tooltip {
      transition: opacity 140ms ease;
    }
  }
</style>
