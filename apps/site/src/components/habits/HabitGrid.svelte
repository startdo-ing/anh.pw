<!--
  Week grid of one habit: one column per ISO week (oldest first), Monday at the
  top. A filled cell is a completed day; a lighter one is partly done. The grid
  is a picture with a text summary; its cells are not controls.
-->
<script lang="ts">
  import type { Translator } from "../../lib/i18n"
  import type { HabitCadence, HabitCellState, HabitGridWeek } from "../../lib/habits/streaks"

  interface Props {
    grid: HabitGridWeek[]
    cadence: HabitCadence
    hue: number
    dateLocale: string
    t: Translator["t"]
    summary: string
  }

  const { grid, cadence, hue, dateLocale, t, summary }: Props = $props()

  /** Narrow weekday names, Monday first (2024-01-01 was a Monday). */
  const weekdays = $derived.by(() => {
    const format = new Intl.DateTimeFormat(dateLocale, { weekday: "narrow", timeZone: "UTC" })
    return Array.from({ length: 7 }, (_, index) => format.format(new Date(Date.UTC(2024, 0, 1 + index))))
  })
  const dayFormat = $derived(
    new Intl.DateTimeFormat(dateLocale, {
      timeZone: "UTC",
      weekday: "short",
      day: "numeric",
      month: "short",
    }),
  )
  const monthFormat = $derived(new Intl.DateTimeFormat(dateLocale, { timeZone: "UTC", month: "short" }))

  /**
   * A month name above the first week that starts in that month, when the
   * month has enough columns before the next one for the name to fit.
   */
  const monthLabels = $derived.by(() => {
    const months = grid.map((week) => week.startKey.slice(0, 7))
    const room = grid.length > 30 ? 4 : 3
    return grid.map((week, index) => {
      if (index > 0 && months[index] === months[index - 1]) return ""
      let run = 1
      while (index + run < grid.length && months[index + run] === months[index]) run += 1
      const atEnd = index + run === grid.length
      if (run < room && !(atEnd && run >= 2)) return ""
      return monthFormat.format(new Date(`${week.startKey}T00:00:00Z`))
    })
  })

  const size = $derived(grid.length > 30 ? "small" : grid.length > 14 ? "medium" : "large")

  const STATE_KEY = {
    done: "life.habits.cell.done",
    partial: "life.habits.cell.partial",
    missed: "life.habits.cell.missed",
    rest: "life.habits.cell.rest",
    idle: "life.habits.cell.idle",
    open: "life.habits.cell.open",
    future: "life.habits.cell.future",
    outside: "life.habits.cell.outside",
  } as const satisfies Record<HabitCellState, string>

  function cellTitle(dateKey: string, state: HabitCellState): string {
    return `${dayFormat.format(new Date(`${dateKey}T00:00:00Z`))} · ${t(STATE_KEY[state])}`
  }
</script>

<div class="grid-wrap" data-size={size} style:--habit-hue={hue}>
  <div class="grid-scroll">
    <div class="grid" role="img" aria-label={summary} style:--weeks={grid.length}>
      <span class="corner" aria-hidden="true"></span>
      {#each monthLabels as label, index (grid[index].weekKey)}
        <span class="month" aria-hidden="true">{label}</span>
      {/each}
      {#each weekdays as weekday, row (row)}
        <span class="weekday" aria-hidden="true" style:grid-row={row + 2}>
          {row % 2 === 0 ? weekday : ""}
        </span>
      {/each}
      {#each grid as week, column (week.weekKey)}
        {#each week.days as day, row (day.dateKey)}
          <span
            class="cell"
            data-state={day.state}
            title={cellTitle(day.dateKey, day.state)}
            style:grid-column={column + 2}
            style:grid-row={row + 2}
          ></span>
        {/each}
        {#if cadence === "weekly"}
          <span
            class="week-mark"
            data-met={week.doneDays >= week.target ? "" : undefined}
            title={t("life.habits.weekCount", { done: week.doneDays, target: week.target })}
            style:grid-column={column + 2}
            style:grid-row={9}
          ></span>
        {/if}
      {/each}
    </div>
  </div>
  <ul class="legend" aria-hidden="true">
    <li><span class="cell" data-state="done"></span>{t("life.habits.cell.done")}</li>
    <li><span class="cell" data-state="partial"></span>{t("life.habits.cell.partial")}</li>
    {#if cadence === "weekly"}
      <li><span class="week-mark" data-met></span>{t("life.habits.legend.weekMet")}</li>
    {:else}
      <li><span class="cell" data-state="missed"></span>{t("life.habits.cell.missed")}</li>
    {/if}
    {#if cadence === "weekdays"}
      <li><span class="cell" data-state="rest"></span>{t("life.habits.cell.rest")}</li>
    {/if}
  </ul>
</div>

<style>
  .grid-wrap {
    --cell: 20px;
    --gap: 4px;
    --done: oklch(var(--life-mark-l, 0.6) var(--life-mark-c, 0.15) var(--habit-hue));
    min-width: 0;
  }
  .grid-wrap[data-size="medium"] {
    --cell: 16px;
    --gap: 3px;
  }
  .grid-wrap[data-size="small"] {
    --cell: 12px;
    --gap: 3px;
  }

  /* Newest weeks are on the right: start scrolled to them. */
  .grid-scroll {
    display: flex;
    flex-direction: row-reverse;
    overflow-x: auto;
    padding-bottom: 0.3rem;
    scrollbar-width: thin;
  }
  .grid {
    display: grid;
    flex-shrink: 0;
    grid-template-columns: 1.1rem repeat(var(--weeks), var(--cell));
    grid-template-rows: 1rem repeat(7, var(--cell));
    grid-auto-rows: 6px;
    gap: var(--gap);
    margin-inline-end: auto;
  }
  .month,
  .weekday {
    color: var(--color-secondary);
    font-size: 0.66rem;
    line-height: 1rem;
    white-space: nowrap;
  }
  .month {
    grid-row: 1;
    overflow: visible;
  }
  .weekday {
    grid-column: 1;
    align-self: center;
    line-height: 1;
  }

  .cell {
    display: block;
    width: var(--cell);
    height: var(--cell);
    border-radius: 4px;
    background: var(--color-surface-active);
  }
  .cell[data-state="done"] {
    background: var(--done);
  }
  .cell[data-state="partial"] {
    background: color-mix(in oklab, var(--done) 42%, var(--color-surface));
  }
  .cell[data-state="missed"] {
    background: var(--color-surface-active);
  }
  .cell[data-state="idle"],
  .cell[data-state="rest"] {
    background: color-mix(in oklab, var(--color-surface-active) 45%, transparent);
  }
  .cell[data-state="rest"] {
    background: none;
    box-shadow: inset 0 0 0 1px var(--color-border);
  }
  .cell[data-state="open"] {
    background: none;
    box-shadow: inset 0 0 0 2px var(--done);
  }
  .cell[data-state="future"],
  .cell[data-state="outside"] {
    background: none;
    box-shadow: inset 0 0 0 1px color-mix(in oklab, var(--color-border) 55%, transparent);
  }

  .week-mark {
    display: block;
    justify-self: center;
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--color-surface-active);
  }
  .week-mark[data-met] {
    background: var(--done);
  }

  .legend {
    display: flex;
    flex-wrap: wrap;
    gap: 0.3rem 0.9rem;
    margin: 0.55rem 0 0;
    padding: 0;
    color: var(--color-secondary);
    font-size: 0.74rem;
    list-style: none;
  }
  .legend li {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
  }
  .legend .cell {
    width: 11px;
    height: 11px;
    border-radius: 3px;
  }
</style>
