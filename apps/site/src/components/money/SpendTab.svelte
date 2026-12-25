<!--
  What the active recurring items cost: totals per currency (never added
  together), the months ahead, and the split by category or by Space.
-->
<script lang="ts">
  import type { Translator } from "../../lib/i18n"
  import { formatDateKeyShort, formatMoney, PERIOD_LABEL_KEYS } from "../../lib/money/format"
  import {
    groupSpend,
    itemCost,
    MONEY_GROUPINGS,
    type MoneyGrouping,
    type MoneyItem,
    oneOffByCurrency,
    projectMonthlySpend,
    totalsByCurrency,
  } from "../../lib/money/spend"
  import MoneyRow from "./MoneyRow.svelte"
  import SpendChart from "./SpendChart.svelte"

  interface Props {
    items: MoneyItem[]
    todayKey: string
    defaultCurrency: string
    grouping: MoneyGrouping
    dateLocale: string
    t: Translator["t"]
    onGrouping: (grouping: MoneyGrouping) => void
    onOpenNote: (memoId: string) => void
  }

  const { items, todayKey, defaultCurrency, grouping, dateLocale, t, onGrouping, onOpenNote }: Props =
    $props()

  const GROUP_LABEL = {
    category: "life.money.group.category",
    space: "life.money.group.space",
  } as const satisfies Record<MoneyGrouping, string>

  const totals = $derived(totalsByCurrency(items))
  /** The currency groups are ordered by: the default one when it is in use, else the first. */
  const primaryCurrency = $derived(
    totals.some((total) => total.currency === defaultCurrency)
      ? defaultCurrency
      : (totals[0]?.currency ?? defaultCurrency),
  )
  const projections = $derived(projectMonthlySpend(items, todayKey, 12))
  const groups = $derived(groupSpend(items, grouping, primaryCurrency))
  const anyAssumed = $derived(groups.some((group) => group.items.some((item) => item.periodAssumed)))
  const year = $derived(todayKey.slice(0, 4))

  const autoRenewing = $derived(
    items
      .filter((item) => item.state === "active" && item.autoRenew === true)
      .sort((a, b) => (a.dates[0]?.dateKey ?? "9").localeCompare(b.dates[0]?.dateKey ?? "9")),
  )
  const oneOffs = $derived(
    items
      .filter((item) => item.state === "active" && item.period === "once" && (item.amount ?? 0) > 0)
      .sort((a, b) => (b.amount ?? 0) - (a.amount ?? 0)),
  )
  const oneOffTotals = $derived(oneOffByCurrency(items))
  const inactive = $derived(
    items.filter((item) => item.state !== "active").sort((a, b) => a.title.localeCompare(b.title)),
  )

  function groupName(key: string): string {
    if (key) return key
    return grouping === "space" ? t("life.money.noSpace") : t("life.money.noCategory")
  }
</script>

