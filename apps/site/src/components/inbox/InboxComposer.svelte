<!--
  The Inbox composer: type a line, record a voice note, or add a photo.
  Voice and photo say clearly when the server cannot take them.
-->
<script lang="ts">
  import { onDestroy } from "svelte"
  import type { Messages } from "../../lib/i18n"
  import {
    addInboxNote,
    type CaptureStatus,
    type InboxItemDto,
    uploadCapture,
  } from "../../lib/inbox/client"
  import { fill, formatDuration } from "../../lib/inbox/format"
  import InboxIcon from "./InboxIcon.svelte"

  interface Props {
    messages: Messages
    status: CaptureStatus | null
    onAdded(item: InboxItemDto, inInbox: boolean): void
    onNotify(message: string, tone?: "info" | "success" | "error"): void
  }

  const { messages, status, onAdded, onNotify }: Props = $props()

  const MAX_BYTES = 10 * 1024 * 1024
  const MAX_RECORDING_SECONDS = 300
  const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"]

  let text = $state("")
  let saving = $state(false)
  let uploading = $state<"voice" | "photo" | null>(null)
  let recording = $state(false)
  let seconds = $state(0)
  let hint = $state("")
  let fileInput = $state<HTMLInputElement | null>(null)

  let recorder: MediaRecorder | null = null
  let stream: MediaStream | null = null
  let chunks: Blob[] = []
  let timer: ReturnType<typeof setInterval> | null = null
  let discard = false

  const busy = $derived(saving || uploading !== null)
  const voiceShown = $derived(status?.voiceEnabled ?? false)
  const voiceWorks = $derived(
    Boolean(
      status &&
        (status.storageConfigured || (status.transcriptionConfigured && status.privateAiAllowed)),
    ),
  )
  const photoWorks = $derived(Boolean(status?.storageConfigured))

  async function submit(event?: SubmitEvent) {
    event?.preventDefault()
    const value = text.trim()
    if (!value || busy) return
    saving = true
    const result = await addInboxNote(value)
    saving = false
    if (!result.ok) {
      onNotify(messages["inbox.composer.failed"], "error")
      return
    }
    text = ""
    hint = ""
    onAdded(result.item, result.inInbox)
    onNotify(
      result.inInbox ? messages["inbox.composer.added"] : messages["inbox.composer.addedTimeline"],
      "success",
    )
  }

  function handleKeydown(event: KeyboardEvent) {
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
      event.preventDefault()
      void submit()
    }
  }

  function stopTracks() {
    if (timer) clearInterval(timer)
    timer = null
    for (const track of stream?.getTracks() ?? []) track.stop()
    stream = null
    recorder = null
    recording = false
  }

  function pickMimeType(): string {
    for (const type of ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg"]) {
      if (typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(type)) return type
    }
    return ""
  }

  async function startRecording() {
    if (busy || recording) return
    if (!voiceWorks) {
      hint = messages["inbox.composer.voiceUnavailable"]
      return
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      hint = messages["inbox.composer.micUnsupported"]
      return
    }
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    } catch {
      hint = messages["inbox.composer.micDenied"]
      return
    }
    hint = ""
    chunks = []
    discard = false
    const mimeType = pickMimeType()
    recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined)
    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) chunks.push(event.data)
    }
    recorder.onstop = () => {
      const type = recorder?.mimeType || mimeType || "audio/webm"
      const blob = new Blob(chunks, { type })
      const wasDiscarded = discard
      stopTracks()
      chunks = []
      if (!wasDiscarded && blob.size > 0) void sendVoice(blob)
    }
    recorder.start()
    recording = true
    seconds = 0
    timer = setInterval(() => {
      seconds += 1
      if (seconds >= MAX_RECORDING_SECONDS) stopRecording(false)
    }, 1000)
  }

  function stopRecording(shouldDiscard: boolean) {
    discard = shouldDiscard
    if (recorder && recorder.state !== "inactive") recorder.stop()
    else stopTracks()
  }

  async function sendVoice(blob: Blob) {
    if (blob.size > MAX_BYTES) {
      onNotify(messages["inbox.composer.tooLarge"], "error")
      return
    }
    uploading = "voice"
    const ext = blob.type.includes("mp4") ? "m4a" : blob.type.includes("ogg") ? "ogg" : "webm"
    const result = await uploadCapture("voice", blob, `voice.${ext}`, text)
    uploading = null
    if (!result.ok) {
      onNotify(
        result.code === "voice_unavailable"
          ? messages["inbox.composer.voiceUnavailable"]
          : messages["inbox.composer.failed"],
        "error",
      )
      return
    }
    text = ""
    onAdded(result.item, result.inInbox)
    onNotify(
      result.transcript === "done"
        ? messages["inbox.composer.voiceSaved"]
        : messages["inbox.composer.voiceSavedNoTranscript"],
      "success",
    )
  }

  function choosePhoto() {
    if (busy) return
    if (!photoWorks) {
      hint = messages["inbox.composer.photoUnavailable"]
      return
    }
    hint = ""
    fileInput?.click()
  }

  async function handlePhoto(event: Event) {
    const input = event.currentTarget as HTMLInputElement
    const file = input.files?.[0]
    input.value = ""
    if (!file) return
    if (!PHOTO_TYPES.includes(file.type)) {
      onNotify(messages["inbox.composer.badImage"], "error")
      return
    }
    if (file.size > MAX_BYTES) {
      onNotify(messages["inbox.composer.tooLarge"], "error")
      return
    }
    uploading = "photo"
    const result = await uploadCapture("photo", file, file.name || "photo.jpg", text)
    uploading = null
    if (!result.ok) {
      onNotify(
        result.code === "storage_not_configured"
          ? messages["inbox.composer.photoUnavailable"]
          : result.code === "too_large"
            ? messages["inbox.composer.tooLarge"]
            : result.status === 415
              ? messages["inbox.composer.badImage"]
              : messages["inbox.composer.failed"],
        "error",
      )
      return
    }
    text = ""
    onAdded(result.item, result.inInbox)
    onNotify(
      result.ocr === "done"
        ? messages["inbox.composer.photoSavedText"]
        : messages["inbox.composer.photoSaved"],
      "success",
    )
  }

  onDestroy(() => {
    discard = true
    if (recorder && recorder.state !== "inactive") recorder.stop()
    stopTracks()
  })
