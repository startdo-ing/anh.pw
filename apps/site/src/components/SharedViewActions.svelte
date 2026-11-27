<script lang="ts">
  import { toast } from "../lib/toast"
  import { copyToClipboard } from "../lib/ui/overlay"

  interface Props {
    shareUrl: string
    copyLinkLabel: string
    linkCopiedToast: string
    originHref?: string
    originLabel?: string
  }

  const {
    shareUrl,
    copyLinkLabel,
    linkCopiedToast,
    originHref = "/",
    originLabel = "anh.pw",
  }: Props = $props()

  let copied = $state(false)
  let resetTimer: ReturnType<typeof setTimeout> | null = null

  $effect(() => {
    return () => {
      if (resetTimer) clearTimeout(resetTimer)
    }
  })

  async function handleCopyLink() {
    if (await copyToClipboard(shareUrl)) {
      copied = true
      toast.success(linkCopiedToast)
      if (resetTimer) clearTimeout(resetTimer)
      resetTimer = setTimeout(() => {
        copied = false
      }, 1800)
    }
  }
</script>

<div class="shared-view-actions">
  <button
    type="button"
    class="shared-view-btn"
    data-copied={copied ? "true" : undefined}
    onclick={handleCopyLink}
  >
    <span aria-hidden="true">{copied ? "✓" : "🔗"}</span>
    <span>{copyLinkLabel}</span>
  </button>

  <a href={originHref} class="shared-view-origin">
    <span>{originLabel}</span>
    <span aria-hidden="true">↗</span>
  </a>
</div>

<style>
  .shared-view-actions {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;
    padding-top: 18px;
    border-top: 1px solid color-mix(in srgb, var(--color-border) 75%, transparent);
  }

  .shared-view-btn {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 6px 12px;
    border-radius: 999px;
    border: 1px solid var(--color-border);
    background: color-mix(in srgb, var(--color-surface) 78%, transparent);
    color: var(--color-primary);
    font-size: 0.78rem;
    font-weight: 500;
    cursor: pointer;
    transition:
      border-color var(--t-fast),
      color var(--t-fast),
      background var(--t-fast);
  }

  .shared-view-btn:hover,
  .shared-view-btn[data-copied="true"] {
    border-color: var(--color-tertiary);
    color: var(--color-tertiary);
  }

  .shared-view-origin {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-size: 0.78rem;
    font-weight: 500;
    color: var(--color-secondary);
    text-decoration: none;
    transition: color var(--t-fast);
  }

  .shared-view-origin:hover {
    color: var(--color-tertiary);
  }
</style>
