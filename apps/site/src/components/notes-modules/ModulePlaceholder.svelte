<script lang="ts">
  import type { Messages } from "../../lib/i18n"
  import { MODULE_SETTINGS_SECTION, type NotesModuleView } from "../../lib/notes/modules"
  import ModuleViewIcon from "./ModuleViewIcon.svelte"

  interface Props {
    view: NotesModuleView
    messages: Messages
  }

  const { view, messages }: Props = $props()

  const name = $derived(messages[`notesView.${view}`])
  const settingsHref = $derived(`/notes/settings?section=${MODULE_SETTINGS_SECTION[view]}`)
</script>

<section class="module-placeholder" data-view={view} aria-labelledby="module-placeholder-title-{view}">
  <div class="module-placeholder__card">
    <span class="module-placeholder__icon">
      <ModuleViewIcon {view} size={26} />
    </span>
    <h2 class="module-placeholder__title" id="module-placeholder-title-{view}">{name}</h2>
    <p class="module-placeholder__desc">{messages[`notesModule.${view}.desc`]}</p>
    <p class="module-placeholder__note">{messages["notesModule.notReady"]}</p>
    <a class="module-placeholder__link" href={settingsHref}>
      {messages["notesModule.openSettings"].replace("{name}", name)}
      <span aria-hidden="true">→</span>
    </a>
  </div>
</section>

<style>
  .module-placeholder {
    --module-accent: var(--color-tertiary);
    flex: 1;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 2rem 1rem 3rem;
    box-sizing: border-box;
  }

  .module-placeholder[data-view="assistant"] {
    --module-accent: var(--color-accent-rose);
  }
  .module-placeholder[data-view="inbox"] {
    --module-accent: var(--color-accent-cobalt);
  }
  .module-placeholder[data-view="habits"] {
    --module-accent: var(--color-accent-emerald);
  }
  .module-placeholder[data-view="money"] {
    --module-accent: var(--color-accent-amber);
  }

  .module-placeholder__card {
    width: 100%;
    max-width: 30rem;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 0.6rem;
    padding: 1.6rem;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg, 10px);
    background: var(--color-surface);
    box-shadow: var(--shadow-card);
    box-sizing: border-box;
  }

  .module-placeholder__icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 3rem;
    height: 3rem;
    border-radius: var(--radius-md, 6px);
    background: color-mix(in oklab, var(--module-accent) 13%, var(--color-surface));
    color: var(--module-accent);
  }

  .module-placeholder__title {
    margin: 0.35rem 0 0;
    font-size: 1.25rem;
    font-weight: 700;
    line-height: 1.25;
    color: var(--color-primary);
    text-wrap: balance;
  }

  .module-placeholder__desc {
    margin: 0;
    font-size: 0.95rem;
    line-height: 1.55;
    color: var(--color-primary);
    text-wrap: pretty;
  }

  .module-placeholder__note {
    margin: 0;
    font-size: 0.84rem;
    line-height: 1.5;
    color: var(--color-secondary);
  }

  .module-placeholder__link {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    min-height: 40px;
    margin-top: 0.4rem;
    padding: 0 0.9rem;
    border: 1px solid var(--color-border-strong);
    border-radius: var(--radius-md, 6px);
    background: var(--color-surface-subtle);
    color: var(--color-primary);
    font-size: 0.86rem;
    font-weight: 600;
    text-decoration: none;
    transition:
      background-color 140ms ease,
      border-color 140ms ease;
  }

  .module-placeholder__link:hover {
    background: var(--color-surface-hover);
    border-color: color-mix(in oklab, var(--module-accent) 45%, var(--color-border-strong));
  }

  .module-placeholder__link:focus-visible {
    outline: 2px solid var(--module-accent);
    outline-offset: 2px;
  }

  @media (max-width: 679px) {
    .module-placeholder {
      align-items: flex-start;
      padding: 1rem 0.75rem 2rem;
    }

    .module-placeholder__card {
      padding: 1.2rem;
    }
  }
</style>
