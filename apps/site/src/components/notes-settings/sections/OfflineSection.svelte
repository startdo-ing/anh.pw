<!--
  Offline settings: the switch, what is on this device now, and a way to delete
  it. Switching off deletes the copy and the queue on this device right away and
  on other devices the next time they connect.
-->
<script lang="ts">
  import { onMount } from "svelte"
  import { localeToDateLocale } from "../../../lib/i18n"
  import { SectionDraft } from "../../../lib/notes/settings/draft.svelte"
  import type { NotesSettingsSectionProps } from "../../../lib/notes/settings/ui"
  import { clearDeviceCopy, type DeviceStatus, readDeviceStatus } from "../../../lib/offline/client"
  import SettingsSection from "../SettingsSection.svelte"
  import SettingToggle from "../SettingToggle.svelte"

  const { settings, messages, locale, onSave }: NotesSettingsSectionProps = $props()

  const draft = new SectionDraft(() => settings.offline)

  let device = $state.raw<DeviceStatus | null>(null)
  let busy = $state(false)

  const isEmpty = $derived(!device || (device.asOf === null && device.waiting === 0))

  async function refresh() {
    device = await readDeviceStatus().catch(() => null)
  }

  /** False when changes wait here and the owner wants to keep them. */
  function mayLose(): boolean {
    const waiting = device?.waiting ?? 0
    return (
      waiting === 0 ||
      confirm(messages["offline.settings.clear.confirm"].replace("{count}", String(waiting)))
    )
  }

  async function save() {
    await refresh()
    if (!draft.value.enabled && !mayLose()) return
    await draft.save(async (offline) => {
      const result = await onSave({ offline })
      if (result.ok && !offline.enabled) await clearDeviceCopy()
      return result
    })
    await refresh()
  }

  async function clear() {
    await refresh()
    if (!mayLose()) return
    busy = true
    await clearDeviceCopy().catch(() => {})
    await refresh()
    busy = false
  }

  function formatTime(iso: string): string {
    return new Intl.DateTimeFormat(localeToDateLocale(locale), {
      dateStyle: "short",
      timeStyle: "short",
    }).format(new Date(iso))
  }

  onMount(() => void refresh())
</script>

<SettingsSection
  title={messages["settings.nav.offline"]}
  description={messages["settings.offline.desc"]}
  {messages}
  {draft}
  onSave={() => void save()}
  onDiscard={() => draft.reset()}
>
  <div class="settings-card">
    <SettingToggle
      label={messages["settings.offline.enabled"]}
      hint={messages["settings.offline.enabled.hint"]}
      bind:checked={draft.value.enabled}
    />
  </div>

  <div class="settings-card">
    <div class="offline-device">
      <h3>{messages["offline.settings.status"]}</h3>
      <p data-device-status>
        {#if isEmpty}
          {messages["offline.settings.status.none"]}
        {:else if device}
          {#if device.asOf}
            {messages["offline.settings.status.copy"]
              .replace("{notes}", String(device.notes))
              .replace("{time}", formatTime(device.asOf))}
          {/if}
          {#if device.waiting > 0}
            <strong>
              {messages["offline.settings.status.waiting"].replace("{count}", String(device.waiting))}
            </strong>
          {/if}
        {/if}
      </p>
      <button type="button" disabled={isEmpty || busy} onclick={() => void clear()}>
        {messages["offline.settings.clear"]}
      </button>
      <p class="offline-device__hint">{messages["offline.settings.clear.hint"]}</p>
      <h3>{messages["offline.settings.scope"]}</h3>
      <p>{messages["offline.panel.scope"]}</p>
    </div>
  </div>
</SettingsSection>

<style>
  .offline-device {
    display: grid;
    justify-items: start;
    gap: 0.5rem;
    padding: 0.9rem 1rem;
  }

  h3 {
    margin: 0;
    font-size: 0.88rem;
    font-weight: 650;
  }

  p {
    max-width: 65ch;
    margin: 0;
    font-size: 0.88rem;
    line-height: 1.5;
  }

  .offline-device__hint {
    margin-bottom: 0.5rem;
    color: var(--color-secondary);
    font-size: 0.8rem;
  }

  button {
    min-height: 40px;
    padding: 0 0.9rem;
    border: 1px solid var(--color-border);
    border-radius: 6px;
    background: var(--color-surface);
    color: var(--color-primary);
    font: inherit;
    font-size: 0.85rem;
    font-weight: 600;
    cursor: pointer;
  }

  button:disabled {
    opacity: 0.5;
    cursor: default;
  }

  button:focus-visible {
    outline: 2px solid var(--color-tertiary);
    outline-offset: 2px;
  }
</style>
