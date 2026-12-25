<script lang="ts">
  import { onMount } from "svelte"
  import { SectionDraft } from "../../../lib/notes/settings/draft.svelte"
  import type { NotifyChannel } from "../../../lib/notes/settings/schema"
  import type { NotesSettingsSectionProps } from "../../../lib/notes/settings/ui"
  import SettingField from "../SettingField.svelte"
  import SettingsSection from "../SettingsSection.svelte"
  import SettingToggle from "../SettingToggle.svelte"

  const { settings, status, messages, onSave }: NotesSettingsSectionProps = $props()

  const draft = new SectionDraft(() => settings.notifications)
  const uid = $props.id()

  // ─── Web push on this device ───────────────────────────────────────────────
  type DeviceState = "checking" | "unsupported" | "blocked" | "off" | "on"
  let deviceState = $state<DeviceState>("checking")
  let deviceBusy = $state(false)
  let deviceError = $state("")
  let deviceCount = $state<number | null>(null)

  const deviceText = $derived(
    deviceState === "on"
      ? messages["settings.notifications.deviceOn"]
      : deviceState === "unsupported"
        ? messages["settings.notifications.deviceUnsupported"]
        : deviceState === "blocked"
          ? messages["settings.notifications.deviceBlocked"]
          : deviceState === "off"
            ? messages["settings.notifications.deviceOff"]
            : messages["settings.notifications.deviceWorking"],
  )

  function pushSupported(): boolean {
    return (
      typeof window !== "undefined" &&
      "serviceWorker" in navigator &&
      "PushManager" in window &&
      "Notification" in window
    )
  }

  function keyToBytes(base64Url: string): Uint8Array<ArrayBuffer> {
    const padded = base64Url.replace(/-/g, "+").replace(/_/g, "/")
    const raw = atob(padded + "=".repeat((4 - (padded.length % 4)) % 4))
    const bytes = new Uint8Array(new ArrayBuffer(raw.length))
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i)
    return bytes
  }

  function deviceLabel(): string {
    const data = (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData
    const platform = data?.platform || navigator.platform || ""
    const browser = /Edg\//.test(navigator.userAgent)
      ? "Edge"
      : /Firefox\//.test(navigator.userAgent)
        ? "Firefox"
        : /Chrome\//.test(navigator.userAgent)
          ? "Chrome"
          : /Safari\//.test(navigator.userAgent)
            ? "Safari"
            : ""
    return [browser, platform].filter(Boolean).join(" · ").slice(0, 120)
  }

  async function currentSubscription(): Promise<PushSubscription | null> {
    const registration = await navigator.serviceWorker.getRegistration("/")
    return (await registration?.pushManager.getSubscription()) ?? null
  }

  async function loadDeviceCount() {
    try {
      const res = await fetch("/api/notes/push/subscriptions", {
        headers: { Accept: "application/json" },
      })
      if (!res.ok) return
      const data = (await res.json()) as { subscriptions?: unknown[] }
      deviceCount = data.subscriptions?.length ?? 0
    } catch {
      // The count is informational only.
    }
  }

  async function refreshDeviceState() {
    if (!pushSupported()) {
      deviceState = "unsupported"
      return
    }
    if (Notification.permission === "denied") {
      deviceState = "blocked"
      return
    }
    try {
      deviceState = (await currentSubscription()) ? "on" : "off"
    } catch {
      deviceState = "off"
    }
  }

  async function failureReason(res: Response): Promise<string> {
    const data = (await res.json().catch(() => ({}))) as { message?: string }
    return data.message || `HTTP ${res.status}`
  }

  async function enableDevice() {
    if (deviceBusy || !status.vapidPublicKey) return
    deviceBusy = true
    deviceError = ""
    try {
      const permission = await Notification.requestPermission()
      if (permission !== "granted") {
        deviceState = permission === "denied" ? "blocked" : "off"
        return
      }
      const registration = await navigator.serviceWorker.register("/sw.js", {
        updateViaCache: "none",
      })
      await navigator.serviceWorker.ready
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: keyToBytes(status.vapidPublicKey),
      })
      const res = await fetch("/api/notes/push/subscriptions", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ ...subscription.toJSON(), label: deviceLabel() }),
      })
      if (!res.ok) {
        // Do not leave a browser subscription the server does not know about.
        await subscription.unsubscribe().catch(() => {})
        throw new Error(await failureReason(res))
      }
      deviceState = "on"
      void loadDeviceCount()
    } catch (error) {
      deviceError = messages["settings.notifications.deviceFailed"].replace(
        "{reason}",
        error instanceof Error ? error.message : String(error),
      )
      await refreshDeviceState()
    } finally {
      deviceBusy = false
    }
  }

  async function disableDevice() {
    if (deviceBusy) return
    deviceBusy = true
    deviceError = ""
    try {
      const subscription = await currentSubscription()
      if (subscription) {
        const endpoint = subscription.endpoint
        await subscription.unsubscribe()
        await fetch("/api/notes/push/subscriptions", {
          method: "DELETE",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify({ endpoint }),
        })
      }
      deviceState = "off"
      void loadDeviceCount()
    } catch (error) {
      deviceError = messages["settings.notifications.deviceFailed"].replace(
        "{reason}",
        error instanceof Error ? error.message : String(error),
      )
    } finally {
      deviceBusy = false
    }
  }

  // ─── Test notification ─────────────────────────────────────────────────────
  let testState = $state<"idle" | "sending" | "done" | "error">("idle")
  let testDelivery = $state<Record<NotifyChannel, "sent" | "failed" | "skipped"> | null>(null)
  let testError = $state("")
  const CHANNELS: NotifyChannel[] = ["inapp", "telegram", "webpush"]

  async function sendTest() {
    if (testState === "sending") return
    testState = "sending"
    testError = ""
    testDelivery = null
    try {
      const res = await fetch("/api/notes/notifications/test", {
        method: "POST",
        headers: { Accept: "application/json" },
      })
      const data = (await res.json().catch(() => ({}))) as {
        delivery?: Record<NotifyChannel, "sent" | "failed" | "skipped">
        message?: string
      }
      if (!res.ok || !data.delivery) throw new Error(data.message || `HTTP ${res.status}`)
      testDelivery = data.delivery
      testState = "done"
    } catch (error) {
      testState = "error"
      testError = messages["settings.notifications.testFailed"].replace(
        "{reason}",
        error instanceof Error ? error.message : String(error),
      )
    }
  }

  onMount(() => {
    void refreshDeviceState()
    if (status.webPushConfigured) void loadDeviceCount()
  })
