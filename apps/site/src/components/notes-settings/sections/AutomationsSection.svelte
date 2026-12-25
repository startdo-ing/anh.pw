<!--
  Automations settings. Owned by workstream E: add controls here as the feature lands
  (new keys go in lib/notes/settings/automations.ts, new copy in the team's i18n module).
-->
<script lang="ts">
  import { SectionDraft } from "../../../lib/notes/settings/draft.svelte"
  import type { NotesSettingsSectionProps } from "../../../lib/notes/settings/ui"
  import SettingsSection from "../SettingsSection.svelte"
  import SettingToggle from "../SettingToggle.svelte"

  const { settings, messages, onSave }: NotesSettingsSectionProps = $props()

  const draft = new SectionDraft(() => settings.automations)
</script>

<SettingsSection
  title={messages["settings.nav.automations"]}
  description={messages["settings.automations.desc"]}
  note={messages["settings.moreSoon"]}
  {messages}
  {draft}
  onSave={() => void draft.save((automations) => onSave({ automations }))}
  onDiscard={() => draft.reset()}
>
  <div class="settings-card">
    <SettingToggle
      label={messages["settings.automations.enabled"]}
      hint={messages["settings.automations.enabled.hint"]}
      bind:checked={draft.value.enabled}
    />
  </div>
</SettingsSection>
