<!--
  The followed calendars shown above the month grid: one chip per calendar in
  its colour. Pressing a chip shows or hides that calendar's events (saved with
  the subscription, so it holds on every device).
-->
<script lang="ts">
  import { CALENDAR_EVENT_HUES } from "../../lib/notes/calendarLayout"
  import type { ExternalCalendarRef } from "../../lib/sync/model"

  interface Props {
    calendars: readonly ExternalCalendarRef[]
    label: string
    showTitle: string
    hideTitle: string
    busyId?: string | null
    onToggle: (calendar: ExternalCalendarRef) => void
  }

  const { calendars, label, showTitle, hideTitle, busyId = null, onToggle }: Props = $props()
</script>

<div class="cal-legend" role="group" aria-label={label} data-external-legend>
  <span class="cal-legend__label" aria-hidden="true">
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.07 0l3-3a5 5 0 0 0-7.07-7.07l-1.5 1.5" /><path d="M14 11a5 5 0 0 0-7.07 0l-3 3a5 5 0 0 0 7.07 7.07l1.5-1.5" /></svg>
    {label}
  </span>
  {#each calendars as calendar (calendar.id)}
    <button
      type="button"
      class="cal-legend__chip"
      aria-pressed={calendar.showInCalendar}
      title={(calendar.showInCalendar ? hideTitle : showTitle).replace("{name}", calendar.name)}
      disabled={busyId === calendar.id}
      style:--event-hue={CALENDAR_EVENT_HUES[calendar.color]}
      data-calendar={calendar.id}
      onclick={() => onToggle(calendar)}
    >
      <span class="cal-legend__dot" aria-hidden="true"></span>
      <span class="cal-legend__name">{calendar.name}</span>
    </button>
  {/each}
</div>

<style>
  .cal-legend {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.3rem 0.4rem;
    min-width: 0;
    padding: 0 0.1rem 0.5rem;
  }

  .cal-legend__label {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    font-size: 0.72rem;
    font-weight: 650;
    color: var(--color-secondary);
  }

  .cal-legend__chip {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    max-width: 100%;
    min-height: 30px;
    padding: 0 0.6rem;
    border: 1px solid oklch(0.56 0.125 var(--event-hue, 250) / 0.4);
    border-radius: 999px;
    background: oklch(0.56 0.125 var(--event-hue, 250) / 0.12);
    color: var(--color-primary);
    font: inherit;
    font-size: 0.76rem;
    font-weight: 600;
    cursor: pointer;
    transition:
      background-color 140ms ease,
      border-color 140ms ease,
      opacity 140ms ease,
      transform 100ms ease;
  }

  .cal-legend__chip:hover:not(:disabled) {
    background: oklch(0.56 0.125 var(--event-hue, 250) / 0.2);
  }

  .cal-legend__chip:active:not(:disabled) {
    transform: scale(0.97);
  }

  .cal-legend__chip:focus-visible {
    outline: 2px solid var(--color-tertiary);
    outline-offset: 2px;
  }

  .cal-legend__chip:disabled {
    cursor: progress;
    opacity: 0.6;
  }

  .cal-legend__dot {
    flex: none;
    width: 9px;
    height: 9px;
    border-radius: 50%;
    background: oklch(0.56 0.125 var(--event-hue, 250));
    box-sizing: border-box;
  }

  .cal-legend__name {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    max-width: 14rem;
  }

  /* Hidden: no fill, a hollow dot, the name struck through. */
  .cal-legend__chip[aria-pressed="false"] {
    border-color: var(--color-border-strong);
    background: transparent;
    color: var(--color-secondary);
  }

  .cal-legend__chip[aria-pressed="false"] .cal-legend__dot {
    background: transparent;
    border: 1.5px solid var(--color-secondary);
  }

  .cal-legend__chip[aria-pressed="false"] .cal-legend__name {
    text-decoration: line-through;
    text-decoration-color: color-mix(in oklab, var(--color-secondary) 60%, transparent);
  }

  @media (pointer: coarse) {
    .cal-legend__chip {
      min-height: 40px;
      padding: 0 0.8rem;
      font-size: 0.82rem;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .cal-legend__chip {
      transition: none;
    }
  }
</style>
