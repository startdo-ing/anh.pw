<!--
  Capture settings. Owned by workstream C: add controls here as the feature lands
  (new keys go in lib/notes/settings/capture.ts, new copy in the team's i18n module).
-->
<script lang="ts">
  import { SectionDraft } from "../../../lib/notes/settings/draft.svelte"
  import type { NotesSettingsSectionProps } from "../../../lib/notes/settings/ui"
  import SettingsSection from "../SettingsSection.svelte"
  import SettingToggle from "../SettingToggle.svelte"

  const { settings, messages, onSave }: NotesSettingsSectionProps = $props()

  const draft = new SectionDraft(() => settings.capture)
</script>

<SettingsSection
  title={messages["settings.nav.capture"]}
  description={messages["settings.capture.desc"]}
  note={messages["settings.moreSoon"]}
  {messages}
  {draft}
  onSave={() => void draft.save((capture) => onSave({ capture }))}
  onDiscard={() => draft.reset()}
>
  <div class="settings-card">
    <SettingToggle
      label={messages["settings.capture.telegramToInbox"]}
      hint={messages["settings.capture.telegramToInbox.hint"]}
      bind:checked={draft.value.telegramToInbox}
    />
    <SettingToggle
      label={messages["settings.capture.voice"]}
      hint={messages["settings.capture.voice.hint"]}
      bind:checked={draft.value.voice}
    />
    <SettingToggle
      label={messages["settings.capture.ocr"]}
      hint={messages["settings.capture.ocr.hint"]}
      bind:checked={draft.value.ocr}
    />
  </div>
</SettingsSection>
