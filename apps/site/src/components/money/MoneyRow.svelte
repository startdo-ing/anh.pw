<!-- One note in the Money view: opens the note. Used by the renewals and the spend lists. -->
<script lang="ts">
  import type { Snippet } from "svelte"
  import type { Translator } from "../../lib/i18n"
  import { formatMoney, PERIOD_LABEL_KEYS } from "../../lib/money/format"
  import type { MoneyItem } from "../../lib/money/spend"

  interface Props {
    item: MoneyItem
    dateLocale: string
    t: Translator["t"]
    /** Extra facts shown before the cost, e.g. which date this row is about. */
    lead?: string
    /** Hide the cost in the meta line when the row's end already shows it. */
    showCost?: boolean
    end: Snippet
    onOpen: (memoId: string) => void
  }

  const { item, dateLocale, t, lead = "", showCost = true, end, onOpen }: Props = $props()

  const cost = $derived(
    item.amount !== null && item.amount > 0
      ? `${formatMoney(item.amount, item.currency, dateLocale)} · ${t(PERIOD_LABEL_KEYS[item.period])}`
      : "",
  )
</script>

<li>
  <button type="button" class="life-row" data-money-row={item.memoId} onclick={() => onOpen(item.memoId)}>
    <span class="text">
      <span class="life-row-title">{item.title || t("life.money.untitled")}</span>
      <span class="life-row-meta">
        {#if item.space}<span>{item.space}</span>{/if}
        {#if lead}<span>{lead}</span>{/if}
        {#if showCost && cost}<span class="life-num">{cost}</span>{/if}
        {#if item.autoRenew === true && item.state === "active"}
          <span class="life-badge" data-tone="info">{t("life.money.autoRenews")}</span>
        {/if}
        {#if item.state !== "active" && item.statusLabel}
          <span class="life-badge">{item.statusLabel}</span>
        {/if}
      </span>
    </span>
    <span class="life-row-end">{@render end()}</span>
  </button>
</li>

<style>
  .text {
    min-width: 0;
  }
  .life-row-meta > span:not(.life-badge) + span:not(.life-badge)::before {
    content: "·";
    margin-right: 0.45rem;
    opacity: 0.7;
  }
</style>
