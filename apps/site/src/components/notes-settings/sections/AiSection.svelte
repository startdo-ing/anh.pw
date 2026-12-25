<script lang="ts">
  import { SectionDraft } from "../../../lib/notes/settings/draft.svelte"
  import type { NotesSettingsSectionProps } from "../../../lib/notes/settings/ui"
  import MemoryManager from "../../assistant/MemoryManager.svelte"
  import SettingsSection from "../SettingsSection.svelte"
  import SettingToggle from "../SettingToggle.svelte"

  const { settings, status, messages, onSave }: NotesSettingsSectionProps = $props()

  const draft = new SectionDraft(() => settings.ai)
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
</style>
