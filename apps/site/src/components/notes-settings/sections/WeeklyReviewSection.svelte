<script lang="ts">
  import { localeToDateLocale } from "../../../lib/i18n"
  import { SectionDraft } from "../../../lib/notes/settings/draft.svelte"
  import { weekdayLabels } from "../../../lib/notes/settings/format"
  import type { NotesSettingsSectionProps } from "../../../lib/notes/settings/ui"
  import SettingField from "../SettingField.svelte"
  import SettingsSection from "../SettingsSection.svelte"
  import SettingToggle from "../SettingToggle.svelte"

  const { settings, status, messages, locale, onSave }: NotesSettingsSectionProps = $props()

  const draft = new SectionDraft(() => settings.weeklyReview)
  const uid = $props.id()
  const days = $derived(weekdayLabels(localeToDateLocale(locale), "long"))
</script>

<SettingsSection
  title={messages["settings.nav.weeklyReview"]}
  description={messages["settings.weeklyReview.desc"]}
  note={`${messages["settings.timezoneNote"].replace("{timezone}", status.timezone)} ${messages["settings.moreSoon"]}`}
  {messages}
  {draft}
  onSave={() => void draft.save((weeklyReview) => onSave({ weeklyReview }))}
  onDiscard={() => draft.reset()}
>
  <div class="settings-card">
    <SettingToggle
      label={messages["settings.weeklyReview.enabled"]}
      hint={messages["settings.weeklyReview.enabled.hint"]}
      bind:checked={draft.value.enabled}
    />
    <SettingField label={messages["settings.weeklyReview.day"]} for="{uid}-day">
      <select id="{uid}-day" bind:value={draft.value.day}>
        {#each days as day, index (index)}
          <option value={index + 1}>{day}</option>
        {/each}
      </select>
    </SettingField>
    <SettingField label={messages["settings.weeklyReview.time"]} for="{uid}-time">
      <input id="{uid}-time" type="time" required bind:value={draft.value.time} />
    </SettingField>
    <SettingToggle
      label={messages["settings.weeklyReview.useAi"]}
      hint={messages["settings.brief.useAi.hint"]}
      bind:checked={draft.value.useAi}
    />
  </div>
</SettingsSection>
