<!-- One switch row: label, hint, optional badge, and optional nested controls shown under it. -->
<script lang="ts">
  import type { Snippet } from "svelte"

  interface Props {
    label: string
    hint?: string
    checked: boolean
    disabled?: boolean
    /** Small status next to the label, e.g. "Not configured". */
    badge?: string
    /** Extra explanation under the hint (how to configure, why it is unavailable). */
    notice?: string
    /** Controls that only make sense while the switch is on. */
    children?: Snippet
  }

  let {
    label,
    hint,
    checked = $bindable(),
    disabled = false,
    badge,
    notice,
    children,
  }: Props = $props()

  const uid = $props.id()
</script>

<div class="setting-toggle" data-disabled={disabled ? "true" : undefined}>
  <label class="setting-toggle__row" for="{uid}-input">
    <span class="setting-toggle__text">
      <span class="setting-toggle__label">
        <span id="{uid}-label">{label}</span>
        {#if badge}<span class="settings-badge" id="{uid}-badge">{badge}</span>{/if}
      </span>
      {#if hint}<span class="setting-toggle__hint" id="{uid}-hint">{hint}</span>{/if}
    </span>
    <input
      id="{uid}-input"
      class="setting-toggle__input"
      type="checkbox"
      role="switch"
      bind:checked
      {disabled}
      aria-labelledby="{uid}-label"
      aria-describedby={[badge ? `${uid}-badge` : "", hint ? `${uid}-hint` : ""].filter(Boolean).join(" ") ||
        undefined}
    />
    <span class="setting-toggle__track" aria-hidden="true"><span class="setting-toggle__thumb"></span></span>
  </label>
  {#if notice}<p class="setting-toggle__notice">{notice}</p>{/if}
  {#if children && checked}
    <div class="setting-toggle__nested">{@render children()}</div>
  {/if}
</div>

<style>
  .setting-toggle {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .setting-toggle__row {
    position: relative;
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 1rem;
    min-height: 44px;
    margin: 0;
    padding: 0.8rem 1rem;
    cursor: pointer;
    box-sizing: border-box;
    /* The site styles every <label> as a small uppercase caption; this one is a whole row. */
    color: inherit;
    font-size: inherit;
    font-weight: inherit;
    letter-spacing: normal;
    text-transform: none;
  }

  .setting-toggle[data-disabled="true"] .setting-toggle__row {
    cursor: not-allowed;
  }

  .setting-toggle__text {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
    min-width: 0;
  }

  .setting-toggle__label {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.45rem;
    font-size: 0.92rem;
    font-weight: 600;
    line-height: 1.35;
    color: var(--color-primary);
  }

  .setting-toggle__hint {
    font-size: 0.82rem;
    line-height: 1.5;
    color: var(--color-secondary);
    text-wrap: pretty;
  }

  .setting-toggle__input {
    position: absolute;
    width: 1px;
    height: 1px;
    opacity: 0;
    pointer-events: none;
  }

  .setting-toggle__track {
    flex-shrink: 0;
    width: 40px;
    height: 24px;
    margin-top: 0.05rem;
    padding: 2px;
    border-radius: 999px;
    background: var(--color-border-strong);
    box-sizing: border-box;
    transition: background-color 160ms ease;
  }

  .setting-toggle__thumb {
    display: block;
    width: 20px;
    height: 20px;
    border-radius: 999px;
    background: #fff;
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.25);
    transition: transform 160ms var(--ease-out, ease-out);
  }

  .setting-toggle__input:checked + .setting-toggle__track {
    background: var(--color-tertiary);
  }

  .setting-toggle__input:checked + .setting-toggle__track .setting-toggle__thumb {
    transform: translateX(16px);
  }

  .setting-toggle__input:focus-visible + .setting-toggle__track {
    outline: 2px solid var(--color-tertiary);
    outline-offset: 2px;
  }

  .setting-toggle__input:disabled + .setting-toggle__track {
    opacity: 0.45;
  }

  .setting-toggle__notice {
    margin: -0.3rem 1rem 0.8rem;
    padding: 0.55rem 0.7rem;
    border-radius: var(--radius-md, 6px);
    background: var(--color-accent-amber-soft);
    color: var(--color-primary);
    font-size: 0.8rem;
    line-height: 1.5;
    overflow-wrap: anywhere;
  }

  .setting-toggle__nested {
    display: flex;
    flex-direction: column;
    gap: 0.9rem;
    padding: 0.2rem 1rem 1rem;
  }

  @media (prefers-reduced-motion: reduce) {
    .setting-toggle__track,
    .setting-toggle__thumb {
      transition: none;
    }
  }
</style>
