<!-- Upcoming renewals and expiries, grouped by how soon they are. -->
<script lang="ts">
  import type { Translator } from "../../lib/i18n"
  import { formatDateKeyShort, humanizePropertyKey } from "../../lib/money/format"
  import {
    collectRenewals,
    groupRenewals,
    MONEY_RANGES,
    type MoneyItem,
    type MoneyRange,
    type RenewalBucket,
    type RenewalRow,
  } from "../../lib/money/spend"
  import MoneyRow from "./MoneyRow.svelte"

  interface Props {
    items: MoneyItem[]
    todayKey: string
    range: MoneyRange
    dateLocale: string
    t: Translator["t"]
    onRange: (range: MoneyRange) => void
    onOpenNote: (memoId: string) => void
  }

  const { items, todayKey, range, dateLocale, t, onRange, onOpenNote }: Props = $props()

  const BUCKET_LABEL = {
    overdue: "life.money.bucket.overdue",
    week: "life.money.bucket.week",
    month: "life.money.bucket.month",
    quarter: "life.money.bucket.quarter",
    later: "life.money.bucket.later",
  } as const satisfies Record<RenewalBucket, string>

  const RANGE_LABEL = {
    "30": "life.money.range.30",
    "90": "life.money.range.90",
    "365": "life.money.range.365",
    all: "life.money.range.all",
  } as const satisfies Record<MoneyRange, string>

  const groups = $derived(groupRenewals(collectRenewals(items, todayKey, range)))
  const anyDates = $derived(collectRenewals(items, todayKey, "all").length > 0)
  const inactive = $derived(
    items
      .filter((item) => item.state !== "active" && item.dates.length > 0)
      .sort((a, b) => a.title.localeCompare(b.title)),
  )
  const year = $derived(todayKey.slice(0, 4))

  function daysLabel(days: number): string {
    if (days === 0) return t("life.money.today")
    if (days === 1) return t("life.money.tomorrow")
    if (days === -1) return t("life.money.yesterday")
    return days < 0
      ? t("life.money.daysAgo", { count: -days })
      : t("life.money.inDays", { count: days })
  }

  function tone(row: RenewalRow): string | undefined {
    if (row.bucket === "overdue") return "bad"
    if (row.bucket === "week") return "warn"
    return undefined
  }
</script>

<div class="toolbar">
  <div class="life-seg" role="group" aria-label={t("life.money.range")}>
    {#each MONEY_RANGES as option (option)}
      <button type="button" aria-pressed={range === option} data-range={option} onclick={() => onRange(option)}>
        {t(RANGE_LABEL[option])}
      </button>
    {/each}
  </div>
</div>

{#if groups.length === 0}
  <div class="life-card life-state" data-empty>
    <span class="life-state-icon">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.500" y="5" width="17" height="15.500" rx="2" /><path d="M3.500 10h17M8 3v4M16 3v4" /></svg>
    </span>
    {#if anyDates}
      <h3>{t("life.money.renewalsEmptyRange")}</h3>
      <p>{t("life.money.renewalsEmptyRangeHint")}</p>
      <button type="button" class="life-btn" onclick={() => onRange("all")}>
        {t("life.money.range.all")}
      </button>
    {:else}
      <h3>{t("life.money.renewalsEmpty")}</h3>
      <p>{t("life.money.howToAdd")}</p>
    {/if}
  </div>
{:else}
  {#each groups as group (group.bucket)}
    <section data-bucket={group.bucket}>
      <h3 class="life-section-title">
        {t(BUCKET_LABEL[group.bucket])}<span class="life-count">{group.rows.length}</span>
      </h3>
      <ul class="life-card life-rows">
        {#each group.rows as row (`${row.item.memoId}:${row.propertyKey}`)}
          <MoneyRow
            item={row.item}
            {dateLocale}
            {t}
            lead={humanizePropertyKey(row.propertyKey)}
            onOpen={onOpenNote}
          >
            {#snippet end()}
              <span class="life-badge" data-tone={tone(row)} data-days={row.days}>
                {daysLabel(row.days)}
              </span>
              <span class="life-muted">{formatDateKeyShort(row.dateKey, dateLocale, year)}</span>
            {/snippet}
          </MoneyRow>
        {/each}
      </ul>
    </section>
  {/each}
{/if}

{#if inactive.length > 0}
  <details class="life-fold" data-fold="inactive">
    <summary>
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
      {t("life.money.inactive")}<span class="life-count">{inactive.length}</span>
    </summary>
    <ul class="life-card life-rows">
      {#each inactive as item (item.memoId)}
        <MoneyRow {item} {dateLocale} {t} onOpen={onOpenNote}>
          {#snippet end()}
            <span class="life-muted">{formatDateKeyShort(item.dates[0].dateKey, dateLocale, year)}</span>
          {/snippet}
        </MoneyRow>
      {/each}
    </ul>
  </details>
{/if}

<style>
  .toolbar {
    display: flex;
    margin-bottom: 0.2rem;
  }
</style>
