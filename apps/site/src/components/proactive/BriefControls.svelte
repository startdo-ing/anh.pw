<!--
  The live part of the brief and weekly-review settings: when it fires next,
  how the last delivery went per channel, a preview built from the owner's data,
  and "Send now". Everything here works on the SAVED settings, so it is paused
  while the section has unsaved edits.
-->
<script lang="ts">
  import { onMount } from "svelte"
  import { type Locale, localeToDateLocale, type Messages } from "../../lib/i18n"
  import { proactiveT } from "../../lib/proactive/clientT"
  import { formatLongDay } from "../../lib/proactive/render"
  import type { BriefData, ProactiveStatus } from "../../lib/proactive/types"
  import SettingField from "../notes-settings/SettingField.svelte"
  import BriefView from "./BriefView.svelte"

  type Channel = "inapp" | "telegram" | "webpush"

  interface Props {
    kind: "daily" | "weekly"
    messages: Messages
    locale: Locale
    /** True while the section has unsaved edits. */
    dirty: boolean
  }

  const { kind, messages, locale, dirty }: Props = $props()

  const CHANNELS: Channel[] = ["inapp", "telegram", "webpush"]

  const t = $derived(proactiveT(messages))
  const dateLocale = $derived(localeToDateLocale(locale))

  let status = $state.raw<ProactiveStatus | null>(null)
  let statusState = $state<"loading" | "ready" | "failed">("loading")

  let previewData = $state.raw<BriefData | null>(null)
  let previewState = $state<"idle" | "loading" | "ready" | "failed">("idle")

  let sendState = $state<"idle" | "sending" | "sent" | "warn" | "error">("idle")
  let sendMessage = $state("")
  let sentUrl = $state("")

  const slot = $derived(status ? (kind === "daily" ? status.daily : status.weekly) : null)

  const nextText = $derived.by(() => {
    if (!slot || !status) return ""
    const next = slot.next
    if (next.state === "off") return messages["proactive.settings.next.off"]
    if (next.state === "due_now") {
      return messages[
        kind === "daily" ? "proactive.settings.next.soon" : "proactive.settings.next.soonReview"
      ]
    }
    const today = new Intl.DateTimeFormat("en-CA", {
      timeZone: status.timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date(status.now))
    const day =
      next.dateKey === today
        ? messages["proactive.page.today"]
        : formatLongDay(next.dateKey, dateLocale)
    return t("proactive.settings.next.at", { day, time: next.time })
  })

  const lastWhen = $derived.by(() => {
    const at = slot?.last?.at
    if (!at || !status) return ""
    const parsed = new Date(at)
    if (Number.isNaN(parsed.getTime())) return ""
    return new Intl.DateTimeFormat(dateLocale, {
      weekday: "short",
      day: "numeric",
      month: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      timeZone: status.timezone,
    }).format(parsed)
  })

  async function loadStatus() {
    try {
      const res = await fetch("/api/notes/brief/status", { headers: { Accept: "application/json" } })
      const data = (await res.json().catch(() => null)) as { status?: ProactiveStatus } | null
      if (!res.ok || !data?.status) {
        statusState = "failed"
        return
      }
      status = data.status
      statusState = "ready"
    } catch {
      statusState = "failed"
    }
  }

  async function loadPreview() {
    if (previewState === "loading" || dirty) return
    previewState = "loading"
    try {
      const res = await fetch(`/api/notes/brief/preview?kind=${kind}`, {
        headers: { Accept: "application/json" },
      })
      const data = (await res.json().catch(() => null)) as { data?: BriefData } | null
      if (!res.ok || !data?.data) {
        previewState = "failed"
        return
      }
      previewData = data.data
      previewState = "ready"
    } catch {
      previewState = "failed"
    }
  }

  async function sendNow() {
    if (sendState === "sending" || dirty) return
    sendState = "sending"
    sendMessage = ""
    sentUrl = ""
    try {
      const res = await fetch("/api/notes/brief/send", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ kind }),
      })
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean
        message?: string
        url?: string
        delivered?: boolean
      }
      if (res.ok && data.ok) {
        sendState = data.delivered ? "sent" : "warn"
        sendMessage = data.message || messages["proactive.settings.sendNow.done"]
        sentUrl = typeof data.url === "string" && data.url.startsWith("/notes/") ? data.url : ""
        void loadStatus()
      } else {
        sendState = "error"
        sendMessage = data.message || messages["proactive.settings.sendNow.failed"]
      }
    } catch {
      sendState = "error"
      sendMessage = messages["settings.networkError"]
    }
  }

  onMount(() => {
    void loadStatus()
  })
</script>

