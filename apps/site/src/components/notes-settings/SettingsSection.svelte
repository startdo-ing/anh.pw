<!-- Frame of one settings section: heading, body, and an explicit save bar with clear feedback. -->
<script lang="ts">
  import type { Snippet } from "svelte"
  import type { Messages } from "../../lib/i18n"
  import type { SectionDraftState } from "../../lib/notes/settings/draft.svelte"

  interface Props {
    title: string
    description?: string
    messages: Messages
    /** Leave out for sections that have nothing to save. */
    draft?: SectionDraftState
    onSave?: () => void
    onDiscard?: () => void
    /** Shown under the description: "more controls arrive…", timezone notes. */
    note?: string
    children: Snippet
  }

  const { title, description, messages, draft, onSave, onDiscard, note, children }: Props = $props()

  const showSaved = $derived(Boolean(draft) && draft?.outcome === "saved" && !draft.dirty)
  const showError = $derived(Boolean(draft) && draft?.outcome === "error" && !draft.saving)
</script>

<section class="settings-section" aria-labelledby="settings-section-title">
  <header class="settings-section__head">
    <h2 id="settings-section-title" tabindex="-1">{title}</h2>
    {#if description}<p>{description}</p>{/if}
    {#if note}<p class="settings-section__note">{note}</p>{/if}
  </header>

  <form
    class="settings-section__form"
    onsubmit={(event) => {
      event.preventDefault()
      if (draft?.dirty && !draft.saving) onSave?.()
    }}
  >
    <div class="settings-section__body">
      {@render children()}
    </div>

    {#if draft}
      <footer class="settings-section__bar" data-dirty={draft.dirty ? "true" : undefined}>
        <p class="settings-section__status" role="status" aria-live="polite">
          {#if draft.saving}
            {messages["settings.saving"]}
          {:else if showError}
            <span class="settings-section__status--error">
              {messages["settings.saveFailed"].replace("{reason}", draft.error)}
            </span>
          {:else if draft.dirty}
            {messages["settings.unsaved"]}
          {:else if showSaved}
            <span class="settings-section__status--ok">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5" /></svg>
              {messages["settings.saved"]}
            </span>
          {/if}
        </p>
        <div class="settings-section__actions">
          {#if draft.dirty && !draft.saving}
            <button type="button" class="settings-btn settings-btn--ghost" onclick={() => onDiscard?.()}>
              {messages["settings.discard"]}
            </button>
          {/if}
          <button type="submit" class="settings-btn settings-btn--primary" disabled={!draft.dirty || draft.saving}>
            {draft.saving ? messages["settings.saving"] : messages["settings.save"]}
          </button>
        </div>
      </footer>
    {/if}
  </form>
</section>

<style>
  .settings-section {
    display: flex;
    flex-direction: column;
    gap: 1.1rem;
    min-width: 0;
  }

  .settings-section__head h2 {
    margin: 0;
    font-size: 1.3rem;
    font-weight: 700;
    line-height: 1.25;
    color: var(--color-primary);
    outline: none;
  }

  .settings-section__head p {
    margin: 0.35rem 0 0;
    max-width: 40rem;
    font-size: 0.92rem;
    line-height: 1.5;
    color: var(--color-secondary);
    text-wrap: pretty;
  }

  .settings-section__head .settings-section__note {
    font-size: 0.82rem;
  }

  .settings-section__form {
    display: flex;
    flex-direction: column;
    gap: 1rem;
    min-width: 0;
  }

  .settings-section__body {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    min-width: 0;
  }

  .settings-section__bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    flex-wrap: wrap;
    padding: 0.7rem 0.85rem;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg, 10px);
    background: var(--color-surface);
    box-shadow: var(--shadow-card);
  }

  /* Only follows the viewport while there is something to save. */
  .settings-section__bar[data-dirty="true"] {
    position: sticky;
    bottom: 0.75rem;
    z-index: 2;
    border-color: var(--color-border-strong);
    box-shadow: var(--shadow-card-hover);
  }

  .settings-section__status {
    margin: 0;
    min-height: 1.3rem;
    flex: 1 1 12rem;
    font-size: 0.84rem;
    font-weight: 500;
    color: var(--color-secondary);
  }

  .settings-section__status--ok {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    color: var(--color-accent-emerald);
    font-weight: 600;
  }

  .settings-section__status--error {
    color: var(--color-accent-rose);
    font-weight: 600;
  }

  .settings-section__actions {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    margin-left: auto;
  }

  :global(.settings-btn) {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.4rem;
    min-height: 40px;
    padding: 0 0.95rem;
    border: 1px solid var(--color-border-strong);
    border-radius: var(--radius-md, 6px);
    background: var(--color-surface);
    color: var(--color-primary);
    font: inherit;
    font-size: 0.86rem;
    font-weight: 600;
    text-decoration: none;
    cursor: pointer;
    white-space: nowrap;
    transition:
      background-color 140ms ease,
      border-color 140ms ease,
      color 140ms ease,
      transform 100ms ease;
  }

  :global(.settings-btn:hover:not(:disabled)) {
    background: var(--color-surface-hover);
  }

  :global(.settings-btn:active:not(:disabled)) {
    transform: scale(0.97);
  }

  :global(.settings-btn:focus-visible) {
    outline: 2px solid var(--color-tertiary);
    outline-offset: 2px;
  }

  :global(.settings-btn:disabled) {
    opacity: 0.5;
    cursor: not-allowed;
  }

  :global(.settings-btn--primary) {
    border-color: var(--color-tertiary);
    background: var(--color-tertiary);
    color: #fff;
  }

  :global(.settings-btn--primary:hover:not(:disabled)) {
    border-color: var(--color-tertiary-hover);
    background: var(--color-tertiary-hover);
  }

  :global(.settings-btn--ghost) {
    border-color: transparent;
    background: transparent;
    color: var(--color-secondary);
  }

  :global(.settings-card) {
    display: flex;
    flex-direction: column;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg, 10px);
    background: var(--color-surface);
    min-width: 0;
  }

  :global(.settings-card > * + *) {
    border-top: 1px solid var(--color-border);
  }

  :global(.settings-card__title) {
    margin: 0;
    padding: 0.7rem 1rem;
    font-size: 0.72rem;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--color-secondary);
    background: var(--color-surface-subtle);
    border-radius: var(--radius-lg, 10px) var(--radius-lg, 10px) 0 0;
  }

  :global(.settings-inline-note) {
    margin: 0;
    font-size: 0.82rem;
    line-height: 1.5;
    color: var(--color-secondary);
  }

  :global(.settings-badge) {
    display: inline-flex;
    align-items: center;
    padding: 0.1rem 0.45rem;
    border-radius: 999px;
    background: var(--color-accent-amber-soft);
    color: var(--color-accent-amber);
    font-size: 0.68rem;
    font-weight: 700;
    white-space: nowrap;
  }

  @media (max-width: 679px) {
    .settings-section__actions {
      width: 100%;
      justify-content: flex-end;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    :global(.settings-btn) {
      transition: none;
    }
  }
</style>
