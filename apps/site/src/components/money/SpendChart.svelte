<!--
  Expected charges per month for one currency: a single-series column chart
  drawn in real pixels (so labels keep their size on a phone), with a hover and
  focus readout and the same numbers as a table.
-->
<script lang="ts">
  import type { Translator } from "../../lib/i18n"
  import {
    formatCompactNumber,
    formatMoney,
    formatMonthKey,
    formatMonthKeyAxis,
    niceTicks,
  } from "../../lib/money/format"

  interface Props {
    months: Array<{ monthKey: string; total: number }>
    currency: string
    dateLocale: string
    t: Translator["t"]
  }

  const { months, currency, dateLocale, t }: Props = $props()

  const HEIGHT = 168
  const TOP = 20
  const BOTTOM = 24
  const LEFT = 42
  const RIGHT = 6
  const MAX_BAR = 24

  let width = $state(560)
  let active = $state<number | null>(null)

  const ticks = $derived(niceTicks(Math.max(0, ...months.map((month) => month.total))))
  const top = $derived(ticks[ticks.length - 1] || 1)
  const plotHeight = HEIGHT - TOP - BOTTOM
  const slot = $derived(Math.max(1, (width - LEFT - RIGHT) / Math.max(1, months.length)))
  const barWidth = $derived(Math.max(4, Math.min(MAX_BAR, slot - 6)))
  const labelEvery = $derived(slot < 34 ? 2 : 1)
  const peak = $derived(
    months.reduce((best, month, index) => (month.total > months[best].total ? index : best), 0),
  )

  const y = (value: number) => TOP + plotHeight - (value / top) * plotHeight

  /** A column with a 4px rounded top and a square foot on the baseline. */
  function column(index: number, value: number): string {
    const x = LEFT + index * slot + (slot - barWidth) / 2
    const height = Math.max(value > 0 ? 2 : 0, (value / top) * plotHeight)
    const radius = Math.min(4, barWidth / 2, height)
    const base = TOP + plotHeight
    const head = base - height
    return `M${x} ${base}V${head + radius}Q${x} ${head} ${x + radius} ${head}H${x + barWidth - radius}Q${x + barWidth} ${head} ${x + barWidth} ${head + radius}V${base}Z`
  }

  function indexAt(event: PointerEvent): number | null {
    const box = (event.currentTarget as SVGElement).getBoundingClientRect()
    const index = Math.floor((event.clientX - box.left - LEFT) / slot)
    return index >= 0 && index < months.length ? index : null
  }

  function handleKey(event: KeyboardEvent) {
    if (event.key === "Home" || event.key === "End") {
      event.preventDefault()
      active = event.key === "Home" ? 0 : months.length - 1
      return
    }
    const move = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[event.key]
    if (move === undefined) return
    event.preventDefault()
    const from = active ?? (move > 0 ? -1 : months.length)
    active = Math.min(months.length - 1, Math.max(0, from + move))
  }

  function monthText(index: number): string {
    const month = months[index]
    if (!month) return ""
    return `${formatMonthKey(month.monthKey, dateLocale, true)}: ${formatMoney(month.total, currency, dateLocale)}`
  }

  const readout = $derived(
    active === null
      ? null
      : {
          x: LEFT + active * slot + slot / 2,
          label: formatMonthKey(months[active].monthKey, dateLocale, true),
          value: formatMoney(months[active].total, currency, dateLocale),
        },
  )
</script>

