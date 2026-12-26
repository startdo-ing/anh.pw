<!--
  Details of one event from a followed calendar. Read-only, and everything it
  shows from the feed is rendered as plain text: no markup, no live links.
-->
<script lang="ts">
  import { CALENDAR_EVENT_HUES } from "../../lib/notes/calendarLayout"
  import type { ExternalOccurrence } from "../../lib/sync/model"

  interface Props {
    occurrence: ExternalOccurrence | null
    dateLocale: string
    labels: {
      untitled: string
      allDay: string
      tentative: string
      where: string
      link: string
      readOnly: string
      close: string
      from: string
    }
    onClose: () => void
  }

  const { occurrence, dateLocale, labels, onClose }: Props = $props()

  let dialog = $state<HTMLDialogElement | null>(null)
  let closeButton = $state<HTMLButtonElement | null>(null)

  // Opening and closing the native dialog is a DOM side effect of `occurrence`.
  $effect(() => {
    if (!dialog) return
    if (occurrence && !dialog.open) {
      dialog.showModal()
      // Otherwise a long description, being scrollable, takes the focus.
      closeButton?.focus({ preventScroll: true })
    }
    else if (!occurrence && dialog.open) dialog.close()
  })

  const dayFormat = $derived(
    new Intl.DateTimeFormat(dateLocale, {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    }),
  )

  function day(dateStr: string): string {
    const time = Date.parse(`${dateStr}T00:00:00Z`)
    return Number.isFinite(time) ? dayFormat.format(new Date(time)) : dateStr
  }

  const when = $derived.by(() => {
    if (!occurrence) return ""
    if (occurrence.isAllDay) {
      return occurrence.spanEndDateStr > occurrence.spanStartDateStr
        ? `${day(occurrence.spanStartDateStr)} → ${day(occurrence.spanEndDateStr)}`
        : `${day(occurrence.spanStartDateStr)} · ${labels.allDay}`
    }
    const time = occurrence.endTime
      ? `${occurrence.startTime}–${occurrence.endTime}`
      : (occurrence.startTime ?? "")
    return `${day(occurrence.spanStartDateStr)} · ${time}`
  })
</script>

<dialog
  bind:this={dialog}
  class="ext-event"
  aria-labelledby="ext-event-title"
  onclose={onClose}
  onclick={(event) => {
    if (event.target === dialog) dialog?.close()
  }}
  data-external-event-dialog
