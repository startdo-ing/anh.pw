<!--
  Habits settings. Owned by workstream D: add controls here as the feature lands
  (new keys go in lib/notes/settings/habits.ts, new copy in the team's i18n module).
-->
<script lang="ts">
  import { SectionDraft } from "../../../lib/notes/settings/draft.svelte"
  import type { NotesSettingsSectionProps } from "../../../lib/notes/settings/ui"
  import SettingsSection from "../SettingsSection.svelte"
  import SettingToggle from "../SettingToggle.svelte"

  const { settings, messages, onSave }: NotesSettingsSectionProps = $props()

  const draft = new SectionDraft(() => settings.habits)
</script>

<SettingsSection
  title={messages["settings.nav.habits"]}
  description={messages["settings.habits.desc"]}
  note={messages["settings.moreSoon"]}
  {messages}
  {draft}
  onSave={() => void draft.save((habits) => onSave({ habits }))}
  onDiscard={() => draft.reset()}
>
  <div class="settings-card">
    <SettingToggle
      label={messages["settings.habits.enabled"]}
      hint={messages["settings.habits.enabled.hint"]}
      bind:checked={draft.value.enabled}
    />
  </div>
</SettingsSection>