<figure class="chart" data-chart={currency}>
  <figcaption>{t("life.money.chartTitle", { currency })}</figcaption>
  <div class="plot" bind:clientWidth={width}>
    <!-- A slider over the months: arrow keys (or the pointer) pick one and its value is read out. -->
    <svg
      {width}
      height={HEIGHT}
      role="slider"
      tabindex="0"
      aria-label={t("life.money.chartAria", { currency })}
      aria-orientation="horizontal"
      aria-valuemin={0}
      aria-valuemax={months.length - 1}
      aria-valuenow={active ?? 0}
      aria-valuetext={monthText(active ?? 0)}
      onpointermove={(event) => (active = indexAt(event))}
      onpointerdown={(event) => (active = indexAt(event))}
      onpointerleave={() => (active = null)}
      onkeydown={handleKey}
      onblur={() => (active = null)}
    >
      {#each ticks as tick (tick)}
        <line class="grid" x1={LEFT} x2={width - RIGHT} y1={y(tick)} y2={y(tick)} />
        <text class="tick" x={LEFT - 6} y={y(tick)} text-anchor="end" dominant-baseline="middle">
          {formatCompactNumber(tick, dateLocale)}
        </text>
      {/each}
      {#each months as month, index (month.monthKey)}
        <path class="bar" data-active={active === index ? "" : undefined} d={column(index, month.total)} />
        {#if index % labelEvery === 0}
          <text class="tick" x={LEFT + index * slot + slot / 2} y={HEIGHT - 7} text-anchor="middle">
            {formatMonthKeyAxis(month.monthKey, dateLocale)}
          </text>
        {/if}
      {/each}
      {#if months[peak].total > 0 && active === null}
        <text
          class="value"
          x={Math.min(width - RIGHT - 4, Math.max(LEFT + 4, LEFT + peak * slot + slot / 2))}
          y={y(months[peak].total) - 6}
          text-anchor={peak === 0 ? "start" : peak === months.length - 1 ? "end" : "middle"}
        >
          {formatMoney(months[peak].total, currency, dateLocale)}
        </text>
      {/if}
    </svg>
    {#if readout}
      <p
        class="readout"
        style:left="{Math.min(width - 70, Math.max(70, readout.x))}px"
        aria-hidden="true"
      >
        <span>{readout.label}</span>
        <strong>{readout.value}</strong>
      </p>
    {/if}
  </div>
  <details class="life-fold table-fold">
    <summary>
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
      {t("life.money.chartTable")}
    </summary>
    <table>
      <thead>
        <tr><th scope="col">{t("life.money.month")}</th><th scope="col">{t("life.money.expected")}</th></tr>
      </thead>
      <tbody>
        {#each months as month (month.monthKey)}
          <tr>
            <th scope="row">{formatMonthKey(month.monthKey, dateLocale, true)}</th>
            <td>{formatMoney(month.total, currency, dateLocale)}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  </details>
</figure>

<style>
  .chart {
    min-width: 0;
    margin: 0;
  }
  figcaption {
    margin-bottom: 0.3rem;
    color: var(--color-secondary);
    font-size: 0.78rem;
    font-weight: 600;
  }
  .plot {
    position: relative;
    min-width: 0;
  }
  .plot svg {
    display: block;
    max-width: 100%;
    border-radius: var(--radius-md);
    touch-action: pan-y;
  }
  .plot svg:focus-visible {
    outline: 2px solid var(--color-tertiary);
    outline-offset: 2px;
  }
  .grid {
    stroke: var(--color-border);
    stroke-width: 1;
  }
  .tick {
    fill: var(--color-secondary);
    font-size: 11px;
    font-variant-numeric: tabular-nums;
  }
  .value {
    fill: var(--color-primary);
    font-size: 11px;
    font-weight: 650;
    font-variant-numeric: tabular-nums;
  }
  .bar {
    fill: var(--color-accent-teal);
    opacity: 0.82;
  }
  .bar[data-active] {
    opacity: 1;
  }

  .readout {
    position: absolute;
    top: 0;
    display: flex;
    gap: 0.4rem;
    margin: 0;
    padding: 0.2rem 0.5rem;
    border-radius: var(--radius-md);
    background: var(--color-primary);
    color: var(--color-surface);
    font-size: 0.74rem;
    white-space: nowrap;
    transform: translateX(-50%);
    pointer-events: none;
  }
  .readout strong {
    font-weight: 650;
    font-variant-numeric: tabular-nums;
  }

  .chart .table-fold > summary {
    min-height: 36px;
    margin-top: 0.2rem;
  }
  table {
    width: 100%;
    max-width: 22rem;
    border-collapse: collapse;
    font-size: 0.8rem;
    font-variant-numeric: tabular-nums;
  }
  th,
  td {
    padding: 0.28rem 0;
    border-top: 1px solid var(--color-border);
    font-weight: 500;
    text-align: left;
  }
  thead th {
    border-top: 0;
    color: var(--color-secondary);
  }
  td,
  thead th:last-child {
    text-align: right;
  }
</style>
