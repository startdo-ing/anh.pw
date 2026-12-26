<script lang="ts">
  import { SectionDraft } from "../../../lib/notes/settings/draft.svelte"
  import { DEFAULT_JOURNAL_REWRITE_PROMPT } from "../../../lib/notes/settings/schema"
  import type { NotesSettingsSectionProps } from "../../../lib/notes/settings/ui"
  import MemoryManager from "../../assistant/MemoryManager.svelte"
  import SettingsSection from "../SettingsSection.svelte"
  import SettingToggle from "../SettingToggle.svelte"

  const { settings, status, messages, onSave }: NotesSettingsSectionProps = $props()

  const draft = new SectionDraft(() => settings.ai)

  const isDefaultRewritePrompt = $derived(
    draft.value.journalRewritePrompt.trim() === DEFAULT_JOURNAL_REWRITE_PROMPT.trim(),
  )
</script>

<SettingsSection
  title={messages["settings.nav.ai"]}
  description={messages["settings.ai.desc"]}
  {messages}
  {draft}
  onSave={() => void draft.save((ai) => onSave({ ai }))}
  onDiscard={() => draft.reset()}
>
  <div class="settings-card">
    <SettingToggle
      label={messages["settings.ai.allowPrivate"]}
      hint={messages["settings.ai.allowPrivate.hint"]}
      bind:checked={draft.value.allowPrivate}
    />
    <SettingToggle
      label={messages["settings.ai.confirmWrites"]}
      hint={messages["settings.ai.confirmWrites.hint"]}
      bind:checked={draft.value.confirmWrites}
    />
    <SettingToggle
      label={messages["settings.ai.memoryEnabled"]}
      hint={messages["settings.ai.memoryEnabled.hint"]}
      bind:checked={draft.value.memoryEnabled}
    />
  </div>

  <div class="settings-card">
    <div class="ai-prompt-box">
      <div class="ai-prompt-box__header">
        <label class="ai-prompt-box__label" for="ai-journal-rewrite-prompt">
          {messages["settings.ai.journalRewritePrompt"]}
        </label>
        <button
          type="button"
          class="ai-prompt-box__reset"
          disabled={isDefaultRewritePrompt}
          onclick={() => {
            draft.value.journalRewritePrompt = DEFAULT_JOURNAL_REWRITE_PROMPT
          }}
        >
          {messages["settings.ai.journalRewritePrompt.reset"]}
        </button>
      </div>
      <p class="settings-inline-note">
        {messages["settings.ai.journalRewritePrompt.hint"]}
      </p>
      <textarea
        id="ai-journal-rewrite-prompt"
        class="ai-prompt-box__textarea"
        rows="7"
        maxlength="4000"
        bind:value={draft.value.journalRewritePrompt}
      ></textarea>
    </div>
  </div>

  <div class="settings-card">
    <div class="ai-provider">
      <span class="ai-provider__label">
        {messages["settings.ai.provider"]}
        {#if !status.aiConfigured}
          <span class="settings-badge">{messages["settings.notConfigured"]}</span>
        {/if}
      </span>
      <p class="settings-inline-note">
        {status.aiConfigured
          ? messages["settings.ai.providerReady"]
          : messages["settings.ai.providerMissing"]}
      </p>
    </div>
  </div>

  <MemoryManager {messages} memoryEnabled={settings.ai.memoryEnabled} />
</SettingsSection>

<style>
  .ai-provider {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    padding: 0.8rem 1rem;
  }

  .ai-provider__label {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.45rem;
    font-size: 0.86rem;
    font-weight: 600;
    color: var(--color-primary);
  }

  .ai-prompt-box {
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
    padding: 0.85rem 1rem;
  }

  .ai-prompt-box__header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
  }

  .ai-prompt-box__label {
    font-size: 0.86rem;
    font-weight: 600;
    color: var(--color-primary);
  }

  .ai-prompt-box__reset {
    border: 1px solid var(--color-border);
    background: var(--color-surface);
    color: var(--color-secondary);
    border-radius: 6px;
    padding: 0.22rem 0.6rem;
    font-size: 0.76rem;
    font-weight: 500;
    cursor: pointer;
    transition: background-color 0.15s ease, color 0.15s ease, border-color 0.15s ease;
  }

  .ai-prompt-box__reset:hover:not(:disabled) {
    background: var(--color-surface-subtle, var(--color-bg));
    color: var(--color-primary);
  }

  .ai-prompt-box__reset:disabled {
    opacity: 0.45;
    cursor: default;
  }

  .ai-prompt-box__textarea {
    width: 100%;
    min-height: 8.5rem;
    resize: vertical;
    padding: 0.65rem 0.75rem;
    border-radius: 8px;
    border: 1px solid var(--color-border);
    background: var(--color-bg);
    color: var(--color-primary);
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 0.8rem;
    line-height: 1.5;
  }

  .ai-prompt-box__textarea:focus {
    outline: 2px solid color-mix(in srgb, var(--color-accent) 45%, transparent);
    outline-offset: 1px;
    border-color: var(--color-accent);
  }
</style>
