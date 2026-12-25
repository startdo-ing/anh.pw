<!--
  Page frame and shared controls of the Habits and Money views (workstream D).

  The classes below are global but only inside `.life`, so the components of
  both views share one set of buttons, segmented controls, badges, fields and
  states without touching `styles/global.css`.
-->
<script lang="ts">
  import type { Snippet } from "svelte"

  interface Props {
    /** Sets the accent of the view. */
    view: "habits" | "money"
    labelledby: string
    children: Snippet
  }

  const { view, labelledby, children }: Props = $props()
</script>

<section class="life" data-life-view={view} aria-labelledby={labelledby}>
  {@render children()}
</section>

<style>
  .life {
    --life-accent: var(--color-accent-emerald);
    --life-accent-soft: var(--color-accent-emerald-soft);
    /* Lightness and chroma of a habit's own colour: oklch(l c <its hue>). */
    --life-mark-l: 0.6;
    --life-mark-c: 0.15;
    /* What is drawn on top of that colour (the check mark). */
    --life-mark-ink: #fff;
    width: 100%;
    max-width: 62rem;
    margin-inline: auto;
    padding: 1.4rem clamp(0.75rem, 2.4vw, 1.75rem) 3.5rem;
    box-sizing: border-box;
    color: var(--color-primary);
  }
  .life[data-life-view="money"] {
    --life-accent: var(--color-accent-amber);
    --life-accent-soft: var(--color-accent-amber-soft);
  }

  @media (prefers-color-scheme: dark) {
    :global(:root:not([data-theme="light"])) .life {
      --life-mark-l: 0.72;
      --life-mark-c: 0.14;
      --life-mark-ink: #161513;
    }
  }
  :global(:root[data-theme="dark"]) .life {
    --life-mark-l: 0.72;
    --life-mark-c: 0.14;
    --life-mark-ink: #161513;
  }

  .life :global(*) {
    box-sizing: border-box;
  }

  /* Heading row */
  .life :global(.life-head) {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    justify-content: space-between;
    gap: 0.75rem 1rem;
    margin-bottom: 1.1rem;
  }
  .life :global(.life-title) {
    margin: 0;
    font-size: 1.4rem;
    font-weight: 700;
    line-height: 1.2;
    letter-spacing: -0.02em;
    text-wrap: balance;
  }
  .life :global(.life-sub) {
    margin: 0.2rem 0 0;
    color: var(--color-secondary);
    font-size: 0.88rem;
    line-height: 1.45;
  }
  .life :global(.life-actions) {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
  }
  .life :global(.life-section-title) {
    margin: 1.6rem 0 0.55rem;
    color: var(--color-secondary);
    font-size: 0.78rem;
    font-weight: 650;
    letter-spacing: 0.02em;
  }
  .life :global(.life-section-title .life-count) {
    margin-left: 0.3rem;
    font-weight: 500;
    font-variant-numeric: tabular-nums;
    opacity: 0.75;
  }

  /* Buttons */
  .life :global(.life-btn) {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.4rem;
    min-height: 36px;
    padding: 0 0.85rem;
    border: 1px solid var(--color-border-strong);
    border-radius: var(--radius-md);
    background: var(--color-surface);
    color: var(--color-primary);
    font: inherit;
    font-size: 0.84rem;
    font-weight: 600;
    line-height: 1.2;
    text-decoration: none;
    white-space: nowrap;
    cursor: pointer;
    transition:
      background-color 140ms ease,
      transform 140ms var(--ease-out);
  }
  .life :global(label.life-btn) {
    margin: 0;
    letter-spacing: 0;
    text-transform: none;
  }
  .life :global(.life-btn:active:not(:disabled)) {
    transform: scale(0.97);
  }
  .life :global(.life-btn:disabled) {
    opacity: 0.55;
    cursor: default;
  }
  .life :global(.life-btn--primary) {
    border-color: transparent;
    background: var(--color-tertiary);
    color: #fff;
  }
  .life :global(.life-btn--quiet) {
    border-color: transparent;
    background: none;
    color: var(--color-secondary);
  }
  .life :global(.life-btn--danger) {
    border-color: color-mix(in oklab, var(--color-accent-rose) 45%, transparent);
    color: var(--color-accent-rose);
  }
  .life :global(.life-btn--small) {
    min-height: 32px;
    padding: 0 0.65rem;
    font-size: 0.8rem;
  }
  .life :global(.life-icon-btn) {
    display: inline-grid;
    flex-shrink: 0;
    place-items: center;
    width: 36px;
    height: 36px;
    padding: 0;
    border: 0;
    border-radius: var(--radius-md);
    background: none;
    color: var(--color-secondary);
    cursor: pointer;
  }

  /* Text fields keep the app's own focus style; these are the other controls. */
  .life :global(button:focus-visible),
  .life :global(a:focus-visible),
  .life :global(summary:focus-visible) {
    outline: 2px solid var(--color-tertiary);
    outline-offset: 2px;
  }

  /* Segmented control: the chosen option is a filled pill, never an edge bar. */
  .life :global(.life-seg) {
    display: inline-flex;
    max-width: 100%;
    padding: 3px;
    overflow-x: auto;
    border-radius: var(--radius-lg);
    background: var(--color-surface-active);
    scrollbar-width: none;
  }
  .life :global(.life-seg button) {
    flex-shrink: 0;
    min-height: 32px;
    padding: 0 0.8rem;
    border: 0;
    border-radius: 7px;
    background: none;
    color: var(--color-secondary);
    font: inherit;
    font-size: 0.82rem;
    font-weight: 600;
    white-space: nowrap;
    cursor: pointer;
  }
  .life :global(.life-seg button[aria-pressed="true"]),
  .life :global(.life-seg button[aria-selected="true"]) {
    background: var(--color-surface);
    color: var(--color-primary);
    box-shadow: var(--shadow-card);
  }
  .life :global(.life-seg .life-count) {
    margin-left: 0.3rem;
    font-weight: 500;
    font-variant-numeric: tabular-nums;
    opacity: 0.7;
  }

  /* Cards and rows */
  .life :global(.life-card) {
    border-radius: var(--radius-lg);
    background: var(--color-surface);
    box-shadow:
      0 0 0 1px var(--color-border),
      var(--shadow-card);
  }
  .life :global(.life-list) {
    display: grid;
    gap: 0.55rem;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .life :global(.life-rows) {
    margin: 0;
    padding: 0.25rem;
    list-style: none;
  }
  .life :global(.life-row) {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: 0.2rem 0.9rem;
    width: 100%;
    min-height: 48px;
    padding: 0.5rem 0.7rem;
    border: 0;
    border-radius: var(--radius-md);
    background: none;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
  }
  .life :global(.life-row-title) {
    overflow: hidden;
    font-size: 0.92rem;
    font-weight: 600;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .life :global(.life-row-meta) {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.15rem 0.45rem;
    margin-top: 0.1rem;
    color: var(--color-secondary);
    font-size: 0.78rem;
    line-height: 1.4;
  }
  .life :global(.life-row-end) {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 0.15rem;
    font-size: 0.84rem;
    font-variant-numeric: tabular-nums;
    text-align: right;
    white-space: nowrap;
  }
  .life :global(.life-muted) {
    color: var(--color-secondary);
  }
  .life :global(.life-num) {
    font-variant-numeric: tabular-nums;
  }

  /* Badges: a soft fill and a label, with an icon where the state matters. */
  .life :global(.life-badge) {
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
    min-height: 20px;
    padding: 0 0.45rem;
    border-radius: 99px;
    background: var(--color-surface-active);
    color: var(--color-secondary);
    font-size: 0.72rem;
    font-weight: 600;
    line-height: 1.2;
    white-space: nowrap;
  }
  .life :global(.life-badge[data-tone="bad"]) {
    background: var(--color-accent-rose-soft);
    color: var(--color-accent-rose);
  }
  .life :global(.life-badge[data-tone="warn"]) {
    background: var(--color-accent-amber-soft);
    color: var(--color-accent-amber);
  }
  .life :global(.life-badge[data-tone="good"]) {
    background: var(--color-accent-emerald-soft);
    color: var(--color-accent-emerald);
  }
  .life :global(.life-badge[data-tone="info"]) {
    background: var(--color-accent-cobalt-soft);
    color: var(--color-accent-cobalt);
  }

  /* Forms */
  .life :global(.life-form) {
    display: grid;
    gap: 0.95rem;
    padding: 1.1rem;
  }
  .life :global(.life-form-title) {
    margin: 0;
    font-size: 1rem;
    font-weight: 700;
  }
  .life :global(.life-field) {
    display: grid;
    gap: 0.35rem;
    min-width: 0;
    margin: 0;
    padding: 0;
    border: 0;
  }
  .life :global(.life-field > label),
  .life :global(.life-field > legend),
  .life :global(.life-label) {
    display: block;
    margin: 0;
    padding: 0;
    letter-spacing: 0;
    text-transform: none;
    color: var(--color-primary);
    font-size: 0.82rem;
    font-weight: 600;
  }
  .life :global(.life-hint) {
    margin: 0;
    color: var(--color-secondary);
    font-size: 0.78rem;
    line-height: 1.45;
  }
  .life :global(.life-input) {
    width: 100%;
    min-height: 40px;
    padding: 0.45rem 0.65rem;
    border: 1px solid var(--color-border-strong);
    border-radius: var(--radius-md);
    background: var(--color-surface);
    color: inherit;
    font: inherit;
    font-size: 0.92rem;
  }
  .life :global(textarea.life-input) {
    min-height: 5.5rem;
    line-height: 1.5;
    resize: vertical;
  }
  .life :global(.life-field-row) {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(11rem, 1fr));
    gap: 0.9rem;
  }
  .life :global(.life-form-actions) {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
  }
  .life :global(.life-error) {
    margin: 0;
    color: var(--color-accent-rose);
    font-size: 0.84rem;
    font-weight: 600;
  }
  /* Toggle chips (weekdays, reminder lead times) */
  .life :global(.life-chips) {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }
  .life :global(.life-chip) {
    min-width: 40px;
    min-height: 36px;
    padding: 0 0.7rem;
    border: 1px solid var(--color-border-strong);
    border-radius: 99px;
    background: var(--color-surface);
    color: var(--color-secondary);
    font: inherit;
    font-size: 0.82rem;
    font-weight: 600;
    cursor: pointer;
  }
  .life :global(.life-chip[aria-pressed="true"]) {
    border-color: transparent;
    background: var(--color-primary);
    color: var(--color-surface);
  }

  /* States */
  .life :global(.life-state) {
    display: grid;
    justify-items: center;
    gap: 0.5rem;
    padding: 2.6rem 1.2rem;
    color: var(--color-secondary);
    font-size: 0.9rem;
    line-height: 1.5;
    text-align: center;
  }
  .life :global(.life-state h3) {
    margin: 0;
    color: var(--color-primary);
    font-size: 1.02rem;
    font-weight: 700;
  }
  .life :global(.life-state p) {
    max-width: 30rem;
    margin: 0;
    text-wrap: pretty;
  }
  .life :global(.life-state-icon) {
    display: grid;
    place-items: center;
    width: 2.8rem;
    height: 2.8rem;
    margin-bottom: 0.2rem;
    border-radius: var(--radius-md);
    background: var(--life-accent-soft);
    color: var(--life-accent);
  }
  .life :global(.life-notice) {
    display: flex;
    align-items: flex-start;
    gap: 0.6rem;
    margin: 0 0 0.9rem;
    padding: 0.7rem 0.85rem;
    border-radius: var(--radius-lg);
    background: var(--color-accent-amber-soft);
    color: var(--color-primary);
    font-size: 0.86rem;
    line-height: 1.5;
  }
  .life :global(.life-notice svg) {
    flex-shrink: 0;
    margin-top: 0.15rem;
    color: var(--color-accent-amber);
  }
  .life :global(.life-notice p) {
    margin: 0;
  }
  .life :global(.life-skeleton) {
    height: 58px;
    border-radius: var(--radius-lg);
    background: var(--color-surface-active);
    animation: life-pulse 1.2s ease-in-out infinite alternate;
  }
  @keyframes life-pulse {
    from {
      opacity: 0.45;
    }
    to {
      opacity: 0.9;
    }
  }
  .life :global(.life-sr) {
    position: absolute;
    width: 1px;
    height: 1px;
    margin: -1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
  .life :global(details.life-fold > summary) {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    min-height: 40px;
    margin-top: 1.1rem;
    color: var(--color-secondary);
    font-size: 0.8rem;
    font-weight: 650;
    list-style: none;
    cursor: pointer;
  }
  .life :global(details.life-fold > summary::-webkit-details-marker) {
    display: none;
  }
  .life :global(details.life-fold > summary svg) {
    transition: transform 160ms var(--ease-out);
  }
  .life :global(details.life-fold[open] > summary svg) {
    transform: rotate(90deg);
  }

  @media (hover: hover) and (pointer: fine) {
    .life :global(.life-btn:not(.life-btn--primary):not(:disabled):hover),
    .life :global(.life-icon-btn:hover),
    .life :global(.life-row:hover),
    .life :global(.life-chip:not([aria-pressed="true"]):hover) {
      background: var(--color-surface-hover);
    }
    .life :global(.life-btn--primary:not(:disabled):hover) {
      background: var(--color-tertiary-hover);
    }
    .life :global(.life-seg button:not([aria-pressed="true"]):not([aria-selected="true"]):hover) {
      color: var(--color-primary);
    }
  }

  @media (pointer: coarse) {
    .life :global(.life-btn),
    .life :global(.life-chip),
    .life :global(.life-icon-btn) {
      min-height: 40px;
    }
    .life :global(.life-icon-btn) {
      width: 40px;
    }
    .life :global(.life-seg button) {
      min-height: 38px;
    }
    .life :global(.life-input) {
      font-size: 16px;
    }
  }

  @media (max-width: 639px) {
    .life {
      padding-top: 1rem;
    }
    .life :global(.life-title) {
      font-size: 1.22rem;
    }
    .life :global(.life-form) {
      padding: 0.9rem;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .life :global(.life-btn),
    .life :global(details.life-fold > summary svg) {
      transition: none;
    }
    .life :global(.life-skeleton) {
      animation: none;
    }
  }
</style>
