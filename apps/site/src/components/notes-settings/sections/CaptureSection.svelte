<!--
  Capture settings. Owned by workstream C: the switches, what this server can
  do right now, the web clipper to drag to the bookmarks bar, sharing from other
  apps, and the sender allow-list for email-in.
-->
<script lang="ts">
  import { onMount } from "svelte"
  import { buildBookmarklet } from "../../../lib/capture/bookmarklet"
  import { type CaptureStatus, fetchCaptureStatus } from "../../../lib/inbox/client"
  import { fill } from "../../../lib/inbox/format"
  import { CAPTURE_MAX_EMAIL_SENDERS, normalizeEmailAddress } from "../../../lib/notes/settings/capture"
  import { SectionDraft } from "../../../lib/notes/settings/draft.svelte"
  import type { NotesSettingsSectionProps } from "../../../lib/notes/settings/ui"
  import SettingField from "../SettingField.svelte"
  import SettingsSection from "../SettingsSection.svelte"
  import SettingToggle from "../SettingToggle.svelte"

  const { settings, messages, onSave }: NotesSettingsSectionProps = $props()

  const draft = new SectionDraft(() => settings.capture)

  let serverStatus = $state.raw<CaptureStatus | null>(null)
  let statusFailed = $state(false)
  let bookmarklet = $state("")
  let clipperHint = $state<"" | "drag" | "copied">("")
  /** What is typed in the senders box; `null` shows the draft's list. */
  let sendersText = $state<string | null>(null)

  const sendersValue = $derived(sendersText ?? draft.value.emailAllowedSenders.join("\n"))
  const invalidSenders = $derived.by(() => {
    if (sendersText === null) return []
    return sendersText
      .split(/[\n,;]+/)
      .map((line) => line.trim())
      .filter((line) => line && !normalizeEmailAddress(line))
      .slice(0, 5)
  })

  onMount(() => {
    bookmarklet = buildBookmarklet(window.location.origin)
    void fetchCaptureStatus().then((result) => {
      if (result.ok) serverStatus = result.status
      else statusFailed = true
    })
  })

  function handleSendersInput(event: Event) {
    const value = (event.currentTarget as HTMLTextAreaElement).value
    sendersText = value
    const list: string[] = []
    for (const line of value.split(/[\n,;]+/)) {
      const address = normalizeEmailAddress(line)
      if (address && !list.includes(address)) list.push(address)
    }
    draft.value.emailAllowedSenders = list.slice(0, CAPTURE_MAX_EMAIL_SENDERS)
  }

  async function copyBookmarklet() {
    try {
      await navigator.clipboard.writeText(bookmarklet)
      clipperHint = "copied"
    } catch {
      clipperHint = "drag"
    }
  }

  type Row = { label: string; state: "ready" | "missing" | "off" | "on" }
  const rows = $derived.by((): Row[] => {
    const s = serverStatus
    if (!s) return []
    const on = (value: boolean): Row["state"] => (value ? "ready" : "missing")
    return [
      { label: messages["capture.settings.status.storage"], state: on(s.storageConfigured) },
      { label: messages["capture.settings.status.ai"], state: on(s.aiConfigured) },
      { label: messages["capture.settings.status.privateAi"], state: s.privateAiAllowed ? "on" : "off" },
      {
        label: messages["capture.settings.status.transcription"],
        state: !s.voiceEnabled ? "off" : on(s.transcriptionConfigured),
      },
      { label: messages["capture.settings.status.telegram"], state: on(s.telegramConfigured) },
    ]
  })
</script>

