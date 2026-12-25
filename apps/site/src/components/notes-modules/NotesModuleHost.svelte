<!--
  Renders one module view of /notes. NotesApp mounts this for every view in
  NOTES_MODULE_VIEWS; the module itself is loaded on demand, so its code is not
  part of the /notes bundle until the view is opened.
-->
<script lang="ts">
  import type { Component } from "svelte"
  import {
    MODULE_SETTINGS_SECTION,
    type NotesModuleProps,
    type NotesModuleView,
  } from "../../lib/notes/modules"
  import ModuleViewIcon from "./ModuleViewIcon.svelte"

  interface Props {
    view: NotesModuleView
    /** False when the feature is switched off in settings. */
    enabled: boolean
    moduleProps: NotesModuleProps
  }

  const { view, enabled, moduleProps }: Props = $props()

  type ModuleExports = { default: Component<NotesModuleProps> }

  const LOADERS: Record<NotesModuleView, () => Promise<ModuleExports>> = {
    assistant: () => import("./AssistantModule.svelte"),
    inbox: () => import("./InboxModule.svelte"),
    habits: () => import("./HabitsModule.svelte"),
    money: () => import("./MoneyModule.svelte"),
  }

  let attempt = $state(0)
  const loading = $derived.by(() => {
    void attempt
    return LOADERS[view]()
  })

  const messages = $derived(moduleProps.messages)
  const name = $derived(messages[`notesView.${view}`])
</script>

<div class="notes-module-host" data-module={view}>
  {#if !enabled}
    <div class="notes-module-state" role="status">
      <span class="notes-module-state__icon"><ModuleViewIcon {view} size={22} /></span>
      <h2>{messages["notesModule.disabledTitle"].replace("{name}", name)}</h2>
      <p>{messages["notesModule.disabledBody"]}</p>
      <a class="notes-module-state__action" href="/notes/settings?section={MODULE_SETTINGS_SECTION[view]}">
        {messages["notesModule.openSettings"].replace("{name}", name)}
      </a>
    </div>
  {:else}
    {#await loading}
      <div class="notes-module-state notes-module-state--quiet" role="status" aria-live="polite">
        <p>{messages["notesModule.loading"]}</p>
      </div>
    {:then loaded}
      {@const Module = loaded.default}
      <Module {...moduleProps} />
    {:catch}
      <div class="notes-module-state" role="alert">
        <h2>{messages["notesModule.loadFailed"]}</h2>
        <button type="button" class="notes-module-state__action" onclick={() => (attempt += 1)}>
          {messages["notesModule.retry"]}
        </button>
      </div>
    {/await}
  {/if}
</div>

<style>
  .notes-module-host {
    flex: 1;
    min-height: 0;
    min-width: 0;
    display: flex;
    flex-direction: column;
    overflow-y: auto;
    overflow-x: hidden;
    scrollbar-width: thin;
  }

  .notes-module-state {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 0.5rem;
    padding: 2rem 1rem 3rem;
    text-align: center;
    color: var(--color-secondary);
  }

  .notes-module-state--quiet {
    font-size: 0.86rem;
  }

  .notes-module-state h2 {
    margin: 0;
    font-size: 1.05rem;
    font-weight: 700;
    color: var(--color-primary);
  }

  .notes-module-state p {
    margin: 0;
    max-width: 28rem;
    font-size: 0.9rem;
    line-height: 1.5;
  }

  .notes-module-state__icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 2.6rem;
    height: 2.6rem;
    border-radius: var(--radius-md, 6px);
    background: var(--color-surface-hover);
    color: var(--color-secondary);
  }

  .notes-module-state__action {
    display: inline-flex;
    align-items: center;
    min-height: 40px;
    margin-top: 0.5rem;
    padding: 0 0.9rem;
    border: 1px solid var(--color-border-strong);
    border-radius: var(--radius-md, 6px);
    background: var(--color-surface);
    color: var(--color-primary);
    font: inherit;
    font-size: 0.86rem;
    font-weight: 600;
    text-decoration: none;
    cursor: pointer;
  }

  .notes-module-state__action:hover {
    background: var(--color-surface-hover);
  }

  .notes-module-state__action:focus-visible {
    outline: 2px solid var(--color-tertiary);
    outline-offset: 2px;
  }
</style>
