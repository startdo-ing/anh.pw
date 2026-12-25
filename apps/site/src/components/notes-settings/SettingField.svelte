<!-- A labelled control inside a settings card: label and hint on top, the control below. -->
<script lang="ts">
  import type { Snippet } from "svelte"

  interface Props {
    label: string
    hint?: string
    /** Id of the control, when it is a single input the label should point at. */
    for?: string
    /** Drop the outer padding when nested under a toggle. */
    nested?: boolean
    children: Snippet
  }

  const { label, hint, for: htmlFor, nested = false, children }: Props = $props()
</script>

<div class="setting-field" data-nested={nested ? "true" : undefined}>
  {#if htmlFor}
    <label class="setting-field__label" for={htmlFor}>{label}</label>
  {:else}
    <span class="setting-field__label">{label}</span>
  {/if}
  {#if hint}<span class="setting-field__hint">{hint}</span>{/if}
  <div class="setting-field__control">{@render children()}</div>
</div>

<style>
  .setting-field {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    padding: 0.8rem 1rem;
    min-width: 0;
  }

  .setting-field[data-nested="true"] {
    padding: 0;
  }

  .setting-field__label {
    display: block;
    margin: 0;
    font-size: 0.86rem;
    font-weight: 600;
    color: var(--color-primary);
    letter-spacing: normal;
    text-transform: none;
  }

  .setting-field__hint {
    font-size: 0.8rem;
    line-height: 1.5;
    color: var(--color-secondary);
  }

  .setting-field__control {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.4rem;
    margin-top: 0.3rem;
    min-width: 0;
  }

  .setting-field__control :global(input[type="time"]),
  .setting-field__control :global(input[type="text"]),
  .setting-field__control :global(select) {
    width: auto;
    max-width: 100%;
    min-height: 40px;
    padding: 0 0.65rem;
    border: 1px solid var(--color-border-strong);
    border-radius: var(--radius-md, 6px);
    background: var(--color-surface);
    color: var(--color-primary);
    font: inherit;
    /* 16px keeps iOS from zooming the page on focus. */
    font-size: 1rem;
    font-variant-numeric: tabular-nums;
    box-sizing: border-box;
  }

  .setting-field__control :global(input:focus-visible),
  .setting-field__control :global(select:focus-visible) {
    outline: 2px solid var(--color-tertiary);
    outline-offset: 1px;
  }

  /* Chip-style multi-select: a checkbox per option. */
  .setting-field__control :global(.setting-chip) {
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-height: 40px;
    min-width: 44px;
    margin: 0;
    padding: 0 0.75rem;
    letter-spacing: normal;
    text-transform: none;
    border: 1px solid var(--color-border-strong);
    border-radius: var(--radius-md, 6px);
    background: var(--color-surface);
    color: var(--color-secondary);
    font-size: 0.84rem;
    font-weight: 600;
    cursor: pointer;
    user-select: none;
    box-sizing: border-box;
    transition:
      background-color 140ms ease,
      border-color 140ms ease,
      color 140ms ease;
  }

  .setting-field__control :global(.setting-chip input) {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    margin: 0;
    opacity: 0;
    cursor: pointer;
  }

  .setting-field__control :global(.setting-chip:has(input:checked)) {
    border-color: var(--color-tertiary);
    background: var(--color-tertiary-soft);
    color: var(--color-primary);
  }

  .setting-field__control :global(.setting-chip:has(input:focus-visible)) {
    outline: 2px solid var(--color-tertiary);
    outline-offset: 2px;
  }

  .setting-field__control :global(.setting-chip:hover) {
    background: var(--color-surface-hover);
  }

  .setting-field__control :global(.setting-chip:has(input:checked):hover) {
    background: color-mix(in oklab, var(--color-tertiary) 18%, var(--color-surface));
  }
</style>
