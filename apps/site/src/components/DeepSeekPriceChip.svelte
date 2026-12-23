<script lang="ts">
  import { createTranslator, type Locale } from "../lib/i18n"
  import {
    formatCountdown,
    getDeepSeekPriceSnapshot,
  } from "../lib/deepseek/pricingSchedule"
  import RateDialCanvas from "./RateDialCanvas.svelte"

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
  class="rate-instrument"
  data-rate={snapshot.kind}
  aria-label={t("quick.openAria", { status: statusLabel, remaining })}
  {title}
  {onclick}
>
  <RateDialCanvas
    vietnam={snapshot.vietnam}
    windows={snapshot.todayPeakWindowsVietnam}
    kind={snapshot.kind}
    size={32}
  />
  <span class="rate-instrument__readout">
    <span class="rate-instrument__status">{statusLabel}</span>
    <span class="rate-instrument__remain">{remaining}</span>
  </span>
</button>

<style>
  .rate-instrument {
    display: inline-flex;
    align-items: center;
    gap: 0.42rem;
    height: 34px;
    padding: 0 0.15rem 0 0;
    border: 0;
    background: transparent;
    color: var(--color-primary, #1c1917);
    font-family: inherit;
    cursor: pointer;
    white-space: nowrap;
  }

  .rate-instrument:hover .rate-instrument__status {
    color: var(--color-tertiary, #c84b31);
  }

  .rate-instrument:active {
    transform: scale(0.96);
  }

  .rate-instrument:focus-visible {
    outline: 2px solid var(--color-tertiary, #c84b31);
    outline-offset: 3px;
    border-radius: 8px;
  }

  .rate-instrument__readout {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    line-height: 1.05;
    font-variant-numeric: tabular-nums;
  }

  .rate-instrument__status {
    font-size: 0.72rem;
    font-weight: 700;
    letter-spacing: 0.01em;
  }

  .rate-instrument[data-rate="peak"] .rate-instrument__status {
    color: var(--color-tertiary, #c84b31);
  }

  .rate-instrument[data-rate="offpeak"] .rate-instrument__status {
    color: var(--color-accent-teal, #0f766e);
  }

  .rate-instrument__remain {
    margin-top: 0.12rem;
    color: var(--color-secondary, #655d53);
    font-size: 0.68rem;
    font-weight: 600;
  }

  @media (max-width: 679px) {
    .rate-instrument {
      display: none;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .rate-instrument:active {
      transform: none;
    }
  }
</style>
