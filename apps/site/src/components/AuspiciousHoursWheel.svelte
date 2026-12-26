<script lang="ts">
  import { onMount } from "svelte"
  import {
    Popover,
    PopoverContent,
    PopoverTitle,
  } from "@ui-sdk/svelte/popover"
  import type { Locale } from "../lib/i18n"
  import {
    buildHoangDaoDialSegments,
    chiIndexForHour,
    DIAL_CENTER,
    DIAL_SIZE,
    type DialSegment,
    HUB_RADIUS,
  } from "../lib/lunar/hoangDaoDial"
  import type { DIA_CHI } from "../lib/lunar/vietnameseLunar"

  type ChiName = (typeof DIA_CHI)[number]

  interface Props {
    jd: number
    locale: Locale
    isToday?: boolean
    compact?: boolean
  }

  const { jd, locale, isToday = false, compact = false }: Props = $props()

  const COPY = {
    en: {
      dialAria: "24-hour auspicious hours dial",
      listAria: "Auspicious hours list",
      auspicious: "Auspicious",
      inauspicious: "Regular",
      dayRing: "Day (05–17)",
      nightRing: "Night (17–05)",
      outerLegend: "Outer: Day (05–17)",
      innerLegend: "Inner: Night (17–05)",
      starLabel: "Star",
      now: "Now",
      hint: "Hover or tap a segment for details",
      slotPrefix: "",
    },
    vi: {
      dialAria: "Biểu đồ tròn 24 giờ Hoàng Đạo",
      listAria: "Danh sách giờ Hoàng Đạo",
      auspicious: "Hoàng Đạo",
      inauspicious: "Hắc Đạo",
      dayRing: "Ban ngày (05–17)",
      nightRing: "Ban đêm (17–05)",
      outerLegend: "Vòng ngoài: Ngày (05–17)",
      innerLegend: "Vòng trong: Đêm (17–05)",
      starLabel: "Sao trực",
      now: "Hiện tại",
      hint: "Di chuột hoặc chạm từng cung giờ để xem chi tiết",
      slotPrefix: "Giờ ",
    },
    zh: {
      dialAria: "24小时黄道吉时圆盘",
      listAria: "黄道吉时列表",
      auspicious: "黄道吉时",
      inauspicious: "黑道平常",
      dayRing: "白昼 (05–17)",
      nightRing: "夜晚 (17–05)",
      outerLegend: "外圈：白昼 (05–17)",
      innerLegend: "内圈：夜晚 (17–05)",
      starLabel: "值神",
      now: "当前",
      hint: "悬停或点击扇区查看详情",
      slotPrefix: "",
    },
  } as const

  const CARDINALS = [
    { label: "12", x: DIAL_CENTER, y: 7.5 },
    { label: "3", x: DIAL_SIZE - 7.5, y: DIAL_CENTER + 0.5 },
    { label: "6", x: DIAL_CENTER, y: DIAL_SIZE - 7.5 },
    { label: "9", x: 7.5, y: DIAL_CENTER + 0.5 },
  ] as const

  const copy = $derived(COPY[locale] ?? COPY.en)
  const segments = $derived(buildHoangDaoDialSegments(jd, locale))
  const auspiciousSlots = $derived(segments.filter((s) => s.isAuspicious))

  // Track current hour on the client so we can mark the active 2-hour branch when viewing today.
  let nowHour = $state<number | null>(null)
  onMount(() => {
    const updateNow = () => {
      nowHour = new Date().getHours()
    }
    updateNow()
    const timer = setInterval(updateNow, 60_000)
    return () => clearInterval(timer)
  })

  const currentChiIndex = $derived(isToday && nowHour !== null ? chiIndexForHour(nowHour) : null)

  let svgEl = $state<SVGSVGElement | null>(null)
  let hoveredChi = $state<ChiName | null>(null)
  let pinnedChi = $state<ChiName | null>(null)
  let focusedChi = $state<ChiName | null>(null)

  function attachSvg(node: SVGSVGElement) {
    svgEl = node
    return () => {
      if (svgEl === node) svgEl = null
    }
  }

  const activeChi = $derived<ChiName | null>(hoveredChi ?? pinnedChi ?? focusedChi)
  const activeSegment = $derived<DialSegment | null>(
    activeChi ? (segments.find((s) => s.chi === activeChi) ?? null) : null,
  )
  const activeAnchor = $derived<Element | null>(
    activeChi && svgEl ? svgEl.querySelector(`[data-chi="${activeChi}"]`) : null,
  )

  function formatSegmentHeading(seg: DialSegment): string {
    if (locale === "vi") return `${copy.slotPrefix}${seg.localizedChi}`
    if (locale === "en") return `${seg.localizedChi} (${seg.chi})`
    return seg.localizedChi
  }

  function segmentAriaLabel(seg: DialSegment): string {
    const status = seg.isAuspicious ? copy.auspicious : copy.inauspicious
    const period = seg.ring === "day" ? copy.dayRing : copy.nightRing
    return `${formatSegmentHeading(seg)}, ${seg.timeRange}, ${period}, ${status}, ${copy.starLabel}: ${seg.localizedStar}`
  }

  function handleSegmentPointerEnter(e: PointerEvent, chi: ChiName) {
    if (e.pointerType === "touch") return
    hoveredChi = chi
  }

  function handleSegmentPointerLeave(e: PointerEvent, chi: ChiName) {
    if (e.pointerType === "touch") return
    if (hoveredChi === chi) hoveredChi = null
  }

  function handleSegmentFocus(e: FocusEvent, chi: ChiName) {
    const target = e.currentTarget
    if (target instanceof Element && target.matches(":focus-visible")) {
      focusedChi = chi
    }
  }

  function handleSegmentClick(chi: ChiName) {
    if (pinnedChi === chi) {
      pinnedChi = null
      hoveredChi = null
      focusedChi = null
    } else {
      pinnedChi = chi
    }
  }

  function handleSegmentKeydown(e: KeyboardEvent, chi: ChiName) {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault()
      handleSegmentClick(chi)
    } else if (e.key === "Escape") {
      pinnedChi = null
      hoveredChi = null
      focusedChi = null
    }
  }
