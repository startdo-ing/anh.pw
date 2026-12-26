<!--
  The capture page: shows exactly what will be saved (link card, selected text),
  takes one optional line from the owner, and saves to the Inbox. Opened by the
  share sheet, by the bookmarklet popup, or by hand.
-->
<script lang="ts">
  import { onMount, tick } from "svelte"
  import type { CaptureInput } from "../../lib/capture/compose"
  import type { CapturePageMessages } from "../../lib/capture/pageMessages"
  import { hostOfUrl } from "../../lib/inbox/model"

  interface Props {
    initial: CaptureInput
    inboxEnabled: boolean
    messages: CapturePageMessages
  }

  const { initial, inboxEnabled, messages }: Props = $props()

  type Meta = { title: string; description: string; image: string | null }

  // The capture is fixed for the life of the page; only the added line changes.
  // svelte-ignore state_referenced_locally
  const capture = initial
  let note = $state(capture.note)
  let meta = $state.raw<Meta | null>(null)
  let fetchState = $state<"idle" | "loading" | "done" | "failed">("idle")
  let linkCard = $state<HTMLElement | null>(null)
  let saveState = $state<"idle" | "saving" | "saved" | "error">("idle")
  let savedInInbox = $state(true)
  let isPopup = $state(false)
  let closeFailed = $state(false)

  const hasCapture = $derived(Boolean(capture.title || capture.url || capture.text))
  const title = $derived(capture.title || meta?.title || capture.url || "")
  const host = $derived(capture.url ? hostOfUrl(capture.url) : "")
  const canSave = $derived(saveState !== "saving" && (hasCapture || note.trim().length > 0))

  async function post<T>(url: string, body: unknown): Promise<T | null> {
    try {
      const response = await fetch(url, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(body),
      })
      const data = (await response.json().catch(() => null)) as (T & { ok?: boolean }) | null
      return response.ok && data?.ok ? data : null
    } catch {
      return null
    }
  }

  onMount(() => {
    // The bookmarklet opens this page in a popup (`via=clipper`); a shared page opens in the app
    // window. `window.opener` and `window.name` cannot tell: the site's COOP header clears both.
    isPopup = capture.via === "clipper"
    // The address holds what is being captured: take it out of the bar and the history entry.
    try {
      history.replaceState(history.state, "", window.location.pathname)
    } catch {
      // Not allowed in some embedded contexts; nothing depends on it.
    }
  })

  /**
   * Only ever from the button: any page can link here with any `url`, so opening
   * this page must not make the server fetch that address and store its picture.
   */
  async function loadPreview() {
    if (!capture.url || fetchState === "loading") return
    fetchState = "loading"
    meta = await post<Meta>("/api/notes/capture/unfurl", { url: capture.url })
    fetchState = meta ? "done" : "failed"
    if (!meta) return
    // The button that had the focus is gone: hand it to what it loaded.
    await tick()
    if (document.activeElement === document.body) linkCard?.focus()
  }

  async function save(event?: SubmitEvent) {
    event?.preventDefault()
    if (!canSave) return
    saveState = "saving"
    const result = await post<{ inInbox: boolean }>("/api/notes/capture", {
      title: capture.title,
      url: capture.url ?? "",
      text: capture.text,
      note,
      via: capture.via,
      meta: meta ?? undefined,
    })
    if (!result) {
      saveState = "error"
      return
    }
    savedInInbox = result.inInbox
    saveState = "saved"
    if (isPopup) setTimeout(closeWindow, 1100)
  }

  function closeWindow() {
    window.close()
    // A window the script did not open stays: offer a way out instead.
    setTimeout(() => {
      closeFailed = true
    }, 250)
  }

  function cancel() {
    if (isPopup) {
      closeWindow()
      return
    }
    if (history.length > 1) history.back()
    else window.location.assign("/notes")
  }

  function handleKeydown(event: KeyboardEvent) {
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
      event.preventDefault()
      void save()
    } else if (event.key === "Escape" && saveState !== "saving") {
      event.preventDefault()
      cancel()
    }
  }
</script>

<svelte:window onkeydown={handleKeydown} />

