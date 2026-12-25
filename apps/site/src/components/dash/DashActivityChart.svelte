<script lang="ts">
  import { niceMax } from "../../lib/dash/activity"

  interface Week {
    /** "21–27 Dec" */
    rangeLabel: string
    /** "21 Dec" */
    label: string
    count: number
    isCurrent: boolean
  }

  interface Props {
    weeks: Week[]
    /** What one unit is, e.g. "item". */
    noun?: string
    href?: string
  }

  const { weeks, noun = "item", href }: Props = $props()

  const HEIGHT = 132
  const PAD = { top: 10, right: 2, bottom: 22, left: 22 }
  const BAR_RADIUS = 3

  // Server render and first paint assume the side-column width; the real width follows.
  let width = $state(346)
  let active = $state<number | null>(null)

  const total = $derived(weeks.reduce((sum, week) => sum + week.count, 0))
  const peak = $derived(weeks.reduce((max, week) => Math.max(max, week.count), 0))
  const yMax = $derived(niceMax(peak))
  const plotW = $derived(Math.max(120, width - PAD.left - PAD.right))
  const plotH = HEIGHT - PAD.top - PAD.bottom
  const slot = $derived(plotW / Math.max(1, weeks.length))
  const barW = $derived(Math.max(4, Math.min(22, slot - 6)))
  const average = $derived(weeks.length > 0 ? total / weeks.length : 0)

  const bars = $derived.by(() =>
    weeks.map((week, index) => {
      const h = week.count > 0 ? Math.max(3, (week.count / yMax) * plotH) : 2
      const x = PAD.left + index * slot + (slot - barW) / 2
      const y = PAD.top + plotH - h
      const r = Math.min(BAR_RADIUS, h, barW / 2)
      // Rounded at the data end only; the foot sits square on the baseline.
      const path =
        week.count > 0
          ? `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + barW - r}Q${x + barW},${y} ${x + barW},${y + r}V${y + h}Z`
          : `M${x},${y + h}V${y}H${x + barW}V${y + h}Z`
      return { week, index, x, y, h, path, cx: x + barW / 2 }
    }),
  )

  const gridLines = $derived(
    [yMax, yMax / 2].map((value) => ({
      value,
      y: PAD.top + plotH - (value / yMax) * plotH,
    })),
  )

  const tickIndexes = $derived.by(() => {
    const n = weeks.length
    if (n <= 1) return [0]
    const step = n > 8 ? 4 : 2
    const ticks: number[] = []
    for (let i = 0; i < n - 1; i += step) ticks.push(i)
    // Drop a tick that would collide with the "This week" label at the right edge.
    if (ticks.length > 1 && n - 1 - (ticks.at(-1) ?? 0) < 2) ticks.pop()
    return ticks
  })

  const activeBar = $derived(active === null ? null : (bars[active] ?? null))

  function describe(week: Week): string {
    return `${week.count} ${week.count === 1 ? noun : `${noun}s`} published`
  }

  function onKeydown(event: KeyboardEvent) {
    if (weeks.length === 0) return
    const last = weeks.length - 1
    if (event.key === "ArrowRight") {
      event.preventDefault()
      active = active === null ? last : Math.min(last, active + 1)
    } else if (event.key === "ArrowLeft") {
      event.preventDefault()
      active = active === null ? last : Math.max(0, active - 1)
    } else if (event.key === "Home") {
      event.preventDefault()
      active = 0
    } else if (event.key === "End") {
      event.preventDefault()
      active = last
    } else if (event.key === "Escape") {
      active = null
    }
  }
</script>

