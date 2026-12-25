<!--
  Inbox settings. Owned by workstream C: add controls here as the feature lands
  (new keys go in lib/notes/settings/inbox.ts, new copy in the team's i18n module).
-->
<script lang="ts">
  import { SectionDraft } from "../../../lib/notes/settings/draft.svelte"
  import type { NotesSettingsSectionProps } from "../../../lib/notes/settings/ui"
  import SettingsSection from "../SettingsSection.svelte"
  import SettingToggle from "../SettingToggle.svelte"

  const { settings, messages, onSave }: NotesSettingsSectionProps = $props()

  const draft = new SectionDraft(() => settings.inbox)
</script>

<SettingsSection
  title={messages["settings.nav.inbox"]}
  description={messages["settings.inbox.desc"]}
  note={messages["settings.moreSoon"]}
  {messages}
  {draft}
  onSave={() => void draft.save((inbox) => onSave({ inbox }))}
  onDiscard={() => draft.reset()}
>
  <div class="settings-card">
    <SettingToggle
      label={messages["settings.inbox.enabled"]}
      hint={messages["settings.inbox.enabled.hint"]}
      bind:checked={draft.value.enabled}
    />
    <SettingToggle
      label={messages["settings.inbox.autoTriage"]}
      hint={messages["settings.inbox.autoTriage.hint"]}
      bind:checked={draft.value.autoTriage}
    />
  </div>
</SettingsSection>