</script>

{#snippet periodIcon(ring: "day" | "night")}
  {#if ring === "day"}
    <svg
      class="hd-period-svg hd-period-day"
      viewBox="0 0 16 16"
      width="12"
      height="12"
      fill="none"
      stroke="currentColor"
      stroke-width="1.5"
      stroke-linecap="round"
      aria-hidden="true"
    >
      <circle cx="8" cy="8" r="3" />
      <path d="M8 1.5v1.6M8 12.9v1.6M1.5 8h1.6M12.9 8h1.6M3.4 3.4l1.1 1.1M11.5 11.5l1.1 1.1M12.6 3.4l-1.1 1.1M4.5 11.5l-1.1 1.1" />
    </svg>
  {:else}
    <svg
      class="hd-period-svg hd-period-night"
      viewBox="0 0 16 16"
      width="12"
      height="12"
      fill="none"
      stroke="currentColor"
      stroke-width="1.5"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path d="M13 9.8A5.2 5.2 0 1 1 6.2 3a4.1 4.1 0 0 0 6.8 6.8Z" />
    </svg>
  {/if}
{/snippet}

<div class={["hd-split", { compact }]}>
  <!-- Left: 24-hour dual-ring clock dial (Outer: Day 05–17, Inner: Night 17–05) -->
  <div class="hd-wheel-panel">
    <svg
      {@attach attachSvg}
      class={["hd-dial-svg", { "has-active": activeChi !== null }]}
      viewBox={`0 0 ${DIAL_SIZE} ${DIAL_SIZE}`}
      role="group"
      aria-label={copy.dialAria}
    >
      <!-- Outer rim & ring divider hairlines -->
      <circle class="hd-rim-track" cx={DIAL_CENTER} cy={DIAL_CENTER} r="103.5" />
      <circle class="hd-ring-divider" cx={DIAL_CENTER} cy={DIAL_CENTER} r="64" />

      <!-- Cardinal 12-hour analog clock markers -->
      {#each CARDINALS as mark (mark.label)}
        <text
          class="hd-cardinal"
          x={mark.x}
          y={mark.y}
          text-anchor="middle"
          dominant-baseline="central"
          aria-hidden="true"
        >
          {mark.label}
        </text>
      {/each}

      <!-- 12 Earthly Branch wedges across 2 concentric circles -->
      {#each segments as seg (seg.chi)}
        {@const isActive = activeChi === seg.chi}
        {@const isNow = isToday && currentChiIndex === seg.chiIndex}
        <g
          class={[
            "hd-segment",
            `hd-ring-${seg.ring}`,
            {
              auspicious: seg.isAuspicious,
              active: isActive,
              now: isNow,
            },
          ]}
          data-chi={seg.chi}
          data-hd-interactive="true"
          role="button"
          tabindex="0"
          aria-label={segmentAriaLabel(seg)}
          aria-pressed={pinnedChi === seg.chi}
          onpointerenter={(e) => handleSegmentPointerEnter(e, seg.chi)}
          onpointerleave={(e) => handleSegmentPointerLeave(e, seg.chi)}
          onfocus={(e) => handleSegmentFocus(e, seg.chi)}
          onblur={() => {
            if (focusedChi === seg.chi) focusedChi = null
          }}
          onclick={() => handleSegmentClick(seg.chi)}
          onkeydown={(e) => handleSegmentKeydown(e, seg.chi)}
        >
          <path class="hd-wedge" d={seg.path} />
          <text
            class={["hd-seg-icon", `hd-seg-icon-${seg.ring}`]}
            x={seg.iconX}
            y={seg.iconY}
            text-anchor="middle"
            dominant-baseline="central"
            aria-hidden="true"
          >
            {seg.icon}
          </text>
          {#if isNow}
            <circle class="hd-now-dot" cx={seg.nowDotX} cy={seg.nowDotY} r="3" aria-hidden="true" />
          {/if}
        </g>
      {/each}

      <!-- Top-layer active outline so stroke/glow is never clipped by adjacent wedges -->
      {#if activeSegment}
        <path
          class={[
            "hd-active-outline",
            `hd-ring-${activeSegment.ring}`,
            { auspicious: activeSegment.isAuspicious },
          ]}
          d={activeSegment.path}
          aria-hidden="true"
        />
      {/if}

      <!-- Center dial hub -->
      <circle
        class={[
          "hd-hub",
          {
            "has-active": activeSegment !== null,
            auspicious: activeSegment?.isAuspicious ?? false,
          },
        ]}
        cx={DIAL_CENTER}
        cy={DIAL_CENTER}
        r={HUB_RADIUS}
      />
      {#if activeSegment}
        <text
          class="hd-hub-primary"
          x={DIAL_CENTER}
          y={DIAL_CENTER - 4.5}
          text-anchor="middle"
          dominant-baseline="central"
          aria-hidden="true"
        >
          {activeSegment.shortRange}
        </text>
        {#if activeSegment.ring === "day"}
          <g
            class="hd-hub-icon-day"
            transform={`translate(${DIAL_CENTER - 5}, ${DIAL_CENTER + 3}) scale(0.625)`}
            fill="none"
            stroke="currentColor"
            stroke-width="1.6"
            stroke-linecap="round"
            aria-hidden="true"
          >
            <circle cx="8" cy="8" r="3" />
            <path d="M8 1.5v1.6M8 12.9v1.6M1.5 8h1.6M12.9 8h1.6M3.4 3.4l1.1 1.1M11.5 11.5l1.1 1.1M12.6 3.4l-1.1 1.1M4.5 11.5l-1.1 1.1" />
          </g>
        {:else}
          <g
            class="hd-hub-icon-night"
            transform={`translate(${DIAL_CENTER - 5}, ${DIAL_CENTER + 3}) scale(0.625)`}
            fill="none"
            stroke="currentColor"
            stroke-width="1.6"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d="M13 9.8A5.2 5.2 0 1 1 6.2 3a4.1 4.1 0 0 0 6.8 6.8Z" />
          </g>
        {/if}
      {:else}
        <text
          class="hd-hub-primary"
          x={DIAL_CENTER}
          y={DIAL_CENTER - 4}
          text-anchor="middle"
          dominant-baseline="central"
          aria-hidden="true"
        >
          24h
        </text>
        <text
          class="hd-hub-sub"
          x={DIAL_CENTER}
          y={DIAL_CENTER + 8.5}
          text-anchor="middle"
          dominant-baseline="central"
          aria-hidden="true"
        >
          12 × 2h
        </text>
      {/if}
    </svg>

    <div class="hd-legend" aria-hidden="true">
      <div class="hd-legend-row">
        <span class="hd-legend-item">
          <span class="hd-swatch auspicious"></span>
          {copy.auspicious}
        </span>
        <span class="hd-legend-item">
          <span class="hd-swatch"></span>
          {copy.inauspicious}
        </span>
      </div>
      <div class="hd-legend-rings">
        <span class="hd-legend-ring">{@render periodIcon("day")}{copy.outerLegend}</span>
        <span class="hd-legend-ring">{@render periodIcon("night")}{copy.innerLegend}</span>
      </div>
    </div>
  </div>

  <!-- Right: Auspicious hours badge listing, synchronized with the wheel -->
  <div class="hd-list-panel" role="group" aria-label={copy.listAria}>
    <div class="hd-list-grid">
      {#each auspiciousSlots as slot (slot.chi)}
        {@const isActive = activeChi === slot.chi}
        {@const isNow = isToday && currentChiIndex === slot.chiIndex}
        <button
          type="button"
          class={["hd-badge", { active: isActive, now: isNow }]}
          data-hd-interactive="true"
          data-ring={slot.ring}
          aria-pressed={pinnedChi === slot.chi}
          onpointerenter={(e) => handleSegmentPointerEnter(e, slot.chi)}
          onpointerleave={(e) => handleSegmentPointerLeave(e, slot.chi)}
          onfocus={(e) => handleSegmentFocus(e, slot.chi)}
          onblur={() => {
            if (focusedChi === slot.chi) focusedChi = null
          }}
          onclick={() => handleSegmentClick(slot.chi)}
        >
          <span class="hd-badge-top">
            <span class="hd-badge-icon" aria-hidden="true">{slot.icon}</span>
            <strong class="hd-badge-name">{slot.localizedChi}</strong>
            {#if isNow}
              <span class="hd-badge-now">{copy.now}</span>
            {/if}
            <span class="hd-badge-period" aria-hidden="true">{@render periodIcon(slot.ring)}</span>
          </span>
          <span class="hd-badge-time">{slot.timeRange}</span>
        </button>
      {/each}
    </div>
    <p class="hd-hint">{copy.hint}</p>
  </div>

  <!-- Top-layer anchored tooltip/popover for hover & tap -->
  <Popover
    open={Boolean(activeSegment && activeAnchor)}
    modal={false}
    onOpenChange={(nextOpen, details) => {
      if (!nextOpen) {
        if (
          details.reason === "outside-press" &&
          details.event?.target instanceof Element &&
          details.event.target.closest("[data-hd-interactive]")
        ) {
          details.cancel()
          return
        }
        pinnedChi = null
        hoveredChi = null
        focusedChi = null
      }
    }}
  >
    <PopoverContent
      class="hd-tooltip-popover"
      anchor={activeAnchor}
      initialFocus="none"
      finalFocus="none"
      side="top"
      align="center"
      sideOffset={8}
      collisionPadding={10}
    >
      {#if activeSegment}
        <PopoverTitle class="hd-tooltip-title">
          <span class="hd-tooltip-icon" aria-hidden="true">{activeSegment.icon}</span>
          <span class="hd-tooltip-heading">{formatSegmentHeading(activeSegment)}</span>
          <span class={["hd-tooltip-status", { auspicious: activeSegment.isAuspicious }]}>
            {activeSegment.isAuspicious ? copy.auspicious : copy.inauspicious}
          </span>
        </PopoverTitle>
        <div class="hd-tooltip-meta">
          <span class="hd-tooltip-time">{activeSegment.timeRange}</span>
          <span aria-hidden="true">·</span>
          <span>{activeSegment.ring === "day" ? copy.dayRing : copy.nightRing}</span>
          {#if isToday && currentChiIndex === activeSegment.chiIndex}
            <span class="hd-tooltip-now">{copy.now}</span>
          {/if}
        </div>
        <div class="hd-tooltip-star">
          <span>{copy.starLabel}:</span>
          <strong>{activeSegment.localizedStar}</strong>
        </div>
      {/if}
    </PopoverContent>
  </Popover>
</div>

<style>
  .hd-split {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    gap: 1rem;
    align-items: center;
    padding: 0.65rem 0.75rem;
    border-radius: 8px;
    border: 1px solid var(--color-border, rgba(101, 93, 83, 0.18));
    background: var(--color-surface-subtle, #faf8f4);
  }

  .hd-split.compact {
    gap: 0.75rem;
    padding: 0.55rem 0.65rem;
  }

  .hd-wheel-panel {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.45rem;
  }

  .hd-dial-svg {
    width: 212px;
    height: 212px;
    display: block;
    overflow: visible;
    user-select: none;
    -webkit-user-select: none;
  }

  .hd-split.compact .hd-dial-svg {
    width: 178px;
    height: 178px;
  }

  .hd-rim-track {
    fill: none;
    stroke: var(--color-border, rgba(101, 93, 83, 0.18));
    stroke-width: 1;
  }

  .hd-ring-divider {
    fill: none;
    stroke: var(--color-border, rgba(101, 93, 83, 0.24));
    stroke-width: 0.9;
    stroke-dasharray: 2.5 3;
  }

  .hd-cardinal {
    fill: var(--color-secondary, #655d53);
    font-size: 9.5px;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }

  .hd-segment {
    cursor: pointer;
    outline: none;
    transition: opacity 150ms ease;
  }

  .hd-dial-svg.has-active .hd-segment:not(.active) {
    opacity: 0.3;
  }

  .hd-wedge {
    fill: #f0ece3;
    stroke: rgba(101, 93, 83, 0.22);
    stroke-width: 1;
    transition: fill 140ms ease, stroke 140ms ease, stroke-width 140ms ease, filter 140ms ease;
  }

  .hd-segment.hd-ring-night .hd-wedge {
    fill: #e7e1d5;
  }

  .hd-segment.auspicious.hd-ring-day .hd-wedge {
    fill: #fdecc8;
    stroke: #c87a19;
    stroke-width: 1.35;
  }

  .hd-segment.auspicious.hd-ring-night .hd-wedge {
    fill: #fbe2cc;
    stroke: #c84b31;
    stroke-width: 1.35;
  }

  .hd-segment:hover .hd-wedge,
  .hd-segment.active .hd-wedge,
  .hd-segment:focus-visible .hd-wedge {
    fill: #dfd8ca;
    stroke: var(--color-primary, #1c1917);
    stroke-width: 2.2;
    filter: none;
  }

  .hd-segment.auspicious:hover .hd-wedge,
  .hd-segment.auspicious.active .hd-wedge,
  .hd-segment.auspicious:focus-visible .hd-wedge {
    fill: #f7c966;
    stroke: #b45309;
    stroke-width: 2.4;
    filter: none;
  }

  .hd-segment.auspicious.hd-ring-night:hover .hd-wedge,
  .hd-segment.auspicious.hd-ring-night.active .hd-wedge,
  .hd-segment.auspicious.hd-ring-night:focus-visible .hd-wedge {
    fill: #f4ad74;
    stroke: #b93815;
  }

  .hd-active-outline {
    fill: none;
    stroke: var(--color-primary, #1c1917);
    stroke-width: 2.8;
    stroke-linejoin: round;
    pointer-events: none;
    filter: drop-shadow(0 0 4px rgba(28, 25, 23, 0.25));
  }

  .hd-active-outline.auspicious.hd-ring-day {
    stroke: #b45309;
    filter: drop-shadow(0 0 5px rgba(200, 122, 25, 0.55));
  }

  .hd-active-outline.auspicious.hd-ring-night {
    stroke: #b93815;
    filter: drop-shadow(0 0 5px rgba(200, 75, 49, 0.55));
  }

  .hd-seg-icon {
    pointer-events: none;
    opacity: 0.48;
    filter: grayscale(0.45);
    transform-box: fill-box;
    transform-origin: center;
    transition: opacity 140ms ease, filter 140ms ease, transform 140ms ease;
  }

  .hd-seg-icon-day {
    font-size: 16px;
  }

  .hd-seg-icon-night {
    font-size: 13px;
  }

  .hd-segment.auspicious .hd-seg-icon,
  .hd-segment.active .hd-seg-icon,
  .hd-segment:hover .hd-seg-icon,
  .hd-segment:focus-visible .hd-seg-icon {
    opacity: 1;
    filter: none;
  }

  .hd-segment.active .hd-seg-icon,
  .hd-segment:hover .hd-seg-icon,
  .hd-segment:focus-visible .hd-seg-icon {
    transform: scale(1.18);
  }

  .hd-now-dot {
    fill: var(--color-tertiary, #c84b31);
    stroke: var(--color-surface, #ffffff);
    stroke-width: 1.4;
    pointer-events: none;
  }

  .hd-hub {
    fill: var(--color-surface, #ffffff);
    stroke: var(--color-border-strong, rgba(101, 93, 83, 0.3));
    stroke-width: 1.2;
    transition: stroke 140ms ease, stroke-width 140ms ease;
  }

  .hd-hub.has-active {
    stroke: var(--color-primary, #1c1917);
    stroke-width: 1.5;
  }

  .hd-hub.has-active.auspicious {
    stroke: var(--color-tertiary, #c84b31);
    stroke-width: 1.6;
  }

  .hd-hub-primary {
    fill: var(--color-primary, #1c1917);
    font-size: 10.5px;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    pointer-events: none;
  }

  .hd-hub-sub {
    fill: var(--color-secondary, #655d53);
    font-size: 7.5px;
    font-weight: 600;
    pointer-events: none;
  }

  .hd-hub-icon-day {
    color: #c87a19;
    pointer-events: none;
  }

  .hd-hub-icon-night {
    color: #655d53;
    pointer-events: none;
  }

  .hd-period-svg {
    display: inline-block;
    flex-shrink: 0;
  }

  .hd-period-day {
    color: #c87a19;
  }

  .hd-period-night {
    color: var(--color-secondary, #655d53);
  }

  .hd-legend {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.18rem;
    font-size: 0.68rem;
    color: var(--color-secondary, #655d53);
    text-align: center;
  }

  .hd-legend-row {
    display: flex;
    align-items: center;
    gap: 0.7rem;
    flex-wrap: wrap;
    justify-content: center;
  }

  .hd-legend-item {
    display: inline-flex;
    align-items: center;
    gap: 0.28rem;
    font-weight: 600;
  }

  .hd-swatch {
    width: 9px;
    height: 9px;
    border-radius: 3px;
    background: #ece7dc;
    border: 1px solid rgba(101, 93, 83, 0.3);
  }

  .hd-swatch.auspicious {
    background: #fdecc8;
    border-color: #c87a19;
  }

  .hd-legend-rings {
    display: flex;
    align-items: center;
    gap: 0.55rem;
    flex-wrap: wrap;
    justify-content: center;
    font-size: 0.65rem;
    opacity: 0.9;
  }

  .hd-legend-ring {
    display: inline-flex;
    align-items: center;
    gap: 0.22rem;
  }

  .hd-list-panel {
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
    min-width: 0;
  }

  .hd-list-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.4rem;
  }

  .hd-badge {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 0.12rem;
    padding: 0.38rem 0.55rem;
    border-radius: 6px;
    border: 1px solid var(--color-border, rgba(101, 93, 83, 0.2));
    background: var(--color-surface, #ffffff);
    color: var(--color-secondary, #655d53);
    font: inherit;
    text-align: start;
    cursor: pointer;
    touch-action: manipulation;
    transition: border-color 140ms ease, background-color 140ms ease, box-shadow 140ms ease;
  }

  .hd-badge:hover,
  .hd-badge.active,
  .hd-badge:focus-visible {
    border-color: var(--color-tertiary, #c84b31);
    background: color-mix(in srgb, #fdecc8 42%, var(--color-surface, #ffffff));
    box-shadow: 0 1px 4px rgba(200, 75, 49, 0.14);
    outline: none;
  }

  .hd-badge.now {
    border-color: color-mix(in srgb, var(--color-tertiary, #c84b31) 55%, var(--color-border));
  }

  .hd-badge-top {
    display: flex;
    align-items: center;
    gap: 0.32rem;
    width: 100%;
    min-width: 0;
  }

  .hd-badge-icon {
    font-size: 0.9rem;
    line-height: 1;
    flex-shrink: 0;
  }

  .hd-badge-name {
    font-size: 0.78rem;
    font-weight: 700;
    color: var(--color-primary, #1c1917);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .hd-badge-period {
    margin-inline-start: auto;
    display: inline-flex;
    align-items: center;
    opacity: 0.85;
    flex-shrink: 0;
  }

  .hd-badge-now {
    font-size: 0.6rem;
    font-weight: 700;
    padding: 0.05rem 0.28rem;
    border-radius: 4px;
    background: var(--color-tertiary, #c84b31);
    color: #ffffff;
    flex-shrink: 0;
  }

  .hd-badge-time {
    font-size: 0.72rem;
    font-variant-numeric: tabular-nums;
    color: var(--color-secondary, #655d53);
  }

  .hd-hint {
    margin: 0;
    font-size: 0.68rem;
    color: var(--color-secondary, #655d53);
    opacity: 0.85;
  }

  :global(.hd-tooltip-popover) {
    margin: 0;
    max-width: 16.5rem;
    padding: 0.55rem 0.7rem;
    border-radius: 8px;
    border: 1px solid var(--color-border-strong, rgba(101, 93, 83, 0.28));
    background: var(--color-surface, #ffffff);
    color: var(--color-primary, #1c1917);
    box-shadow: 0 10px 26px rgba(28, 25, 23, 0.18);
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    pointer-events: none;
    transform-origin: var(--transform-origin);
    transition: opacity 130ms ease, transform 130ms ease;
  }

  :global(.hd-tooltip-popover[data-starting-style]),
  :global(.hd-tooltip-popover[data-ending-style]) {
    opacity: 0;
    transform: scale(0.96);
  }

  :global(.hd-tooltip-title) {
    margin: 0;
    display: flex;
    align-items: center;
    gap: 0.35rem;
    font-size: 0.82rem;
    font-weight: 700;
    line-height: 1.25;
  }

  .hd-tooltip-icon {
    font-size: 0.95rem;
    line-height: 1;
  }

  .hd-tooltip-heading {
    white-space: nowrap;
  }

  .hd-tooltip-status {
    margin-inline-start: auto;
    font-size: 0.66rem;
    font-weight: 700;
    padding: 0.1rem 0.38rem;
    border-radius: 4px;
    background: var(--color-surface-hover, #f0ebe1);
    color: var(--color-secondary, #655d53);
    white-space: nowrap;
  }

  .hd-tooltip-status.auspicious {
    background: #fef0c7;
    color: #9a3412;
  }

  .hd-tooltip-meta {
    display: flex;
    align-items: center;
    gap: 0.32rem;
    flex-wrap: wrap;
    font-size: 0.72rem;
    color: var(--color-secondary, #655d53);
  }

  .hd-tooltip-time {
    font-weight: 650;
    font-variant-numeric: tabular-nums;
    color: var(--color-primary, #1c1917);
  }

  .hd-tooltip-now {
    font-size: 0.64rem;
    font-weight: 700;
    padding: 0.06rem 0.3rem;
    border-radius: 4px;
    background: var(--color-tertiary, #c84b31);
    color: #ffffff;
  }

  .hd-tooltip-star {
    font-size: 0.72rem;
    color: var(--color-secondary, #655d53);
    display: flex;
    align-items: center;
    gap: 0.3rem;
  }

  .hd-tooltip-star strong {
    color: var(--color-primary, #1c1917);
  }

  /* Dark mode */
  :global(html[data-theme="dark"]) .hd-split,
  :global(html.dark) .hd-split {
    background: rgba(255, 255, 255, 0.03);
    border-color: rgba(255, 255, 255, 0.1);
  }

  :global(html[data-theme="dark"]) .hd-rim-track,
  :global(html.dark) .hd-rim-track {
    stroke: rgba(255, 255, 255, 0.12);
  }

  :global(html[data-theme="dark"]) .hd-ring-divider,
  :global(html.dark) .hd-ring-divider {
    stroke: rgba(255, 255, 255, 0.16);
  }

  :global(html[data-theme="dark"]) .hd-cardinal,
  :global(html.dark) .hd-cardinal,
  :global(html[data-theme="dark"]) .hd-hub-sub,
  :global(html.dark) .hd-hub-sub {
    fill: #a8a29e;
  }

  :global(html[data-theme="dark"]) .hd-wedge,
  :global(html.dark) .hd-wedge {
    fill: rgba(255, 255, 255, 0.055);
    stroke: rgba(255, 255, 255, 0.11);
  }

  :global(html[data-theme="dark"]) .hd-segment.hd-ring-night .hd-wedge,
  :global(html.dark) .hd-segment.hd-ring-night .hd-wedge {
    fill: rgba(255, 255, 255, 0.03);
  }

  :global(html[data-theme="dark"]) .hd-segment.auspicious.hd-ring-day .hd-wedge,
  :global(html.dark) .hd-segment.auspicious.hd-ring-day .hd-wedge {
    fill: rgba(245, 158, 11, 0.24);
    stroke: #f59e0b;
  }

  :global(html[data-theme="dark"]) .hd-segment.auspicious.hd-ring-night .hd-wedge,
  :global(html.dark) .hd-segment.auspicious.hd-ring-night .hd-wedge {
    fill: rgba(234, 88, 12, 0.24);
    stroke: #fb923c;
  }

  :global(html[data-theme="dark"]) .hd-segment:hover .hd-wedge,
  :global(html.dark) .hd-segment:hover .hd-wedge,
  :global(html[data-theme="dark"]) .hd-segment.active .hd-wedge,
  :global(html.dark) .hd-segment.active .hd-wedge,
  :global(html[data-theme="dark"]) .hd-segment:focus-visible .hd-wedge,
  :global(html.dark) .hd-segment:focus-visible .hd-wedge {
    fill: rgba(255, 255, 255, 0.18);
    stroke: #f8fafc;
    filter: none;
  }

  :global(html[data-theme="dark"]) .hd-segment.auspicious:hover .hd-wedge,
  :global(html.dark) .hd-segment.auspicious:hover .hd-wedge,
  :global(html[data-theme="dark"]) .hd-segment.auspicious.active .hd-wedge,
  :global(html.dark) .hd-segment.auspicious.active .hd-wedge,
  :global(html[data-theme="dark"]) .hd-segment.auspicious:focus-visible .hd-wedge,
  :global(html.dark) .hd-segment.auspicious:focus-visible .hd-wedge {
    fill: rgba(245, 158, 11, 0.56);
    stroke: #fde68a;
    filter: none;
  }

  :global(html[data-theme="dark"]) .hd-segment.auspicious.hd-ring-night:hover .hd-wedge,
  :global(html.dark) .hd-segment.auspicious.hd-ring-night:hover .hd-wedge,
  :global(html[data-theme="dark"]) .hd-segment.auspicious.hd-ring-night.active .hd-wedge,
  :global(html.dark) .hd-segment.auspicious.hd-ring-night.active .hd-wedge,
  :global(html[data-theme="dark"]) .hd-segment.auspicious.hd-ring-night:focus-visible .hd-wedge,
  :global(html.dark) .hd-segment.auspicious.hd-ring-night:focus-visible .hd-wedge {
    fill: rgba(234, 88, 12, 0.58);
    stroke: #fdba74;
  }

  :global(html[data-theme="dark"]) .hd-active-outline,
  :global(html.dark) .hd-active-outline {
    stroke: #f8fafc;
    filter: drop-shadow(0 0 5px rgba(248, 250, 252, 0.45));
  }

  :global(html[data-theme="dark"]) .hd-active-outline.auspicious.hd-ring-day,
  :global(html.dark) .hd-active-outline.auspicious.hd-ring-day {
    stroke: #fde68a;
    filter: drop-shadow(0 0 6px rgba(251, 191, 36, 0.65));
  }

  :global(html[data-theme="dark"]) .hd-active-outline.auspicious.hd-ring-night,
  :global(html.dark) .hd-active-outline.auspicious.hd-ring-night {
    stroke: #fdba74;
    filter: drop-shadow(0 0 6px rgba(251, 146, 60, 0.65));
  }

  :global(html[data-theme="dark"]) .hd-hub,
  :global(html.dark) .hd-hub {
    fill: #18181b;
    stroke: rgba(255, 255, 255, 0.16);
  }

  :global(html[data-theme="dark"]) .hd-hub.has-active,
  :global(html.dark) .hd-hub.has-active {
    stroke: #f8fafc;
  }

  :global(html[data-theme="dark"]) .hd-hub.has-active.auspicious,
  :global(html.dark) .hd-hub.has-active.auspicious {
    stroke: #fbbf24;
  }

  :global(html[data-theme="dark"]) .hd-hub-primary,
  :global(html.dark) .hd-hub-primary {
    fill: #f8fafc;
  }

  :global(html[data-theme="dark"]) .hd-hub-icon-day,
  :global(html.dark) .hd-hub-icon-day,
  :global(html[data-theme="dark"]) .hd-period-day,
  :global(html.dark) .hd-period-day {
    color: #fbbf24;
  }

  :global(html[data-theme="dark"]) .hd-hub-icon-night,
  :global(html.dark) .hd-hub-icon-night,
  :global(html[data-theme="dark"]) .hd-period-night,
  :global(html.dark) .hd-period-night {
    color: #a8a29e;
  }

  :global(html[data-theme="dark"]) .hd-now-dot,
  :global(html.dark) .hd-now-dot {
    stroke: #18181b;
  }

  :global(html[data-theme="dark"]) .hd-swatch,
  :global(html.dark) .hd-swatch {
    background: rgba(255, 255, 255, 0.08);
    border-color: rgba(255, 255, 255, 0.18);
  }

  :global(html[data-theme="dark"]) .hd-swatch.auspicious,
  :global(html.dark) .hd-swatch.auspicious {
    background: rgba(245, 158, 11, 0.3);
    border-color: #f59e0b;
  }

  :global(html[data-theme="dark"]) .hd-badge,
  :global(html.dark) .hd-badge {
    background: #18181b;
    border-color: rgba(255, 255, 255, 0.11);
    color: #d4d4d8;
  }

  :global(html[data-theme="dark"]) .hd-badge:hover,
  :global(html.dark) .hd-badge:hover,
  :global(html[data-theme="dark"]) .hd-badge.active,
  :global(html.dark) .hd-badge.active,
  :global(html[data-theme="dark"]) .hd-badge:focus-visible,
  :global(html.dark) .hd-badge:focus-visible {
    background: rgba(245, 158, 11, 0.15);
    border-color: #f59e0b;
  }

  :global(html[data-theme="dark"]) .hd-badge-name,
  :global(html.dark) .hd-badge-name {
    color: #f8fafc;
  }

  :global(html[data-theme="dark"]) .hd-badge-time,
  :global(html.dark) .hd-badge-time {
    color: #a8a29e;
  }

  :global(html[data-theme="dark"]) :global(.hd-tooltip-popover),
  :global(html.dark) :global(.hd-tooltip-popover) {
    background: #1c1917;
    border-color: rgba(255, 255, 255, 0.16);
    color: #f8fafc;
    box-shadow: 0 14px 32px rgba(0, 0, 0, 0.5);
  }

  :global(html[data-theme="dark"]) .hd-tooltip-status,
  :global(html.dark) .hd-tooltip-status {
    background: rgba(255, 255, 255, 0.1);
    color: #d4d4d8;
  }

  :global(html[data-theme="dark"]) .hd-tooltip-status.auspicious,
  :global(html.dark) .hd-tooltip-status.auspicious {
    background: rgba(245, 158, 11, 0.22);
    color: #fcd34d;
  }

  :global(html[data-theme="dark"]) .hd-tooltip-time,
  :global(html.dark) .hd-tooltip-time,
  :global(html[data-theme="dark"]) .hd-tooltip-star strong,
  :global(html.dark) .hd-tooltip-star strong {
    color: #f8fafc;
  }

  @media (max-width: 540px) {
    .hd-split {
      grid-template-columns: 1fr;
      justify-items: center;
    }

    .hd-list-panel {
      width: 100%;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .hd-segment,
    .hd-wedge,
    .hd-seg-icon,
    .hd-hub,
    .hd-badge,
    :global(.hd-tooltip-popover) {
      transition: none;
    }
  }
</style>
