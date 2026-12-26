<script lang="ts">
  import { localeToDateLocale } from "../../../lib/i18n"
  import { BRIEF_LANGUAGES } from "../../../lib/notes/settings/brief"
  import { SectionDraft } from "../../../lib/notes/settings/draft.svelte"
  import { toggleNumber, weekdayLabels } from "../../../lib/notes/settings/format"
  import { type BriefSections, NOTIFY_CHANNELS } from "../../../lib/notes/settings/schema"
  import type { NotesSettingsSectionProps } from "../../../lib/notes/settings/ui"
  import BriefControls from "../../proactive/BriefControls.svelte"
  import SettingField from "../SettingField.svelte"
  import SettingsSection from "../SettingsSection.svelte"
  import SettingToggle from "../SettingToggle.svelte"

  const { settings, status, messages, locale, onSave }: NotesSettingsSectionProps = $props()

  const draft = new SectionDraft(() => settings.brief)
  const uid = $props.id()

  const BRIEF_SECTIONS: (keyof BriefSections)[] = [
    "events",
    "tasks",
    "habits",
    "renewals",
    "documents",
    "goals",
    "people",
    "birthdays",
  ]
  const GRACE_HOURS = [1, 2, 4, 8, 12]
  const RENEWAL_DAYS = [7, 14, 30, 60]
  const LANGUAGE_NAMES: Record<(typeof BRIEF_LANGUAGES)[number], string> = {
    vi: "Tiếng Việt",
    en: "English",
    zh: "中文",
  }

  const days = $derived(weekdayLabels(localeToDateLocale(locale)))
  const longDays = $derived(weekdayLabels(localeToDateLocale(locale), "long"))
  // Why the AI opening cannot be used yet, if it cannot.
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
    if (await draft.save((brief) => onSave({ brief }))) savedVersion += 1
  }
</script>

<SettingsSection
  title={messages["settings.nav.brief"]}
  description={messages["settings.brief.desc"]}
  note={messages["settings.timezoneNote"].replace("{timezone}", status.timezone)}
  {messages}
  {draft}
  onSave={() => void save()}
  onDiscard={() => draft.reset()}
>
  <div class="settings-card">
    <SettingToggle
      label={messages["settings.brief.enabled"]}
      hint={messages["proactive.settings.brief.enabled.hint"]}
      bind:checked={draft.value.enabled}
    />
    <SettingField
      label={messages["settings.brief.time"]}
      hint={messages["proactive.settings.brief.time.hint"].replace("{timezone}", status.timezone)}
      for="{uid}-time"
    >
      <input id="{uid}-time" type="time" required bind:value={draft.value.time} />
    </SettingField>
    <SettingField label={messages["settings.brief.days"]}>
      {#each days as day, index (index)}
        <label class="setting-chip" title={longDays[index]}>
          <input
            type="checkbox"
            aria-label={longDays[index]}
            checked={draft.value.days.includes(index + 1)}
            onchange={(event) => {
              draft.value.days = toggleNumber(draft.value.days, index + 1, event.currentTarget.checked)
            }}
          />
          {day}
        </label>
      {/each}
    </SettingField>
    <SettingField
      label={messages["settings.brief.grace"]}
      hint={messages["proactive.settings.brief.grace.hint"]}
      for="{uid}-grace"
    >
      <select id="{uid}-grace" bind:value={draft.value.graceMinutes}>
        {#each GRACE_HOURS as hours (hours)}
          <option value={hours * 60}>
            {messages["settings.brief.graceHours"].replace("{hours}", String(hours))}
          </option>
        {/each}
        {#if !GRACE_HOURS.some((hours) => hours * 60 === draft.value.graceMinutes)}
          <option value={draft.value.graceMinutes}>{draft.value.graceMinutes} min</option>
        {/if}
      </select>
    </SettingField>
  </div>

  {#key savedVersion}
    <BriefControls kind="daily" {messages} {locale} dirty={draft.dirty} />
  {/key}

  <div class="settings-card">
    <h3 class="settings-card__title">{messages["settings.brief.sections"]}</h3>
    {#each BRIEF_SECTIONS as key (key)}
      <SettingToggle
        label={key === "habits" || key === "documents"
          ? messages[`proactive.settings.brief.section.${key}`]
          : messages[`settings.brief.section.${key}`]}
        hint={key === "habits" || key === "documents"
          ? messages[`proactive.settings.brief.section.${key}.hint`]
          : undefined}
        notice={key === "habits" && draft.value.sections.habits && !settings.habits.enabled
          ? messages["proactive.settings.brief.section.habits.off"]
          : undefined}
        bind:checked={draft.value.sections[key]}
      >
        {#if key === "renewals"}
          <SettingField label={messages["proactive.settings.brief.renewalDays"]} for="{uid}-renewal-days" nested>
            <select id="{uid}-renewal-days" bind:value={draft.value.renewalDays}>
              {#each RENEWAL_DAYS as count (count)}
                <option value={count}>
                  {messages["proactive.settings.brief.renewalDays.option"].replace("{days}", String(count))}
                </option>
              {/each}
              {#if !RENEWAL_DAYS.includes(draft.value.renewalDays)}
                <option value={draft.value.renewalDays}>
                  {messages["proactive.settings.brief.renewalDays.option"].replace(
                    "{days}",
                    String(draft.value.renewalDays),
                  )}
                </option>
              {/if}
            </select>
          </SettingField>
        {/if}
      </SettingToggle>
    {/each}
  </div>

  <div class="settings-card">
    <SettingField
      label={messages["settings.brief.channels"]}
      hint={messages["settings.brief.channels.hint"]}
    >
      {#each NOTIFY_CHANNELS as channel (channel)}
        <label class="setting-chip">
          <input type="checkbox" bind:checked={draft.value.channels[channel]} />
          {messages[`settings.channel.${channel}`]}
        </label>
      {/each}
    </SettingField>
    <SettingField
      label={messages["proactive.settings.brief.language"]}
      hint={messages["proactive.settings.brief.language.hint"]}
      for="{uid}-language"
    >
      <select id="{uid}-language" bind:value={draft.value.language}>
        {#each BRIEF_LANGUAGES as code (code)}
          <option value={code}>{LANGUAGE_NAMES[code]}</option>
        {/each}
      </select>
    </SettingField>
    <SettingToggle
      label={messages["settings.brief.useAi"]}
      hint={messages["settings.brief.useAi.hint"]}
      notice={draft.value.useAi ? aiNotice : undefined}
      bind:checked={draft.value.useAi}
    />
  </div>
</SettingsSection>
