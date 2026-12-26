<!--
  Sync settings (workstream E): calendars in by ICS subscription, the owner's
  own calendar out as a private feed. Keys in lib/notes/settings/sync.ts, copy
  in lib/i18n/modules/sync.ts.
-->
<script lang="ts">
  import { SectionDraft } from "../../../lib/notes/settings/draft.svelte"
  import type { NotesSettingsSectionProps } from "../../../lib/notes/settings/ui"
  import { fill } from "../../../lib/sync/format"
  import FeedPanel from "../../sync/FeedPanel.svelte"
  import SubscriptionList from "../../sync/SubscriptionList.svelte"
  import SettingField from "../SettingField.svelte"
  import SettingsSection from "../SettingsSection.svelte"
  import SettingToggle from "../SettingToggle.svelte"

  const { settings, messages, locale, onSave }: NotesSettingsSectionProps = $props()
  const uid = $props.id()

  const draft = new SectionDraft(() => settings.sync)

  const PAST_CHOICES = [0, 7, 30, 90, 365, 730]
  const FUTURE_CHOICES = [30, 90, 180, 365, 730, 1095]

  function daysLabel(days: number): string {
    if (days === 0) return messages["sync.feed.range.none"]
    if (days === 365) return messages["sync.feed.range.year"]
    if (days % 365 === 0) return fill(messages["sync.feed.range.years"], { count: days / 365 })
    return fill(messages["sync.feed.range.days"], { count: days })
  }
</script>

<SettingsSection
  title={messages["settings.nav.sync"]}
  description={messages["sync.settings.desc"]}
  {messages}
  {draft}
  onSave={() => void draft.save((sync) => onSave({ sync }))}
  onDiscard={() => draft.reset()}
>
  <div class="settings-card">
    <SettingToggle
      label={messages["settings.sync.enabled"]}
      hint={messages["sync.settings.enabled.hint"]}
      bind:checked={draft.value.enabled}
    />
  </div>

  <SubscriptionList {messages} {locale} syncEnabled={settings.sync.enabled} />

  <section class="settings-card" aria-labelledby="{uid}-feed-title">
    <h3 class="settings-card__title" id="{uid}-feed-title">{messages["sync.feed.title"]}</h3>
    <FeedPanel {messages} {locale} syncEnabled={settings.sync.enabled} />
    <SettingToggle
      label={messages["sync.feed.meetings"]}
      hint={messages["sync.feed.meetings.hint"]}
      bind:checked={draft.value.feed.includeMeetings}
    />
    <SettingToggle
      label={messages["sync.feed.birthdays"]}
      hint={messages["sync.feed.birthdays.hint"]}
      bind:checked={draft.value.feed.includeBirthdays}
    />
    <SettingToggle
      label={messages["sync.feed.details"]}
      hint={messages["sync.feed.details.hint"]}
      bind:checked={draft.value.feed.includeDetails}
    />
    <SettingField label={messages["sync.feed.past"]} hint={messages["sync.feed.past.hint"]} for="{uid}-past">
      <select id="{uid}-past" bind:value={draft.value.feed.pastDays}>
        {#each PAST_CHOICES.includes(draft.value.feed.pastDays) ? PAST_CHOICES : [...PAST_CHOICES, draft.value.feed.pastDays].sort((a, b) => a - b) as days (days)}
          <option value={days}>{daysLabel(days)}</option>
        {/each}
      </select>
    </SettingField>
    <SettingField label={messages["sync.feed.future"]} hint={messages["sync.feed.future.hint"]} for="{uid}-future">
      <select id="{uid}-future" bind:value={draft.value.feed.futureDays}>
        {#each FUTURE_CHOICES.includes(draft.value.feed.futureDays) ? FUTURE_CHOICES : [...FUTURE_CHOICES, draft.value.feed.futureDays].sort((a, b) => a - b) as days (days)}
          <option value={days}>{daysLabel(days)}</option>
        {/each}
      </select>
    </SettingField>
  </section>

  <p class="settings-inline-note">{messages["sync.settings.twoWayNote"]}</p>
</SettingsSection>
