<script lang="ts">
  import { toast } from "../lib/toast"
  import { copyToClipboard } from "../lib/ui/overlay"

  interface Props {
    label: string
    copiedLabel: string
  }

  const { label, copiedLabel }: Props = $props()

  let copied = $state(false)
  let resetTimer: ReturnType<typeof setTimeout> | null = null

  $effect(() => {
    return () => {
      if (resetTimer) clearTimeout(resetTimer)
    }
  })

  async function handleCopy() {
    if (typeof window === "undefined") return
    const ok = await copyToClipboard(window.location.href)
    if (!ok) return
    copied = true
    toast.success(copiedLabel)
    if (resetTimer) clearTimeout(resetTimer)
    resetTimer = setTimeout(() => {
      copied = false
    }, 1800)
  }
</script>

<button
  type="button"
  class="header-share-btn"
  data-variant="ghost"
  data-copied={copied ? "true" : undefined}
  onclick={handleCopy}
  aria-label={label}
  title={label}
>
  {#if copied}
    <svg
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      stroke-width="2.2"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path d="M20 6 9 17l-5-5" />
    </svg>
  {:else}
    <svg
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
      <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
    </svg>
  {/if}
</button>

<style>
  .header-share-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 6px 8px;
    color: var(--color-secondary);
    transition:
      color 150ms ease,
      background-color 150ms ease,
      transform var(--duration-press) var(--ease-out);
  }

  @media (hover: hover) and (pointer: fine) {
    .header-share-btn:hover {
      color: var(--color-primary);
    }
  }

  .header-share-btn[data-copied="true"] {
    color: var(--color-tertiary);
  }

  @media (prefers-reduced-motion: reduce) {
    .header-share-btn {
      transition: color 150ms ease, background-color 150ms ease;
    }
  }
</style>
