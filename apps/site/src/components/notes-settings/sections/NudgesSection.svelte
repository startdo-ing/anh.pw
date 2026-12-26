<script lang="ts">
  import { SectionDraft } from "../../../lib/notes/settings/draft.svelte"
  import { toggleNumber } from "../../../lib/notes/settings/format"
  import type { NotesSettingsSectionProps } from "../../../lib/notes/settings/ui"
  import SettingField from "../SettingField.svelte"
  import SettingsSection from "../SettingsSection.svelte"
  import SettingToggle from "../SettingToggle.svelte"

  const { settings, status, messages, onSave }: NotesSettingsSectionProps = $props()

  const draft = new SectionDraft(() => settings.nudges)
  const uid = $props.id()

  const DAY_OPTIONS = [30, 14, 7, 3, 1, 0]
  // Keep any stored value that is not one of the presets selectable.
  const dayOptions = $derived(
    [...new Set([...DAY_OPTIONS, ...draft.value.renewalDays])].sort((a, b) => b - a),
  )

  function dayLabel(days: number): string {
    if (days === 0) return messages["settings.nudges.onTheDay"]
    if (days === 1) return messages["settings.nudges.dayBefore"]
    return messages["settings.nudges.daysBefore"].replace("{days}", String(days))
  }
</script>

<SettingsSection
  title={messages["settings.nav.nudges"]}
  description={messages["settings.nudges.desc"]}
  note={`${messages["proactive.settings.nudges.rules"]} ${messages["settings.timezoneNote"].replace("{timezone}", status.timezone)}`}
  {messages}
  {draft}
  onSave={() => void draft.save((nudges) => onSave({ nudges }))}
  onDiscard={() => draft.reset()}
>
  <div class="settings-card">
    <SettingField
      label={messages["proactive.settings.nudges.time"]}
      hint={messages["proactive.settings.nudges.time.hint"]}
      for="{uid}-time"
    >
      <input id="{uid}-time" type="time" required bind:value={draft.value.time} />
    </SettingField>
  </div>

  <div class="settings-card">
    <SettingToggle
      label={messages["settings.nudges.renewals"]}
      hint={messages["settings.nudges.renewals.hint"]}
      bind:checked={draft.value.renewals.enabled}
    >
      <SettingField
        label={messages["settings.nudges.renewalDays"]}
        hint={messages["proactive.settings.nudges.renewals.detail"]}
        nested
      >
        {#each dayOptions as days (days)}
          <label class="setting-chip">
            <input
              type="checkbox"
              checked={draft.value.renewalDays.includes(days)}
              onchange={(event) => {
                draft.value.renewalDays = toggleNumber(
                  draft.value.renewalDays,
                  days,
                  event.currentTarget.checked,
                  "desc",
                )
              }}
            />
            {dayLabel(days)}
          </label>
        {/each}
      </SettingField>
    </SettingToggle>
    <SettingToggle
      label={messages["settings.nudges.goals"]}
      hint={messages["settings.nudges.goals.hint"]}
      bind:checked={draft.value.goals.enabled}
    />
    <SettingToggle
      label={messages["settings.nudges.events"]}
      hint={messages["settings.nudges.events.hint"]}
      bind:checked={draft.value.events.enabled}
    />
    <SettingToggle
      label={messages["settings.nudges.people"]}
      hint={messages["settings.nudges.people.hint"]}
      bind:checked={draft.value.people.enabled}
    />
    <SettingToggle
      label={messages["proactive.settings.nudges.documents"]}
      hint={`${messages["proactive.settings.nudges.documents.hint"]} ${messages["proactive.settings.nudges.documents.privacy"]}`}
      bind:checked={draft.value.documents.enabled}
    />
  </div>
</SettingsSection>
