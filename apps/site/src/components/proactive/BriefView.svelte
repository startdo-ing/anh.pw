<!--
  One brief or weekly review, rendered from its stored data in the reader's
  language. Used by the /notes/brief page and by the preview in settings.
  Every line links into the app.
-->
<script lang="ts">
  import { type Locale, localeToDateLocale, type Messages } from "../../lib/i18n"
  import { proactiveT } from "../../lib/proactive/clientT"
  import { buildBriefRenderModel, type RenderBlockId } from "../../lib/proactive/render"
  import type { BriefData } from "../../lib/proactive/types"

  interface Props {
    data: BriefData
    /** The opening written by AI, when there is one. */
    summary?: string
    messages: Messages
    locale: Locale
    /** Hide the title (the page shows it in its own header). */
    hideTitle?: boolean
  }

  const { data, summary = "", messages, locale, hideTitle = false }: Props = $props()

  const COLLAPSED_LINES = 8

  type IconName =
    | "calendar"
    | "check"
    | "alert"
    | "habit"
    | "refresh"
    | "target"
    | "people"
    | "gift"
    | "pen"

  const BLOCK_ICONS: Record<RenderBlockId, IconName> = {
    events_today: "calendar",
    events_tomorrow: "calendar",
    tasks_today: "check",
    tasks_overdue: "alert",
    habits_today: "habit",
    renewals: "refresh",
    goals: "target",
    people: "people",
    birthdays: "gift",
    review_done: "check",
    review_missed: "alert",
    review_goals: "target",
    review_habits: "habit",
    review_people: "people",
    review_journal: "pen",
    next_events: "calendar",
    next_tasks: "check",
    next_renewals: "refresh",
    next_birthdays: "gift",
  }

  const t = $derived(proactiveT(messages))
  const model = $derived(
    buildBriefRenderModel(data, { t, dateLocale: localeToDateLocale(locale), summary }),
  )

  let expanded = $state<Record<string, boolean>>({})
</script>