>
  {#if occurrence}
    <div class="ext-event__body" style:--event-hue={CALENDAR_EVENT_HUES[occurrence.color ?? 0]}>
      <p class="ext-event__calendar">
        <span class="ext-event__dot" aria-hidden="true"></span>
        <span class="ext-event__calendar-name">{labels.from.replace("{name}", occurrence.external.calendarName)}</span>
        {#if occurrence.external.tentative}
          <span class="ext-event__badge">{labels.tentative}</span>
        {/if}
      </p>
      <h3 class="ext-event__title" id="ext-event-title">{occurrence.title || labels.untitled}</h3>
      <p class="ext-event__when">{when}</p>
      {#if occurrence.location}
        <p class="ext-event__row"><span class="ext-event__key">{labels.where}</span> <span>{occurrence.location}</span></p>
      {/if}
      {#if occurrence.external.url}
        <p class="ext-event__row"><span class="ext-event__key">{labels.link}</span> <span class="ext-event__url">{occurrence.external.url}</span></p>
      {/if}
      {#if occurrence.external.description}
        <p class="ext-event__description">{occurrence.external.description}</p>
      {/if}
      <p class="ext-event__note">{labels.readOnly}</p>
      <div class="ext-event__actions">
        <button type="button" class="ext-event__close" bind:this={closeButton} onclick={() => dialog?.close()}>{labels.close}</button>
      </div>
    </div>
  {/if}
</dialog>

<style>
  .ext-event {
    width: min(30rem, calc(100vw - 2rem));
    max-height: min(80dvh, 40rem);
    /* The CSS reset drops the native centring. */
    margin: auto;
    padding: 0;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg, 10px);
    background: var(--color-surface);
    color: var(--color-primary);
    box-shadow: 0 18px 48px rgba(0, 0, 0, 0.22);
    overflow: auto;
  }

  .ext-event::backdrop {
    background: rgba(20, 18, 14, 0.42);
  }

  .ext-event[open] {
    animation: ext-event-in 160ms var(--ease-out, ease-out);
  }

  @keyframes ext-event-in {
    from {
      opacity: 0;
      transform: translateY(6px) scale(0.98);
    }
  }

  .ext-event__body {
    display: flex;
    flex-direction: column;
    gap: 0.55rem;
    padding: 1.1rem 1.2rem 1rem;
  }

  .ext-event__body p,
  .ext-event__title {
    margin: 0;
  }

  .ext-event__calendar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.4rem;
    font-size: 0.78rem;
    font-weight: 650;
    color: oklch(0.45 0.13 var(--event-hue, 250));
  }

  :global(html[data-theme="dark"]) .ext-event__calendar,
  :global(html.dark) .ext-event__calendar {
    color: oklch(0.8 0.11 var(--event-hue, 250));
  }

  .ext-event__dot {
    width: 9px;
    height: 9px;
    border-radius: 50%;
    background: oklch(0.56 0.125 var(--event-hue, 250));
  }

  .ext-event__calendar-name {
    overflow-wrap: anywhere;
  }

  .ext-event__badge {
    padding: 0.08rem 0.45rem;
    border-radius: 999px;
    background: var(--color-surface-subtle);
    color: var(--color-secondary);
    font-size: 0.68rem;
    font-weight: 700;
  }

  .ext-event__title {
    font-size: 1.12rem;
    font-weight: 700;
    line-height: 1.3;
    overflow-wrap: anywhere;
  }

  .ext-event__when {
    font-size: 0.9rem;
    color: var(--color-primary);
  }

  .ext-event__row {
    display: flex;
    gap: 0.5rem;
    font-size: 0.86rem;
    line-height: 1.5;
    overflow-wrap: anywhere;
  }

  .ext-event__key {
    flex: none;
    min-width: 4.5rem;
    color: var(--color-secondary);
  }

  .ext-event__url {
    font-family: var(--font-mono, ui-monospace, monospace);
    font-size: 0.78rem;
    user-select: all;
  }

  .ext-event__description {
    max-height: 14rem;
    padding: 0.6rem 0.7rem;
    border-radius: var(--radius-md, 6px);
    background: var(--color-surface-subtle);
    flex: none;
    font-size: 0.86rem;
    line-height: 1.55;
    white-space: pre-wrap;
    overflow: auto;
    overflow-wrap: anywhere;
  }

  .ext-event__note {
    font-size: 0.78rem;
    line-height: 1.5;
    color: var(--color-secondary);
  }

  /* Stays in reach while a long event scrolls under it. */
  .ext-event__actions {
    position: sticky;
    bottom: 0;
    display: flex;
    justify-content: flex-end;
    margin: 0 -1.2rem -1rem;
    padding: 0.6rem 1.2rem 1rem;
    background: var(--color-surface);
  }

  .ext-event__close {
    min-height: 40px;
    padding: 0 1rem;
    border: 1px solid var(--color-border-strong);
    border-radius: var(--radius-md, 6px);
    background: var(--color-surface);
    color: var(--color-primary);
    font: inherit;
    font-size: 0.86rem;
    font-weight: 600;
    cursor: pointer;
  }

  .ext-event__close:hover {
    background: var(--color-surface-hover);
  }

  .ext-event__close:focus-visible {
    outline: 2px solid var(--color-tertiary);
    outline-offset: 2px;
  }

  @media (prefers-reduced-motion: reduce) {
    .ext-event[open] {
      animation: none;
    }
  }
</style>