<div class="dash-chart">
  <div class="dash-chart__figure">
    <span class="dash-chart__total">{total}</span>
    <span class="dash-chart__caption">
      published in {weeks.length} weeks
      {#if total > 0}· {average >= 10 ? Math.round(average) : average.toFixed(1)} a week{/if}
    </span>
  </div>

  <!-- The plot is one focus stop; arrow keys read the weeks, which is the keyboard
       equivalent of hovering a bar. -->
  <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
  <div
    class="dash-chart__plot"
    bind:clientWidth={width}
    role="group"
    tabindex="0"
    aria-label={`Items published per week for the last ${weeks.length} weeks. Use the left and right arrow keys to read each week.`}
    onkeydown={onKeydown}
    onblur={() => (active = null)}
    onpointerleave={() => (active = null)}
  >
    <svg
      class="dash-chart__svg"
      viewBox={`0 0 ${width} ${HEIGHT}`}
      width={width}
      height={HEIGHT}
      data-hovering={active !== null ? "true" : undefined}
      aria-hidden="true"
    >
      {#each gridLines as line (line.value)}
        <line
          class="dash-chart__grid"
          x1={PAD.left}
          x2={width - PAD.right}
          y1={line.y}
          y2={line.y}
          stroke-dasharray="2 3"
        />
        <text class="dash-chart__axis" x={PAD.left - 8} y={line.y + 4} text-anchor="end">
          {Number.isInteger(line.value) ? line.value : ""}
        </text>
      {/each}
      <line
        class="dash-chart__grid"
        x1={PAD.left}
        x2={width - PAD.right}
        y1={PAD.top + plotH}
        y2={PAD.top + plotH}
      />
      <text class="dash-chart__axis" x={PAD.left - 8} y={PAD.top + plotH + 4} text-anchor="end">0</text>

      {#each bars as bar (bar.index)}
        <path
          class="dash-chart__bar"
          d={bar.path}
          data-empty={bar.week.count === 0 ? "true" : undefined}
          data-active={active === bar.index ? "true" : undefined}
          opacity={bar.week.isCurrent && bar.week.count > 0 ? 0.55 : undefined}
        />
      {/each}

      {#each tickIndexes as index (index)}
        {@const bar = bars[index]}
        {#if bar}
          <text class="dash-chart__axis" x={bar.x} y={HEIGHT - 5} text-anchor="start">
            {bar.week.label}
          </text>
        {/if}
      {/each}
      {#if weeks.length > 1}
        <text class="dash-chart__axis" x={width - PAD.right} y={HEIGHT - 5} text-anchor="end">
          This week
        </text>
      {/if}

      <!-- Full-height hit columns: easier to hover than the bars themselves. -->
      {#each bars as bar (bar.index)}
        <rect
          class="dash-chart__hit"
          x={PAD.left + bar.index * slot}
          y={0}
          width={slot}
          height={HEIGHT - PAD.bottom}
          role="presentation"
          onpointerenter={() => (active = bar.index)}
          onpointerdown={() => (active = bar.index)}
        />
      {/each}
    </svg>

    {#if activeBar}
      <div
        class="dash-chart__tip"
        style={`left:${Math.min(Math.max(activeBar.cx, 62), width - 62)}px; top:${activeBar.y}px;`}
      >
        <strong>{describe(activeBar.week)}</strong>
        <span>{activeBar.week.rangeLabel}{activeBar.week.isCurrent ? " · so far" : ""}</span>
      </div>
    {/if}
    <span class="dash-sr-only" aria-live="polite">
      {activeBar ? `${activeBar.week.rangeLabel}: ${describe(activeBar.week)}` : ""}
    </span>
  </div>

  <table class="dash-sr-only">
    <caption>Items published per week</caption>
    <thead>
      <tr><th scope="col">Week</th><th scope="col">Published</th></tr>
    </thead>
    <tbody>
      {#each weeks as week (week.rangeLabel)}
        <tr><td>{week.rangeLabel}</td><td>{week.count}</td></tr>
      {/each}
    </tbody>
  </table>

  {#if total === 0}
    <p class="dash-chart__note">
      Nothing published in this period.
      {#if href}<a {href}>Start a post</a>{/if}
    </p>
  {/if}
</div>
