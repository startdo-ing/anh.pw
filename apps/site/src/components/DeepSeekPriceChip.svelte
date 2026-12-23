<script lang="ts">
  import { createTranslator, type Locale } from "../lib/i18n"
  import {
    formatCountdown,
    getDeepSeekPriceSnapshot,
  } from "../lib/deepseek/pricingSchedule"

  interface Props {
    locale: Locale
    onclick: () => void
  }

  const { locale, onclick }: Props = $props()
  const t = $derived(createTranslator(locale).t)

  let nowMs = $state(Date.now())
  const snapshot = $derived(getDeepSeekPriceSnapshot(new Date(nowMs)))
  const remaining = $derived(formatCountdown(snapshot.msUntilChange))
  const statusLabel = $derived(snapshot.kind === "peak" ? t("quick.peak") : t("quick.offpeak"))
  const title = $derived(
    t("quick.openTitle", {
      status: statusLabel,
      remaining,
    }),
  )

  $effect(() => {
    const timer = window.setInterval(() => {
      nowMs = Date.now()
    }, 15_000)
    return () => window.clearInterval(timer)
  })
</script>

<button
  type="button"
  class="deepseek-price-chip"
  data-rate={snapshot.kind}
  aria-label={t("quick.openAria", { status: statusLabel, remaining })}
  {title}
  {onclick}
>
  <span class="deepseek-price-chip__dot" aria-hidden="true"></span>
  <span class="deepseek-price-chip__status">{statusLabel}</span>
  <span class="deepseek-price-chip__remaining">{remaining}</span>
  <kbd class="deepseek-price-chip__kbd" aria-hidden="true">Q</kbd>
</button>

<style>
  .deepseek-price-chip {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.35rem;
    height: 34px;
    box-sizing: border-box;
    padding: 0 0.65rem;
    border-radius: 8px;
    border: 1px solid color-mix(in srgb, var(--color-border, #cbd5e1) 85%, transparent);
    background: color-mix(in srgb, var(--color-secondary, #64748b) 8%, transparent);
    color: var(--color-primary, #0f172a);
    font-size: 0.8rem;
    font-weight: 600;
    font-family: inherit;
    cursor: pointer;
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
    transition:
      background-color 150ms ease,
      border-color 150ms ease,
      color 150ms ease,
      transform 120ms ease;
  }

  .deepseek-price-chip:hover {
    background: var(--color-tertiary-soft);
    border-color: var(--color-tertiary);
    color: var(--color-tertiary);
  }

  .deepseek-price-chip:active {
    transform: scale(0.96);
  }

  .deepseek-price-chip:focus-visible {
    outline: 2px solid var(--color-tertiary, #b55c4d);
    outline-offset: 2px;
  }

  .deepseek-price-chip__dot {
    width: 0.5rem;
    height: 0.5rem;
    border-radius: 999px;
    background: #2f7d4a;
    box-shadow: 0 0 0 3px color-mix(in srgb, #2f7d4a 18%, transparent);
  }

  .deepseek-price-chip[data-rate="peak"] .deepseek-price-chip__dot {
    background: #b45309;
    box-shadow: 0 0 0 3px color-mix(in srgb, #b45309 18%, transparent);
  }

  .deepseek-price-chip[data-rate="peak"] {
    border-color: color-mix(in srgb, #b45309 35%, var(--color-border, #cbd5e1));
  }

  .deepseek-price-chip__remaining,
  .deepseek-price-chip__kbd {
    color: var(--color-secondary, #706a60);
    font-weight: 600;
  }

  .deepseek-price-chip__kbd {
    font-size: 0.68rem;
    border: 1px solid color-mix(in srgb, var(--color-border, #cbd5e1) 90%, transparent);
    border-radius: 4px;
    padding: 0 0.28rem;
    line-height: 1.3;
  }

  :global(html[data-theme="dark"]) .deepseek-price-chip,
  :global(html.dark) .deepseek-price-chip {
    background: var(--color-surface-subtle);
    color: var(--color-primary);
    border-color: var(--color-border-strong);
  }

  @media (max-width: 1360px) {
    .deepseek-price-chip__kbd {
      display: none;
    }
  }

  @media (max-width: 679px) {
    .deepseek-price-chip {
      height: 34px;
      padding: 0 0.42rem;
      font-size: 0.72rem;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .deepseek-price-chip {
      transition: none;
    }
  }
</style>
