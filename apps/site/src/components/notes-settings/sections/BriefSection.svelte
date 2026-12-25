<script lang="ts">
  import { localeToDateLocale } from "../../../lib/i18n"
  import { SectionDraft } from "../../../lib/notes/settings/draft.svelte"
  import { toggleNumber, weekdayLabels } from "../../../lib/notes/settings/format"
  import { type BriefSections, NOTIFY_CHANNELS } from "../../../lib/notes/settings/schema"
  import type { NotesSettingsSectionProps } from "../../../lib/notes/settings/ui"
  import SettingField from "../SettingField.svelte"
  import SettingsSection from "../SettingsSection.svelte"
  import SettingToggle from "../SettingToggle.svelte"

  const { settings, status, messages, locale, onSave }: NotesSettingsSectionProps = $props()

  const draft = new SectionDraft(() => settings.brief)
  const uid = $props.id()

  const BRIEF_SECTIONS: (keyof BriefSections)[] = [
    "events",
    "tasks",
    "renewals",
    "goals",
    "people",
    "birthdays",
  ]
  const GRACE_HOURS = [1, 2, 4, 8, 12]

  const days = $derived(weekdayLabels(localeToDateLocale(locale)))
  const longDays = $derived(weekdayLabels(localeToDateLocale(locale), "long"))

  let sendState = $state<"idle" | "sending" | "sent" | "info">("idle")
  let sendMessage = $state("")

  /** Posts to the proactive team's endpoint; until it exists the server answers 501 with a message. */
  async function sendNow() {
    if (sendState === "sending") return
    sendState = "sending"
    sendMessage = ""
    try {
      const res = await fetch("/api/notes/brief/send", {
        method: "POST",
        headers: { Accept: "application/json" },
      })
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; message?: string }
      if (res.ok && data.ok) {
        sendState = "sent"
        sendMessage = data.message || messages["settings.brief.sendNowSent"]
      } else {
        sendState = "info"
        sendMessage = data.message || messages["settings.networkError"]
      }
    } catch {
      sendState = "info"
      sendMessage = messages["settings.networkError"]
    }
  }
</script>

<SettingsSection
  title={messages["settings.nav.brief"]}
  description={messages["settings.brief.desc"]}
  note={messages["settings.timezoneNote"].replace("{timezone}", status.timezone)}
  {messages}
  {draft}
  onSave={() => void draft.save((brief) => onSave({ brief }))}
  onDiscard={() => draft.reset()}
>
  <div class="settings-card">
    <SettingToggle
      label={messages["settings.brief.enabled"]}
      hint={messages["settings.brief.enabled.hint"]}
      bind:checked={draft.value.enabled}
    />
    <SettingField label={messages["settings.brief.time"]} for="{uid}-time">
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
      hint={messages["settings.brief.grace.hint"]}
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

  <div class="settings-card">
    <h3 class="settings-card__title">{messages["settings.brief.sections"]}</h3>
    {#each BRIEF_SECTIONS as key (key)}
      <SettingToggle
        label={messages[`settings.brief.section.${key}`]}
        bind:checked={draft.value.sections[key]}
      />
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
    <SettingToggle
      label={messages["settings.brief.useAi"]}
      hint={messages["settings.brief.useAi.hint"]}
      bind:checked={draft.value.useAi}
    />
  </div>

  <div class="settings-card">
    <SettingField label={messages["settings.brief.sendNow"]} hint={messages["settings.brief.sendNow.hint"]}>
      <button type="button" class="settings-btn" disabled={sendState === "sending"} onclick={() => void sendNow()}>
        {sendState === "sending" ? messages["settings.notifications.testSending"] : messages["settings.brief.sendNow"]}
      </button>
      <p class="settings-inline-note brief-send-result" role="status" aria-live="polite" data-state={sendState}>
        {sendMessage}
      </p>
    </SettingField>
  </div>
</SettingsSection>

<style>
  .brief-send-result {
    flex: 1 1 14rem;
    min-width: 0;
  }

  .brief-send-result[data-state="sent"] {
    color: var(--color-accent-emerald);
    font-weight: 600;
  }
</style>
