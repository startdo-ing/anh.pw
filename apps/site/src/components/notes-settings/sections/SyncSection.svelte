<!--
  Sync settings. Owned by workstream E: add controls here as the feature lands
  (new keys go in lib/notes/settings/sync.ts, new copy in the team's i18n module).
-->
<script lang="ts">
  import { SectionDraft } from "../../../lib/notes/settings/draft.svelte"
  import type { NotesSettingsSectionProps } from "../../../lib/notes/settings/ui"
  import SettingsSection from "../SettingsSection.svelte"
  import SettingToggle from "../SettingToggle.svelte"

  const { settings, messages, onSave }: NotesSettingsSectionProps = $props()

  const draft = new SectionDraft(() => settings.sync)
</script>

<SettingsSection
  title={messages["settings.nav.sync"]}
  description={messages["settings.sync.desc"]}
  note={messages["settings.moreSoon"]}
  {messages}
  {draft}
  onSave={() => void draft.save((sync) => onSave({ sync }))}
  onDiscard={() => draft.reset()}
>
  <div class="settings-card">
    <SettingToggle
      label={messages["settings.sync.enabled"]}
      hint={messages["settings.sync.enabled.hint"]}
      bind:checked={draft.value.enabled}
    />
  </div>
</SettingsSection>
