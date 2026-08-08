<script lang="ts">
  import { onDestroy } from "svelte"

  interface Props {
    value: string
    copyLabel?: string
    copiedLabel?: string
    restoreMs?: number
  }

  const {
    value,
    copyLabel = "Copy",
    copiedLabel = "Copied",
    restoreMs = 2000,
  }: Props = $props()

  let copied = $state(false)
  let restoreTimer: ReturnType<typeof setTimeout> | undefined

  const ariaLabel = $derived(copied ? copiedLabel : copyLabel)

  async function copyToClipboard(text: string) {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return
    }

    const textarea = document.createElement("textarea")
    textarea.value = text
    textarea.setAttribute("readonly", "")
    textarea.style.position = "fixed"
    textarea.style.left = "-9999px"
    document.body.appendChild(textarea)
    textarea.select()
    document.execCommand("copy")
    document.body.removeChild(textarea)
  }

  async function handleClick(event: MouseEvent) {
    event.preventDefault()
    event.stopPropagation()

    try {
      await copyToClipboard(value)
      copied = true
      if (restoreTimer) clearTimeout(restoreTimer)
      restoreTimer = setTimeout(() => {
        copied = false
        restoreTimer = undefined
      }, restoreMs)
    } catch {
      // Clipboard unavailable — leave icon unchanged.
    }
  }

  onDestroy(() => {
    if (restoreTimer) clearTimeout(restoreTimer)
  })
</script>

<button
  type="button"
  class="copy-button hit-area"
  aria-label={ariaLabel}
  title={ariaLabel}
  onclick={handleClick}
>
  <span class="copy-button__icon t-icon-swap" data-state={copied ? "b" : "a"}>
    <span class="t-icon" data-icon="a" aria-hidden="true">
      <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2">
        <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
        <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
      </svg>
    </span>
    <span class="t-icon" data-icon="b" aria-hidden="true">
      <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2">
        <path d="M20 6L9 17l-5-5" />
      </svg>
    </span>
  </span>
</button>

<style>
  .copy-button {
    --copy-hit-size: 30px;
    flex-shrink: 0;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: var(--copy-hit-size);
    height: var(--copy-hit-size);
    padding: 0;
    margin: 0;
    border: none;
    background: transparent;
    color: var(--color-secondary);
    cursor: pointer;
    line-height: 1;
    transition: color 0.15s ease;
  }

  .copy-button:hover {
    color: var(--color-tertiary);
  }

  .copy-button__icon {
    display: inline-grid;
    width: 12px;
    height: 12px;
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
      opacity 200ms ease-in-out,
      filter 200ms ease-in-out,
      transform 200ms ease-in-out;
    will-change: opacity, filter, transform;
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
    transform: scale(0.25);
  }

  @media (prefers-reduced-motion: reduce) {
    .t-icon-swap .t-icon {
      transition: none;
    }
  }
</style>
