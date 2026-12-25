<script lang="ts">
  import { localeToDateLocale } from "../../../lib/i18n"
  import { SectionDraft } from "../../../lib/notes/settings/draft.svelte"
  import { weekdayLabels } from "../../../lib/notes/settings/format"
  import type { NotesSettingsSectionProps } from "../../../lib/notes/settings/ui"
  import BriefControls from "../../proactive/BriefControls.svelte"
  import SettingField from "../SettingField.svelte"
  import SettingsSection from "../SettingsSection.svelte"
  import SettingToggle from "../SettingToggle.svelte"

  const { settings, status, messages, locale, onSave }: NotesSettingsSectionProps = $props()

  const draft = new SectionDraft(() => settings.weeklyReview)
  const uid = $props.id()
  const days = $derived(weekdayLabels(localeToDateLocale(locale), "long"))
  const aiNotice = $derived(
    !status.aiConfigured
      ? messages["proactive.settings.ai.notConfigured"]
      : !settings.ai.allowPrivate
        ? messages["proactive.settings.ai.needsConsent"]
        : undefined,
  )

  // Bumped after every save, so the status below is read again from the saved settings.
  let savedVersion = $state(0)

  async function save() {
    if (await draft.save((weeklyReview) => onSave({ weeklyReview }))) savedVersion += 1
  }
</script>

<SettingsSection
  title={messages["settings.nav.weeklyReview"]}
  description={messages["settings.weeklyReview.desc"]}
  note={messages["settings.timezoneNote"].replace("{timezone}", status.timezone)}
  {messages}
  {draft}
  onSave={() => void save()}
  onDiscard={() => draft.reset()}
>
  <div class="settings-card">
    <SettingToggle
      label={messages["settings.weeklyReview.enabled"]}
      hint={messages["proactive.settings.review.enabled.hint"]}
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
      notice={draft.value.useAi ? aiNotice : undefined}
      bind:checked={draft.value.useAi}
    />
  </div>

  {#key savedVersion}
    <BriefControls kind="weekly" {messages} {locale} dirty={draft.dirty} />
  {/key}
</SettingsSection>