<SettingsSection
  title={messages["settings.nav.capture"]}
  description={messages["settings.capture.desc"]}
  {messages}
  {draft}
  onSave={() =>
    void draft
      .save((capture) => onSave({ capture }))
      .then((saved) => {
        if (saved) sendersText = null
      })}
  onDiscard={() => {
    draft.reset()
    sendersText = null
  }}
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
  <p class="settings-inline-note">{messages["capture.settings.privacy"]}</p>

  <div class="settings-card" data-capture-status>
    <h3 class="settings-card__title">{messages["capture.settings.status.title"]}</h3>
    {#if statusFailed}
      <p class="capture-status__row">{messages["capture.settings.status.loadFailed"]}</p>
    {:else if rows.length === 0}
      <p class="capture-status__row capture-status__row--quiet">…</p>
    {:else}
      {#each rows as row (row.label)}
        <p class="capture-status__row">
          <span>{row.label}</span>
          <span class="capture-status__pill" data-state={row.state}>
            {messages[`capture.settings.status.${row.state}`]}
          </span>
        </p>
      {/each}
    {/if}
  </div>

  <div class="settings-card">
    <h3 class="settings-card__title">{messages["capture.settings.clipper.title"]}</h3>
    <div class="capture-block">
      <p>{messages["capture.settings.clipper.body"]}</p>
      <div class="capture-clipper">
        {#if bookmarklet}
          <!-- A bookmarklet is a javascript: link by definition; it is dragged, never followed here. -->
          <!-- svelte-ignore a11y_invalid_attribute -->
          <a
            class="capture-clipper__drag"
            href={bookmarklet}
            draggable="true"
            data-capture-bookmarklet
            onclick={(event) => {
              event.preventDefault()
              clipperHint = "drag"
            }}
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 4h12a1 1 0 0 1 1 1v15l-7-4-7 4V5a1 1 0 0 1 1-1z" /></svg>
            {messages["capture.settings.clipper.button"]}
          </a>
          <button type="button" class="settings-btn settings-btn--ghost" onclick={copyBookmarklet}>
            {messages["capture.settings.clipper.copy"]}
          </button>
        {/if}
      </div>
      {#if clipperHint}
        <p class="capture-block__hint" role="status">
          {clipperHint === "copied"
            ? messages["capture.settings.clipper.copied"]
            : messages["capture.settings.clipper.dragHint"]}
        </p>
      {/if}
    </div>
  </div>

  <div class="settings-card">
    <h3 class="settings-card__title">{messages["capture.settings.share.title"]}</h3>
    <div class="capture-block">
      <p>{messages["capture.settings.share.body"]}</p>
    </div>
  </div>

  <div class="settings-card">
    <h3 class="settings-card__title">{messages["capture.settings.email.title"]}</h3>
    <div class="capture-block">
      <p>{messages["capture.settings.email.body"]}</p>
      {#if serverStatus}
        <p class="capture-block__hint" data-email-state>
          <span class="capture-status__pill" data-state={serverStatus.emailConfigured ? "ready" : "missing"}>
            {serverStatus.emailConfigured
              ? messages["capture.settings.status.ready"]
              : messages["capture.settings.status.missing"]}
          </span>
          {!serverStatus.emailConfigured
            ? messages["capture.settings.email.notConfigured"]
            : draft.value.emailAllowedSenders.length > 0
              ? messages["capture.settings.email.ready"]
              : messages["capture.settings.email.noSenders"]}
        </p>
      {/if}
    </div>
    <SettingField
      label={messages["capture.settings.email.senders"]}
      hint={messages["capture.settings.email.sendersHint"]}
      for="capture-email-senders"
    >
      <textarea
        id="capture-email-senders"
        class="capture-senders"
        rows="3"
        value={sendersValue}
        oninput={handleSendersInput}
        spellcheck="false"
        autocapitalize="off"
        autocomplete="off"
        placeholder="me@example.com"
      ></textarea>
      {#if invalidSenders.length > 0}
        <p class="capture-senders__error" role="status">
          {fill(messages["capture.settings.email.invalid"], { list: invalidSenders.join(", ") })}
        </p>
      {/if}
    </SettingField>
  </div>
</SettingsSection>

<style>
  .capture-block {
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
    padding: 0.8rem 1rem;
    min-width: 0;
  }

  .capture-block p {
    margin: 0;
    font-size: 0.86rem;
    line-height: 1.55;
    color: var(--color-primary);
    text-wrap: pretty;
  }

  .capture-block .capture-block__hint {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.45rem;
    font-size: 0.82rem;
    color: var(--color-secondary);
  }

  .capture-clipper {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
    min-height: 40px;
  }

  .capture-clipper__drag {
    display: inline-flex;
    align-items: center;
    gap: 0.45rem;
    min-height: 40px;
    padding: 0 0.95rem;
    border: 1px dashed var(--color-tertiary);
    border-radius: 999px;
    background: var(--color-tertiary-soft);
    color: var(--color-primary);
    font-size: 0.88rem;
    font-weight: 700;
    text-decoration: none;
    cursor: grab;
    user-select: none;
  }

  .capture-clipper__drag:active {
    cursor: grabbing;
  }

  .capture-clipper__drag:focus-visible,
  .capture-senders:focus-visible {
    outline: 2px solid var(--color-tertiary);
    outline-offset: 2px;
  }

  .capture-status__row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    margin: 0;
    padding: 0.6rem 1rem;
    font-size: 0.86rem;
    color: var(--color-primary);
  }

  .capture-status__row--quiet {
    color: var(--color-secondary);
  }

  .capture-status__pill {
    flex: none;
    padding: 0.12rem 0.55rem;
    border-radius: 999px;
    font-size: 0.72rem;
    font-weight: 700;
    white-space: nowrap;
    background: var(--color-surface-hover);
    color: var(--color-secondary);
  }

  .capture-status__pill[data-state="ready"],
  .capture-status__pill[data-state="on"] {
    background: var(--color-accent-emerald-soft);
    color: var(--color-accent-emerald);
  }

  .capture-status__pill[data-state="missing"] {
    background: var(--color-accent-amber-soft);
    color: var(--color-accent-amber);
  }

  .capture-senders {
    width: 100%;
    max-width: 26rem;
    min-height: 5rem;
    padding: 0.55rem 0.65rem;
    border: 1px solid var(--color-border-strong);
    border-radius: var(--radius-md, 6px);
    background: var(--color-surface);
    color: var(--color-primary);
    font: inherit;
    /* 16px keeps iOS from zooming the page on focus. */
    font-size: 1rem;
    line-height: 1.5;
    resize: vertical;
    box-sizing: border-box;
  }

  .capture-senders__error {
    flex-basis: 100%;
    margin: 0;
    font-size: 0.8rem;
    font-weight: 600;
    color: var(--color-accent-rose);
  }
</style>
