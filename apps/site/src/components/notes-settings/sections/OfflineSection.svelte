<!--
  Offline settings. Owned by workstream F: add controls here as the feature lands
  (new keys go in lib/notes/settings/offline.ts, new copy in the team's i18n module).
-->
<script lang="ts">
  import { SectionDraft } from "../../../lib/notes/settings/draft.svelte"
  import type { NotesSettingsSectionProps } from "../../../lib/notes/settings/ui"
  import SettingsSection from "../SettingsSection.svelte"
  import SettingToggle from "../SettingToggle.svelte"

  const { settings, messages, onSave }: NotesSettingsSectionProps = $props()

  const draft = new SectionDraft(() => settings.offline)
</script>

<SettingsSection
  title={messages["settings.nav.offline"]}
  description={messages["settings.offline.desc"]}
  note={messages["settings.moreSoon"]}
  {messages}
  {draft}
  onSave={() => void draft.save((offline) => onSave({ offline }))}
  onDiscard={() => draft.reset()}
>
  <div class="settings-card">
    <SettingToggle
      label={messages["settings.offline.enabled"]}
      hint={messages["settings.offline.enabled.hint"]}
      bind:checked={draft.value.enabled}
    />
  </div>
</SettingsSection>