<div class="settings-card" data-brief-status={statusState}>
  <SettingField
    label={messages[kind === "daily" ? "proactive.settings.next.brief" : "proactive.settings.next.review"]}
  >
    <p class="brief-controls__value" role="status" data-next={slot?.next.state}>
      {#if statusState === "loading"}
        {messages["proactive.settings.status.loading"]}
      {:else if statusState === "failed"}
        {messages["proactive.settings.status.failed"]}
      {:else}
        {nextText}
      {/if}
    </p>
  </SettingField>
  <SettingField label={messages["proactive.settings.last.label"]}>
    {#if statusState === "ready" && slot?.last?.at}
      <p class="brief-controls__value">{lastWhen}</p>
      <ul class="brief-controls__channels">
        {#each CHANNELS as channel (channel)}
          {@const result = slot.last.channels?.[channel] ?? "skipped"}
          <li data-result={result}>
            {messages[`settings.channel.${channel}`]} · {messages[`proactive.delivery.${result}`]}
          </li>
        {/each}
      </ul>
    {:else if statusState === "ready"}
      <p class="brief-controls__value brief-controls__value--muted">
        {messages["proactive.settings.last.none"]}
      </p>
    {:else}
      <p class="brief-controls__value brief-controls__value--muted">
        {messages[statusState === "loading" ? "proactive.settings.status.loading" : "proactive.settings.status.failed"]}
      </p>
    {/if}
  </SettingField>
</div>

<div class="settings-card">
  <SettingField
    label={messages[kind === "daily" ? "settings.brief.sendNow" : "proactive.settings.review.sendNow"]}
    hint={messages[kind === "daily" ? "proactive.settings.sendNow.hint" : "proactive.settings.review.sendNow.hint"]}
  >
    <button
      type="button"
      class="settings-btn"
      data-action="send-now"
      disabled={sendState === "sending" || dirty}
      onclick={() => void sendNow()}
    >
      {sendState === "sending" ? messages["settings.notifications.testSending"] : messages["settings.brief.sendNow"]}
    </button>
    <a class="settings-btn settings-btn--ghost" href={kind === "daily" ? "/notes/brief" : "/notes/brief?kind=weekly"}>
      {messages["proactive.settings.openPage"]}
    </a>
    <p
      class="settings-inline-note brief-controls__result"
      role="status"
      aria-live="polite"
      data-state={sendState}
      data-empty={!dirty && !sendMessage ? "true" : undefined}
    >
      {#if dirty}
        {messages["proactive.settings.unsaved"]}
      {:else}
        {sendMessage}
        {#if sentUrl}
          <a href={sentUrl}>{messages["proactive.settings.sendNow.open"]}</a>
        {/if}
      {/if}
    </p>
  </SettingField>
</div>

<div class="settings-card">
  <SettingField
    label={messages["proactive.settings.preview.title"]}
    hint={messages["proactive.settings.preview.hint"]}
  >
    <button
      type="button"
      class="settings-btn"
      data-action="preview"
      disabled={previewState === "loading" || dirty}
      onclick={() => void loadPreview()}
    >
      {#if previewState === "loading"}
        {messages["proactive.settings.preview.loading"]}
      {:else if previewState === "idle"}
        {messages["proactive.settings.preview.show"]}
      {:else}
        {messages["proactive.settings.preview.refresh"]}
      {/if}
    </button>
    {#if previewState === "failed"}
      <p class="settings-inline-note brief-controls__result" role="alert" data-state="error">
        {messages["proactive.settings.preview.failed"]}
      </p>
    {/if}
  </SettingField>
  {#if previewData && previewState !== "idle"}
    <div class="brief-controls__preview" aria-busy={previewState === "loading"}>
      <BriefView data={previewData} {messages} {locale} />
    </div>
  {/if}
</div>

<style>
  .brief-controls__value {
    margin: 0;
    font-size: 0.92rem;
    font-weight: 600;
    line-height: 1.45;
    color: var(--color-primary);
    font-variant-numeric: tabular-nums;
  }

  .brief-controls__value--muted,
  .brief-controls__value[data-next="off"] {
    font-weight: 500;
    color: var(--color-secondary);
  }

  .brief-controls__channels {
    list-style: none;
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
    width: 100%;
    margin: 0.15rem 0 0;
    padding: 0;
  }

  .brief-controls__channels li {
    padding: 0.12rem 0.55rem;
    border-radius: 999px;
    background: var(--color-surface-subtle);
    color: var(--color-secondary);
    font-size: 0.76rem;
    font-weight: 600;
    white-space: nowrap;
  }

  .brief-controls__channels li[data-result="sent"] {
    background: var(--color-accent-emerald-soft);
    color: var(--color-accent-emerald);
  }

  .brief-controls__channels li[data-result="failed"] {
    background: var(--color-accent-rose-soft);
    color: var(--color-accent-rose);
  }

  .brief-controls__result {
    flex: 1 1 100%;
    min-width: 0;
    min-height: 1.3rem;
  }

  /* Stays in the page as a live region, but takes no room while it has nothing to say. */
  .brief-controls__result[data-empty="true"] {
    position: absolute;
    width: 1px;
    height: 1px;
    min-height: 0;
    overflow: hidden;
    clip-path: inset(50%);
  }

  .brief-controls__result[data-state="sent"] {
    color: var(--color-accent-emerald);
    font-weight: 600;
  }

  .brief-controls__result[data-state="error"] {
    color: var(--color-accent-rose);
    font-weight: 600;
  }

  .brief-controls__result a {
    margin-left: 0.35rem;
    color: var(--color-tertiary);
    font-weight: 700;
    text-underline-offset: 3px;
  }

  .brief-controls__preview {
    padding: 1rem;
    background: var(--color-neutral);
    border-radius: 0 0 var(--radius-lg, 10px) var(--radius-lg, 10px);
    transition: opacity 140ms ease;
  }

  .brief-controls__preview[aria-busy="true"] {
    opacity: 0.55;
  }

  @media (prefers-reduced-motion: reduce) {
    .brief-controls__preview {
      transition: none;
    }
  }
</style>