</script>

<SettingsSection
  title={messages["settings.nav.notifications"]}
  description={messages["settings.notifications.desc"]}
  {messages}
  {draft}
  onSave={() => void draft.save((notifications) => onSave({ notifications }))}
  onDiscard={() => draft.reset()}
>
  <div class="settings-card">
    <h3 class="settings-card__title">{messages["settings.notifications.channels"]}</h3>
    <SettingToggle
      label={messages["settings.channel.inapp"]}
      hint={messages["settings.notifications.inapp.hint"]}
      bind:checked={draft.value.channels.inapp}
    />
    <SettingToggle
      label={messages["settings.channel.telegram"]}
      hint={messages["settings.notifications.telegram.hint"]}
      badge={status.telegramConfigured ? undefined : messages["settings.notConfigured"]}
      notice={status.telegramConfigured ? undefined : messages["settings.notifications.telegram.missing"]}
      bind:checked={draft.value.channels.telegram}
    />
    <SettingToggle
      label={messages["settings.channel.webpush"]}
      hint={messages["settings.notifications.webpush.hint"]}
      badge={status.webPushConfigured ? undefined : messages["settings.notConfigured"]}
      notice={status.webPushConfigured ? undefined : messages["settings.notifications.webpush.missing"]}
      bind:checked={draft.value.channels.webpush}
    />
  </div>

  {#if status.webPushConfigured}
    <div class="settings-card">
      <SettingField label={messages["settings.notifications.device"]} hint={deviceText}>
        {#if deviceState === "on"}
          <button type="button" class="settings-btn" disabled={deviceBusy} onclick={() => void disableDevice()}>
            {deviceBusy ? messages["settings.notifications.deviceWorking"] : messages["settings.notifications.deviceDisable"]}
          </button>
        {:else if deviceState === "off"}
          <button type="button" class="settings-btn" disabled={deviceBusy} onclick={() => void enableDevice()}>
            {deviceBusy ? messages["settings.notifications.deviceWorking"] : messages["settings.notifications.deviceEnable"]}
          </button>
        {/if}
        {#if deviceCount !== null}
          <span class="settings-inline-note">
            {messages["settings.notifications.deviceCount"].replace("{count}", String(deviceCount))}
          </span>
        {/if}
        {#if deviceError}
          <p class="settings-inline-note notif-error" role="alert">{deviceError}</p>
        {/if}
      </SettingField>
    </div>
  {/if}

  <div class="settings-card">
    <SettingToggle
      label={messages["settings.notifications.quiet"]}
      hint={messages["settings.notifications.quiet.hint"]}
      bind:checked={draft.value.quietHours.enabled}
    >
      <div class="notif-quiet">
        <SettingField label={messages["settings.notifications.quietFrom"]} for="{uid}-quiet-start" nested>
          <input id="{uid}-quiet-start" type="time" required bind:value={draft.value.quietHours.start} />
        </SettingField>
        <SettingField label={messages["settings.notifications.quietTo"]} for="{uid}-quiet-end" nested>
          <input id="{uid}-quiet-end" type="time" required bind:value={draft.value.quietHours.end} />
        </SettingField>
      </div>
      <p class="settings-inline-note">
        {messages["settings.timezoneNote"].replace("{timezone}", status.timezone)}
      </p>
    </SettingToggle>
  </div>

  <div class="settings-card">
    <SettingField
      label={messages["settings.notifications.test"]}
      hint={messages["settings.notifications.test.hint"]}
    >
      <button type="button" class="settings-btn" disabled={testState === "sending"} onclick={() => void sendTest()}>
        {testState === "sending"
          ? messages["settings.notifications.testSending"]
          : messages["settings.notifications.test"]}
      </button>
      <div class="notif-test" role="status" aria-live="polite">
        {#if testDelivery}
          <ul class="notif-test__list">
            {#each CHANNELS as channel (channel)}
              <li data-status={testDelivery[channel]}>
                <span>{messages[`settings.channel.${channel}`]}</span>
                <strong>{messages[`settings.notifications.status.${testDelivery[channel]}`]}</strong>
              </li>
            {/each}
          </ul>
        {:else if testState === "error"}
          <p class="settings-inline-note notif-error">{testError}</p>
        {/if}
      </div>
    </SettingField>
  </div>
</SettingsSection>

<style>
  .notif-quiet {
    display: flex;
    flex-wrap: wrap;
    gap: 1.25rem;
  }

  .notif-error {
    flex: 1 1 100%;
    color: var(--color-accent-rose);
    font-weight: 600;
  }

  .notif-test {
    flex: 1 1 100%;
    min-width: 0;
  }

  .notif-test__list {
    list-style: none;
    margin: 0.35rem 0 0;
    padding: 0;
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
  }

  .notif-test__list li {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    padding: 0.3rem 0.6rem;
    border-radius: 999px;
    background: var(--color-surface-hover);
    color: var(--color-secondary);
    font-size: 0.8rem;
  }

  .notif-test__list li strong {
    font-weight: 700;
    color: var(--color-primary);
  }

  .notif-test__list li[data-status="sent"] {
    background: var(--color-accent-emerald-soft);
  }

  .notif-test__list li[data-status="sent"] strong {
    color: var(--color-accent-emerald);
  }

  .notif-test__list li[data-status="failed"] {
    background: var(--color-accent-rose-soft);
  }

  .notif-test__list li[data-status="failed"] strong {
    color: var(--color-accent-rose);
  }
</style>