{#snippet chevron()}
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
{/snippet}

{#if totals.length === 0}
  <div class="life-card life-state" data-empty>
    <span class="life-state-icon">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M15 9.500c-.500-1-1.600-1.500-3-1.500-1.700 0-3 .800-3 2s1 1.800 3 2 3 .800 3 2-1.300 2-3 2c-1.400 0-2.500-.500-3-1.500M12 6v2M12 16v2" /></svg>
    </span>
    <h3>{t("life.money.spendEmpty")}</h3>
    <p>{t("life.money.howToAdd")}</p>
  </div>
{:else}
  <div class="totals">
    {#each totals as total (total.currency)}
      {@const projection = projections.find((entry) => entry.currency === total.currency)}
      <section class="life-card total" data-currency={total.currency}>
        <div class="total-text">
          <h3>
            {total.currency}
            <span class="life-muted">· {t("life.money.itemCount", { count: total.count })}</span>
          </h3>
          <p class="total-main">
            <strong data-total="monthly">{formatMoney(total.monthly, total.currency, dateLocale)}</strong>
            <span class="life-muted">{t("life.money.perMonth")}</span>
          </p>
          <p class="total-sub">
            <strong data-total="yearly">{formatMoney(total.yearly, total.currency, dateLocale)}</strong>
            <span class="life-muted">{t("life.money.perYear")}</span>
          </p>
        </div>
        {#if projection}
          <SpendChart months={projection.months} currency={total.currency} {dateLocale} {t} />
        {/if}
      </section>
    {/each}
  </div>
  {#if totals.length > 1}
    <p class="life-hint note">{t("life.money.currencyNote")}</p>
  {/if}

  <div class="group-head">
    <h3 class="life-section-title">{t("life.money.breakdown")}</h3>
    <div class="life-seg" role="group" aria-label={t("life.money.groupBy")}>
      {#each MONEY_GROUPINGS as option (option)}
        <button
          type="button"
          aria-pressed={grouping === option}
          data-group={option}
          onclick={() => onGrouping(option)}
        >
          {t(GROUP_LABEL[option])}
        </button>
      {/each}
    </div>
  </div>

  <div class="groups">
    {#each groups as group (group.key)}
      <section class="life-card group" data-spend-group={group.key}>
        <header>
          <h4>{groupName(group.key)}</h4>
          <p class="group-totals">
            {#each group.totals as total (total.currency)}
              <span>
                <strong>{formatMoney(total.monthly, total.currency, dateLocale)}</strong>
                <span class="life-muted">{t("life.money.perMonth")}</span>
              </span>
            {/each}
          </p>
        </header>
        <ul class="life-rows">
          {#each group.items as item (item.memoId)}
            {@const cost = itemCost(item)}
            <MoneyRow
              {item}
              {dateLocale}
              {t}
              showCost={false}
              lead={`${formatMoney(item.amount ?? 0, item.currency, dateLocale)} · ${t(PERIOD_LABEL_KEYS[item.period])}${item.periodAssumed ? ` (${t("life.money.assumed")})` : ""}`}
              onOpen={onOpenNote}
            >
              {#snippet end()}
                {#if cost}
                  <span>{formatMoney(cost.monthly, item.currency, dateLocale)} <span class="life-muted">{t("life.money.perMonth")}</span></span>
                  <span class="life-muted">{formatMoney(cost.yearly, item.currency, dateLocale)} {t("life.money.perYear")}</span>
                {/if}
              {/snippet}
            </MoneyRow>
          {/each}
        </ul>
      </section>
    {/each}
  </div>
  {#if anyAssumed}
    <p class="life-hint note">{t("life.money.assumedNote")}</p>
  {/if}
{/if}

<details class="life-fold" data-fold="auto">
  <summary>
    {@render chevron()}
    {t("life.money.autoTitle")}<span class="life-count">{autoRenewing.length}</span>
  </summary>
  {#if autoRenewing.length === 0}
    <p class="life-hint">{t("life.money.autoEmpty")}</p>
  {:else}
    <ul class="life-card life-rows">
      {#each autoRenewing as item (item.memoId)}
        <MoneyRow {item} {dateLocale} {t} onOpen={onOpenNote}>
          {#snippet end()}
            {#if item.dates[0]}
              <span class="life-muted">{formatDateKeyShort(item.dates[0].dateKey, dateLocale, year)}</span>
            {/if}
          {/snippet}
        </MoneyRow>
      {/each}
    </ul>
  {/if}
</details>

{#if oneOffs.length > 0}
  <details class="life-fold" data-fold="once">
    <summary>
      {@render chevron()}
      {t("life.money.onceTitle")}<span class="life-count">{oneOffs.length}</span>
    </summary>
    <p class="life-hint">
      {t("life.money.onceTotal")}
      {oneOffTotals.map((total) => formatMoney(total.amount, total.currency, dateLocale)).join(" · ")}
    </p>
    <ul class="life-card life-rows">
      {#each oneOffs as item (item.memoId)}
        <MoneyRow {item} {dateLocale} {t} showCost={false} onOpen={onOpenNote}>
          {#snippet end()}
            <span>{formatMoney(item.amount ?? 0, item.currency, dateLocale)}</span>
          {/snippet}
        </MoneyRow>
      {/each}
    </ul>
  </details>
{/if}

{#if inactive.length > 0}
  <details class="life-fold" data-fold="inactive">
    <summary>
      {@render chevron()}
      {t("life.money.inactive")}<span class="life-count">{inactive.length}</span>
    </summary>
    <p class="life-hint">{t("life.money.inactiveHint")}</p>
    <ul class="life-card life-rows">
      {#each inactive as item (item.memoId)}
        <MoneyRow {item} {dateLocale} {t} onOpen={onOpenNote}>
          {#snippet end()}
            <span class="life-badge">{item.statusLabel || t("life.money.inactiveBadge")}</span>
          {/snippet}
        </MoneyRow>
      {/each}
    </ul>
  </details>
{/if}

<style>
  .totals {
    display: grid;
    gap: 0.7rem;
  }
  .total {
    display: grid;
    grid-template-columns: minmax(11rem, 15rem) minmax(0, 1fr);
    align-items: start;
    gap: 1rem 1.5rem;
    padding: 1rem 1.1rem;
  }
  .total h3 {
    margin: 0;
    font-size: 0.82rem;
    font-weight: 650;
    letter-spacing: 0.02em;
  }
  .total h3 .life-muted {
    font-weight: 500;
    letter-spacing: 0;
  }
  .total p {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0 0.4rem;
    margin: 0;
    font-variant-numeric: tabular-nums;
  }
  .total .total-main {
    margin-top: 0.45rem;
    font-size: 0.86rem;
  }
  .total-main strong {
    font-size: 1.7rem;
    font-weight: 650;
    line-height: 1.15;
    letter-spacing: -0.03em;
  }
  .total .total-sub {
    margin-top: 0.2rem;
    font-size: 0.84rem;
  }
  .total-sub strong {
    font-weight: 600;
  }
  .note {
    margin-top: 0.55rem;
  }

  .group-head {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    justify-content: space-between;
    gap: 0.5rem 1rem;
    margin-bottom: 0.55rem;
  }
  .group-head :global(.life-section-title) {
    margin-bottom: 0.3rem;
  }
  .groups {
    display: grid;
    gap: 0.6rem;
  }
  .group header {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.2rem 1rem;
    padding: 0.8rem 0.95rem 0.15rem;
  }
  .group h4 {
    min-width: 0;
    margin: 0;
    overflow: hidden;
    font-size: 0.95rem;
    font-weight: 700;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .group-totals {
    display: flex;
    flex-wrap: wrap;
    gap: 0.1rem 0.9rem;
    margin: 0;
    font-size: 0.84rem;
    font-variant-numeric: tabular-nums;
  }
  .group-totals strong {
    font-weight: 650;
  }

  @media (max-width: 759px) {
    .total {
      grid-template-columns: minmax(0, 1fr);
      padding: 0.9rem;
    }
  }
</style>