<main class="capture" data-popup={isPopup ? "true" : undefined}>
  {#if saveState === "saved"}
    <section class="capture__card capture__card--done" role="status" aria-live="polite" data-capture-saved>
      <span class="capture__check" aria-hidden="true">
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5" /></svg>
      </span>
      <h1>{messages["capture.saved.title"]}</h1>
      <p>{savedInInbox ? messages["capture.saved.body"] : messages["capture.saved.bodyTimeline"]}</p>
      {#if isPopup && !closeFailed}
        <p class="capture__quiet">{messages["capture.saved.closing"]}</p>
      {/if}
      <div class="capture__actions capture__actions--center">
        {#if savedInInbox}
          <a class="capture-btn capture-btn--primary" href="/notes?view=inbox" target={isPopup ? "_blank" : undefined} rel={isPopup ? "noopener" : undefined}>
            {messages["capture.saved.openInbox"]}
          </a>
        {:else}
          <a class="capture-btn capture-btn--primary" href="/notes">{messages["capture.back"]}</a>
        {/if}
        {#if isPopup}
          <button type="button" class="capture-btn" onclick={closeWindow}>{messages["capture.saved.close"]}</button>
        {/if}
      </div>
    </section>
  {:else}
    <form class="capture__card" onsubmit={save} aria-labelledby="capture-title">
      <header class="capture__head">
        <h1 id="capture-title">{messages["capture.title"]}</h1>
        <p>{inboxEnabled ? messages["capture.subtitle"] : messages["capture.subtitleTimeline"]}</p>
      </header>

      {#if hasCapture}
        <section class="capture__preview" aria-label={messages["capture.preview"]}>
          <p class="capture__label">{messages["capture.preview"]}</p>
          {#if capture.url}
            <div class="capture__link" data-capture-link bind:this={linkCard} tabindex="-1">
              {#if meta?.image}
                <img src={meta.image} alt="" referrerpolicy="no-referrer" />
              {/if}
              <div class="capture__link-text">
                <span class="capture__link-title">{title}</span>
                {#if meta?.description}<span class="capture__link-desc">{meta.description}</span>{/if}
                <span class="capture__link-host">{host}</span>
              </div>
            </div>
            {#if fetchState === "failed"}
              <p class="capture__quiet" role="status">{messages["capture.fetchFailed"]}</p>
            {/if}
            {#if fetchState !== "done"}
              <button
                type="button"
                class="capture-btn capture__preview-btn"
                onclick={loadPreview}
                aria-disabled={fetchState === "loading"}
                data-action="preview"
              >
                {fetchState === "loading" ? messages["capture.fetching"] : messages["capture.getPreview"]}
              </button>
            {/if}
          {:else if capture.title}
            <p class="capture__plain-title">{capture.title}</p>
          {/if}
          {#if capture.text}
            <blockquote class="capture__quote" aria-label={messages["capture.selection"]}>{capture.text}</blockquote>
          {/if}
        </section>
      {:else}
        <section class="capture__empty">
          <h2>{messages["capture.empty.title"]}</h2>
          <p>{messages["capture.empty.body"]}</p>
          <a href="/notes/settings?section=capture">{messages["capture.empty.setup"]}</a>
        </section>
      {/if}

      <label class="capture__field">
        <span class="capture__label">{messages["capture.field.note"]}</span>
        <!-- svelte-ignore a11y_autofocus -->
        <textarea
          bind:value={note}
          rows="3"
          maxlength="2000"
          placeholder={messages["capture.field.notePlaceholder"]}
          autofocus
        ></textarea>
      </label>

      {#if saveState === "error"}
        <p class="capture__error" role="alert">{messages["capture.failed"]}</p>
      {/if}

      <div class="capture__actions">
        <button type="submit" class="capture-btn capture-btn--primary" disabled={!canSave} data-action="save">
          {saveState === "saving"
            ? messages["capture.saving"]
            : inboxEnabled
              ? messages["capture.save"]
              : messages["capture.saveTimeline"]}
        </button>
        <button type="button" class="capture-btn capture-btn--ghost" onclick={cancel} disabled={saveState === "saving"}>
          {messages["capture.cancel"]}
        </button>
      </div>
    </form>
  {/if}
</main>

<style>
  .capture {
    min-height: 100dvh;
    display: flex;
    align-items: flex-start;
    justify-content: center;
    padding: clamp(0.75rem, 6vh, 4rem) 0.75rem 2rem;
    box-sizing: border-box;
    font-family: var(--font-family-sans, system-ui, sans-serif);
    color: var(--color-primary);
  }

  .capture[data-popup="true"] {
    padding-top: 0.75rem;
  }

  .capture__card {
    width: 100%;
    max-width: 32rem;
    display: flex;
    flex-direction: column;
    gap: 1rem;
    padding: 1.25rem;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg, 10px);
    background: var(--color-surface);
    box-shadow: var(--shadow-card);
    box-sizing: border-box;
  }

  .capture__card--done {
    align-items: center;
    padding: 2.25rem 1.25rem;
    text-align: center;
    gap: 0.5rem;
  }

  .capture__check {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 3.2rem;
    height: 3.2rem;
    margin-bottom: 0.4rem;
    border-radius: 50%;
    background: var(--color-accent-emerald-soft);
    color: var(--color-accent-emerald);
    animation: capture-pop 260ms cubic-bezier(0.2, 0.9, 0.3, 1.2);
  }

  @keyframes capture-pop {
    from {
      opacity: 0;
      transform: scale(0.7);
    }
  }

  .capture h1 {
    margin: 0;
    font-size: 1.25rem;
    font-weight: 700;
    line-height: 1.25;
  }

  .capture__head p,
  .capture__card--done p {
    margin: 0.3rem 0 0;
    font-size: 0.9rem;
    line-height: 1.5;
    color: var(--color-secondary);
  }

  .capture__field {
    text-transform: none;
    letter-spacing: normal;
  }

  .capture__label {
    display: block;
    margin: 0 0 0.4rem;
    font-size: 0.72rem;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--color-secondary);
  }

  .capture__preview {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    min-width: 0;
  }

  .capture__preview .capture__label {
    margin-bottom: 0;
  }

  .capture__link {
    display: flex;
    gap: 0.75rem;
    min-width: 0;
    padding: 0.65rem;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md, 6px);
    background: var(--color-surface-subtle);
  }

  .capture__link:focus {
    outline: none;
  }

  .capture__preview-btn {
    align-self: flex-start;
  }

  .capture__link img {
    flex: none;
    width: 5rem;
    height: 3.8rem;
    border-radius: var(--radius-sm, 4px);
    object-fit: cover;
    background: var(--color-surface-hover);
  }

  .capture__link-text {
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 0.15rem;
    min-width: 0;
  }

  .capture__link-title,
  .capture__plain-title {
    margin: 0;
    font-size: 0.95rem;
    font-weight: 650;
    line-height: 1.35;
    overflow-wrap: anywhere;
    display: -webkit-box;
    -webkit-line-clamp: 3;
    line-clamp: 3;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }

  .capture__link-desc {
    font-size: 0.82rem;
    line-height: 1.45;
    color: var(--color-secondary);
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }

  .capture__link-host {
    font-size: 0.78rem;
    color: var(--color-secondary);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .capture__quote {
    margin: 0;
    max-height: 9.5rem;
    padding: 0.6rem 0.8rem;
    overflow-y: auto;
    border-radius: var(--radius-md, 6px);
    background: var(--color-surface-hover);
    font-size: 0.88rem;
    line-height: 1.55;
    color: var(--color-primary);
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }

  .capture__quiet {
    margin: 0;
    font-size: 0.8rem;
    color: var(--color-secondary);
  }

  .capture__empty {
    padding: 1rem;
    border: 1px dashed var(--color-border-strong);
    border-radius: var(--radius-md, 6px);
  }

  .capture__empty h2 {
    margin: 0 0 0.3rem;
    font-size: 0.98rem;
    font-weight: 700;
  }

  .capture__empty p {
    margin: 0 0 0.5rem;
    font-size: 0.88rem;
    line-height: 1.5;
    color: var(--color-secondary);
  }

  .capture__empty a {
    display: inline-flex;
    align-items: center;
    min-height: 40px;
    color: var(--color-tertiary);
    font-size: 0.88rem;
    font-weight: 600;
  }

  .capture__field {
    display: block;
    min-width: 0;
  }

  .capture__field textarea {
    display: block;
    width: 100%;
    min-height: 5rem;
    padding: 0.65rem 0.75rem;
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

  .capture__field textarea:focus-visible,
  .capture-btn:focus-visible,
  .capture__empty a:focus-visible {
    outline: 2px solid var(--color-tertiary);
    outline-offset: 2px;
  }

  .capture__error {
    margin: 0;
    font-size: 0.86rem;
    font-weight: 600;
    color: var(--color-accent-rose);
  }

  .capture__actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
  }

  .capture__actions--center {
    justify-content: center;
    margin-top: 0.8rem;
  }

  .capture-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-height: 44px;
    padding: 0 1.1rem;
    border: 1px solid var(--color-border-strong);
    border-radius: var(--radius-md, 6px);
    background: var(--color-surface);
    color: var(--color-primary);
    font: inherit;
    font-size: 0.92rem;
    font-weight: 600;
    text-decoration: none;
    cursor: pointer;
    transition:
      background-color 140ms ease,
      transform 100ms ease;
  }

  .capture-btn:hover:not(:disabled) {
    background: var(--color-surface-hover);
  }

  .capture-btn:active:not(:disabled) {
    transform: scale(0.97);
  }

  .capture-btn:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  .capture-btn--primary {
    border-color: var(--color-tertiary);
    background: var(--color-tertiary);
    color: #fff;
  }

  .capture-btn--primary:hover:not(:disabled) {
    border-color: var(--color-tertiary-hover);
    background: var(--color-tertiary-hover);
  }

  .capture-btn--ghost {
    border-color: transparent;
    background: transparent;
    color: var(--color-secondary);
  }

  @media (max-width: 479px) {
    .capture__actions:not(.capture__actions--center) .capture-btn--primary {
      flex: 1;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .capture-btn {
      transition: none;
    }

    .capture__check {
      animation: none;
    }
  }
</style>