{#snippet icon(name: IconName)}
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    {#if name === "calendar"}
      <rect x="3" y="4.5" width="18" height="16" rx="2.5" /><path d="M3 9.5h18M8 2.5v4M16 2.5v4" />
    {:else if name === "check"}
      <rect x="3.5" y="3.5" width="17" height="17" rx="3" /><path d="m8 12.2 2.8 2.8L16.2 9.4" />
    {:else if name === "alert"}
      <circle cx="12" cy="12" r="9" /><path d="M12 7.5v5M12 16.2v.3" />
    {:else if name === "habit"}
      <path d="M20.5 12a8.5 8.5 0 1 1-3.2-6.6" /><path d="m8.5 11.8 3 3L20.5 5.5" />
    {:else if name === "refresh"}
      <path d="M20 11a8 8 0 0 0-14.3-4.3L4 8.5M4 4v4.5h4.5M4 13a8 8 0 0 0 14.3 4.3l1.7-1.8M20 20v-4.5h-4.5" />
    {:else if name === "target"}
      <circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /><circle cx="12" cy="12" r="1.2" />
    {:else if name === "people"}
      <circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5M16 4.8a3.5 3.5 0 0 1 0 6.4M18.5 14.9c1.7.8 2.7 2.5 3 5.1" />
    {:else if name === "gift"}
      <rect x="3.5" y="9" width="17" height="11.5" rx="2" /><path d="M2.5 9h19M12 9v11.5M12 9c-1.5-3.5-6-4-6-1.5S9.5 9 12 9Zm0 0c1.5-3.5 6-4 6-1.5S14.5 9 12 9Z" />
    {:else}
      <path d="M4 20h4L19.5 8.5a2.1 2.1 0 0 0-3-3L5 17v3ZM14.5 7.5l3 3" />
    {/if}
  </svg>
{/snippet}

<article class="brief-view" data-kind={model.kind} data-empty={model.emptyText ? "true" : undefined}>
  {#if !hideTitle}
    <h2 class="brief-view__title">{model.title}</h2>
  {/if}

  {#if model.summary}
    <section class="brief-summary" aria-label={messages["proactive.page.summaryLabel"]}>
      <p class="brief-summary__label">{messages["proactive.page.summaryLabel"]}</p>
      <p class="brief-summary__text">{model.summary}</p>
    </section>
  {/if}

  {#if model.emptyText}
    <div class="brief-empty">
      <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8" />
      </svg>
      <p>{model.emptyText}</p>
    </div>
  {/if}

  {#each model.blocks as block (block.id)}
    {@const showAll = expanded[block.id] || block.lines.length <= COLLAPSED_LINES}
    {@const lines = showAll ? block.lines : block.lines.slice(0, COLLAPSED_LINES)}
    {@const beyondStored = block.total - block.lines.length}
    <section class="brief-block" data-block={block.id} aria-labelledby="brief-block-{block.id}">
      <header class="brief-block__head">
        <span class="brief-block__icon">{@render icon(BLOCK_ICONS[block.id])}</span>
        <h3 id="brief-block-{block.id}">{block.heading}</h3>
        {#if block.total > 0}<span class="brief-block__count">{block.total}</span>{/if}
      </header>
      {#if lines.length > 0}
        <ul class="brief-block__list">
          {#each lines as line, index (index)}
            <li>
              <svelte:element
                this={line.url ? "a" : "div"}
                class="brief-row"
                href={line.url}
                data-lead={line.lead ? "true" : undefined}
              >
                {#if line.lead}<span class="brief-row__lead">{line.lead}</span>{/if}
                <span class="brief-row__main">
                  <span class="brief-row__title">{line.title}</span>
                  {#if line.meta.length > 0}
                    <span class="brief-row__meta">{line.meta.join(" · ")}</span>
                  {/if}
                </span>
                {#if line.badge}
                  <span class="brief-badge" data-tone={line.badge.tone}>{line.badge.text}</span>
                {/if}
                {#if line.url}
                  <svg class="brief-row__chevron" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
                {/if}
              </svelte:element>
            </li>
          {/each}
        </ul>
      {/if}
      {#if !showAll}
        <button
          type="button"
          class="brief-block__more"
          aria-expanded="false"
          onclick={() => {
            expanded[block.id] = true
          }}
        >
          {t("proactive.brief.more", { count: block.total - COLLAPSED_LINES })}
        </button>
      {:else if beyondStored > 0}
        <p class="brief-block__note">{t("proactive.brief.more", { count: beyondStored })}</p>
      {/if}
      {#if block.note}<p class="brief-block__note">{block.note}</p>{/if}
    </section>
  {/each}

  {#each model.footer as item (item.text)}
    {#if item.url}
      <a class="brief-footer" href={item.url}>
        <span>{item.text}</span>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
      </a>
    {:else}
      <p class="brief-footer">{item.text}</p>
    {/if}
  {/each}
</article>

<style>
  .brief-view {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    min-width: 0;
  }

  .brief-view__title {
    margin: 0 0 0.15rem;
    font-size: 1.05rem;
    font-weight: 700;
    line-height: 1.3;
    color: var(--color-primary);
    text-wrap: balance;
  }

  .brief-summary {
    padding: 0.85rem 1rem;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg, 10px);
    background: var(--color-tertiary-soft);
  }

  .brief-summary__label {
    margin: 0 0 0.3rem;
    font-size: 0.68rem;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--color-secondary);
  }

  .brief-summary__text {
    margin: 0;
    font-size: 0.95rem;
    line-height: 1.6;
    color: var(--color-primary);
    text-wrap: pretty;
  }

  .brief-empty {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.6rem;
    padding: 2.4rem 1rem;
    border: 1px dashed var(--color-border-strong);
    border-radius: var(--radius-lg, 10px);
    color: var(--color-secondary);
    text-align: center;
  }

  .brief-empty p {
    margin: 0;
    font-size: 1rem;
    font-weight: 600;
    color: var(--color-primary);
    text-wrap: balance;
  }

  .brief-block {
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg, 10px);
    background: var(--color-surface);
    min-width: 0;
    overflow: hidden;
  }

  .brief-block__head {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.6rem 1rem;
    background: var(--color-surface-subtle);
    border-bottom: 1px solid var(--color-border);
  }

  .brief-block__icon {
    display: inline-flex;
    color: var(--color-secondary);
  }

  .brief-block__head h3 {
    margin: 0;
    font-size: 0.8rem;
    font-weight: 700;
    letter-spacing: 0.02em;
    color: var(--color-primary);
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .brief-block__count {
    margin-left: auto;
    min-width: 1.5rem;
    padding: 0.05rem 0.45rem;
    border-radius: 999px;
    background: var(--color-surface-active);
    color: var(--color-primary);
    font-size: 0.72rem;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    text-align: center;
  }

  .brief-block[data-block="tasks_overdue"] .brief-block__count,
  .brief-block[data-block="review_missed"] .brief-block__count {
    background: var(--color-accent-rose-soft);
    color: var(--color-accent-rose);
  }

  .brief-block__list {
    list-style: none;
    margin: 0;
    padding: 0;
  }

  .brief-block__list li + li {
    border-top: 1px solid var(--color-border);
  }

  .brief-row {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    min-height: 46px;
    padding: 0.5rem 1rem;
    color: inherit;
    text-decoration: none;
    box-sizing: border-box;
  }

  a.brief-row {
    transition: background-color 120ms ease;
  }

  a.brief-row:hover {
    background: var(--color-surface-hover);
  }

  a.brief-row:active {
    background: var(--color-surface-active);
  }

  a.brief-row:focus-visible,
  .brief-block__more:focus-visible,
  a.brief-footer:focus-visible {
    outline: 2px solid var(--color-tertiary);
    outline-offset: -2px;
  }

  .brief-row__lead {
    flex-shrink: 0;
    /* Wide enough for "09:00–10:30", so titles in one list line up. */
    min-width: 5.6rem;
    max-width: 45%;
    font-size: 0.8rem;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    color: var(--color-secondary);
  }

  .brief-row__main {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 0.1rem;
    min-width: 0;
  }

  .brief-row__title {
    font-size: 0.93rem;
    font-weight: 600;
    line-height: 1.35;
    color: var(--color-primary);
    overflow-wrap: anywhere;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }

  .brief-row__meta {
    font-size: 0.8rem;
    line-height: 1.4;
    color: var(--color-secondary);
    overflow-wrap: anywhere;
  }

  .brief-badge {
    flex-shrink: 0;
    max-width: 46%;
    padding: 0.15rem 0.55rem;
    border-radius: 999px;
    background: var(--color-surface-subtle);
    color: var(--color-secondary);
    font-size: 0.74rem;
    font-weight: 700;
    line-height: 1.35;
    text-align: center;
  }

  .brief-badge[data-tone="warn"] {
    background: var(--color-accent-rose-soft);
    color: var(--color-accent-rose);
  }

  .brief-badge[data-tone="good"] {
    background: var(--color-accent-emerald-soft);
    color: var(--color-accent-emerald);
  }

  .brief-badge[data-tone="accent"] {
    background: var(--color-accent-amber-soft);
    color: var(--color-accent-amber);
  }

  .brief-row__chevron {
    flex-shrink: 0;
    color: var(--color-border-strong);
  }

  .brief-block__more {
    display: flex;
    align-items: center;
    width: 100%;
    min-height: 44px;
    padding: 0 1rem;
    border: none;
    border-top: 1px solid var(--color-border);
    background: transparent;
    color: var(--color-tertiary);
    font: inherit;
    font-size: 0.84rem;
    font-weight: 600;
    text-align: left;
    cursor: pointer;
  }

  .brief-block__more:hover {
    background: var(--color-surface-hover);
  }

  .brief-block__note {
    margin: 0;
    padding: 0.6rem 1rem;
    border-top: 1px solid var(--color-border);
    font-size: 0.82rem;
    line-height: 1.5;
    color: var(--color-secondary);
  }

  .brief-block__head + .brief-block__note {
    border-top: none;
  }

  .brief-footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    min-height: 46px;
    margin: 0;
    padding: 0.5rem 1rem;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg, 10px);
    background: var(--color-surface);
    color: var(--color-primary);
    font-size: 0.9rem;
    font-weight: 600;
    text-decoration: none;
    box-sizing: border-box;
  }

  a.brief-footer:hover {
    background: var(--color-surface-hover);
  }

  @media (max-width: 479px) {
    .brief-row {
      flex-wrap: wrap;
      row-gap: 0.25rem;
    }

    .brief-row[data-lead="true"] .brief-row__lead {
      min-width: 0;
      max-width: 100%;
      flex-basis: 100%;
    }

    .brief-row__chevron {
      display: none;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    a.brief-row {
      transition: none;
    }
  }
</style>