</script>

<form class="inbox-composer" aria-label={messages["inbox.composer.label"]} onsubmit={submit}>
  <textarea
    class="inbox-composer__input"
    bind:value={text}
    rows="2"
    maxlength="20000"
    placeholder={messages["inbox.composer.placeholder"]}
    aria-label={messages["inbox.composer.label"]}
    onkeydown={handleKeydown}
    disabled={saving}
  ></textarea>

  <div class="inbox-composer__bar">
    {#if recording}
      <span class="inbox-composer__recording" role="status" aria-live="polite">
        <span class="inbox-composer__dot" aria-hidden="true"></span>
        {fill(messages["inbox.composer.recording"], { time: formatDuration(seconds) })}
      </span>
      <button type="button" class="inbox-btn inbox-btn--primary" data-action="stop-recording" onclick={() => stopRecording(false)}>
        <InboxIcon name="stop" size={15} />
        {messages["inbox.composer.stop"]}
      </button>
      <button type="button" class="inbox-btn inbox-btn--ghost" onclick={() => stopRecording(true)}>
        {messages["inbox.composer.discard"]}
      </button>
    {:else}
      {#if voiceShown}
        <button
          type="button"
          class="inbox-composer__tool"
          data-action="record"
          data-unavailable={voiceWorks ? undefined : "true"}
          onclick={startRecording}
          disabled={busy}
          aria-label={messages["inbox.composer.record"]}
          title={messages["inbox.composer.record"]}
        >
          <InboxIcon name="voice" size={18} />
        </button>
      {/if}
      <button
        type="button"
        class="inbox-composer__tool"
        data-action="photo"
        data-unavailable={photoWorks ? undefined : "true"}
        onclick={choosePhoto}
        disabled={busy}
        aria-label={messages["inbox.composer.photo"]}
        title={messages["inbox.composer.photo"]}
      >
        <InboxIcon name="photo" size={18} />
      </button>
      <input
        bind:this={fileInput}
        class="inbox-composer__file"
        type="file"
        accept={PHOTO_TYPES.join(",")}
        tabindex="-1"
        aria-hidden="true"
        onchange={handlePhoto}
      />
      {#if uploading}
        <span class="inbox-composer__status" role="status" aria-live="polite">
          {messages["inbox.composer.uploading"]}
        </span>
      {/if}
      <button type="submit" class="inbox-btn inbox-btn--primary inbox-composer__submit" disabled={busy || !text.trim()}>
        {saving ? messages["inbox.composer.saving"] : messages["inbox.composer.save"]}
      </button>
    {/if}
  </div>

  {#if hint}
    <p class="inbox-composer__hint" role="status">{hint}</p>
  {/if}
</form>

<style>
  .inbox-composer {
    display: flex;
    flex-direction: column;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg, 10px);
    background: var(--color-surface);
    transition:
      border-color 140ms ease,
      box-shadow 140ms ease;
  }

  .inbox-composer:focus-within {
    border-color: color-mix(in oklab, var(--color-tertiary) 55%, var(--color-border-strong));
    box-shadow: 0 0 0 3px color-mix(in oklab, var(--color-tertiary) 14%, transparent);
  }

  .inbox-composer__input {
    display: block;
    width: 100%;
    min-height: 3.4rem;
    max-height: 14rem;
    padding: 0.8rem 1rem 0.3rem;
    border: 0;
    border-radius: var(--radius-lg, 10px) var(--radius-lg, 10px) 0 0;
    background: transparent;
    color: var(--color-primary);
    font: inherit;
    /* 16px keeps iOS from zooming the page on focus. */
    font-size: 1rem;
    line-height: 1.5;
    resize: vertical;
    box-sizing: border-box;
    field-sizing: content;
  }

  .inbox-composer__input:focus {
    outline: none;
  }

  .inbox-composer__input::placeholder {
    color: var(--color-secondary);
    opacity: 0.85;
  }

  .inbox-composer__bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.35rem;
    padding: 0.35rem 0.5rem 0.5rem;
  }

  .inbox-composer__tool {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 40px;
    height: 40px;
    padding: 0;
    border: 0;
    border-radius: var(--radius-md, 6px);
    background: transparent;
    color: var(--color-secondary);
    cursor: pointer;
    transition:
      background-color 140ms ease,
      color 140ms ease;
  }

  .inbox-composer__tool:hover:not(:disabled) {
    background: var(--color-surface-hover);
    color: var(--color-primary);
  }

  .inbox-composer__tool[data-unavailable="true"] {
    opacity: 0.45;
  }

  .inbox-composer__tool:disabled {
    cursor: default;
    opacity: 0.4;
  }

  .inbox-composer__tool:focus-visible {
    outline: 2px solid var(--color-tertiary);
    outline-offset: 1px;
  }

  .inbox-composer__file {
    position: absolute;
    width: 1px;
    height: 1px;
    opacity: 0;
    pointer-events: none;
  }

  .inbox-composer__status {
    font-size: 0.82rem;
    color: var(--color-secondary);
  }

  .inbox-composer__submit {
    margin-left: auto;
  }

  .inbox-composer__recording {
    display: inline-flex;
    align-items: center;
    gap: 0.45rem;
    margin: 0 auto 0 0.4rem;
    font-size: 0.88rem;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    color: var(--color-primary);
  }

  .inbox-composer__dot {
    width: 0.6rem;
    height: 0.6rem;
    border-radius: 50%;
    background: var(--color-accent-rose);
    animation: inbox-rec 1.2s ease-in-out infinite;
  }

  @keyframes inbox-rec {
    50% {
      opacity: 0.25;
    }
  }

  .inbox-composer__hint {
    margin: 0;
    padding: 0.55rem 1rem 0.7rem;
    border-top: 1px solid var(--color-border);
    font-size: 0.82rem;
    line-height: 1.5;
    color: var(--color-secondary);
  }

  @media (prefers-reduced-motion: reduce) {
    .inbox-composer,
    .inbox-composer__tool {
      transition: none;
    }

    .inbox-composer__dot {
      animation: none;
    }
  }
</style>
