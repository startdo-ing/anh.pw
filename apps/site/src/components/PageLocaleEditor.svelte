<script lang="ts">
  import { tick, untrack } from "svelte"
  import type { Attachment } from "svelte/attachments"
  import type { Locale } from "../lib/i18n/locale"
  import { MarkdownEditor } from "@startdoing/markdown-editor"
  import {
    createSitePreviewRenderer,
    editorAttachmentAdapter,
    fullEditorSanitizer,
    notifyEditorNotice,
  } from "../lib/markdown/client"
  import { FULL_EDITOR_FEATURES, SITE_EMBED_PROVIDERS } from "../lib/markdown/config"

  export type PageLocaleFields = {
    title: string
    eyebrow: string
    lede: string
    body: string
  }

  interface Props {
    pageKey: string
    action: string
    initialLocale: Locale
    locales: Locale[]
    localeLabels: Record<string, string>
    pagesByLocale: Record<string, PageLocaleFields>
  }

  const { pageKey, action, initialLocale, locales, localeLabels, pagesByLocale }: Props = $props()

  // Seed drafts once from SSR props (not reactive mirrors).
  // $state.snapshot unwraps Svelte proxies — structuredClone cannot clone them.
  let drafts = $state(
    untrack(() => $state.snapshot(pagesByLocale) as Record<string, PageLocaleFields>),
  )
  const originals = untrack(
    () => $state.snapshot(pagesByLocale) as Record<string, PageLocaleFields>,
  )
  let activeLocale = $state<Locale>(untrack(() => initialLocale))
  const pagePreviewRenderer = createSitePreviewRenderer({ locale: () => activeLocale })
  let allowingUnload = false
  let titleInput: HTMLInputElement | null = null

  const bindTitleInput: Attachment<HTMLInputElement> = (node) => {
    titleInput = node
    return () => {
      if (titleInput === node) titleInput = null
    }
  }

  function isLocaleModified(locale: string): boolean {
    const original = originals[locale]
    const draft = drafts[locale]
    if (!original || !draft) return false
    return (
      draft.title !== original.title ||
      draft.eyebrow !== original.eyebrow ||
      draft.lede !== original.lede ||
      draft.body !== original.body
    )
  }

  const anyModified = $derived(locales.some((locale) => isLocaleModified(locale)))
  const activeDraft = $derived(drafts[activeLocale])

  async function switchLocale(locale: Locale, opts: { focus?: boolean } = {}) {
    if (!drafts[locale]) return
    if (locale !== activeLocale) {
      activeLocale = locale

      const url = new URL(window.location.href)
      url.searchParams.set("locale", locale)
      history.replaceState(null, "", `${url.pathname}?${url.searchParams.toString()}`)
    }

    if (opts.focus) {
      await tick()
      titleInput?.focus()
    }
  }

  async function onSubmit(event: SubmitEvent) {
    for (const locale of locales) {
      const draft = drafts[locale]
      if (!draft || draft.title.trim()) continue
      event.preventDefault()
      await switchLocale(locale, { focus: true })
      titleInput?.reportValidity()
      return
    }
    allowingUnload = true
  }

  function onBeforeUnload(event: BeforeUnloadEvent) {
    if (allowingUnload || !anyModified) return
    event.preventDefault()
    event.returnValue = ""
  }
</script>

<svelte:window onbeforeunload={onBeforeUnload} />

<form class="composer" method="post" {action} onsubmit={onSubmit}>
  <input type="hidden" name="activeLocale" value={activeLocale} />

  <div class="tabs tabs--panels" role="tablist" aria-label="Locales">
    {#each locales as locale (locale)}
      {@const modified = isLocaleModified(locale)}
      {@const label = localeLabels[locale] ?? locale}
      <button
        type="button"
        role="tab"
        id={`tab-${locale}`}
        data-locale={locale}
        data-active={activeLocale === locale ? "true" : undefined}
        data-modified={modified ? "true" : undefined}
        aria-selected={activeLocale === locale}
        aria-controls="locale-panel"
        aria-label={modified ? `${label} (modified)` : label}
        onclick={() => {
          if (locale === activeLocale) return
          void switchLocale(locale, { focus: true })
        }}
      >
        <span>{label}</span>
        <span class="tabs__dot" hidden={!modified} aria-hidden={!modified}></span>
      </button>
    {/each}
  </div>

  <div class="composer__grid">
    <div class="composer__main">
      {#if activeDraft}
        <div id="locale-panel" role="tabpanel" aria-labelledby={`tab-${activeLocale}`}>
          {#key activeLocale}
            <div class="form-row">
              <label for={`title-${activeLocale}`}>Title *</label>
              <input
                type="text"
                id={`title-${activeLocale}`}
                name={`title[${activeLocale}]`}
                {@attach bindTitleInput}
                bind:value={activeDraft.title}
                required
              />
            </div>

            <div class="form-row">
              <label for={`eyebrow-${activeLocale}`}>Eyebrow</label>
              <input
                type="text"
                id={`eyebrow-${activeLocale}`}
                name={`eyebrow[${activeLocale}]`}
                bind:value={activeDraft.eyebrow}
              />
            </div>

            <div class="form-row">
              <label for={`lede-${activeLocale}`}>Lede</label>
              <textarea
                id={`lede-${activeLocale}`}
                name={`lede[${activeLocale}]`}
                style="min-height:80px;"
                bind:value={activeDraft.lede}
              ></textarea>
            </div>

            <div class="form-row">
              <MarkdownEditor
                bind:value={activeDraft.body}
                name={`body[${activeLocale}]`}
                label="Body (Markdown)"
                minHeight="360px"
                features={FULL_EDITOR_FEATURES}
                adapter={editorAttachmentAdapter}
                render={pagePreviewRenderer}
                sanitize={fullEditorSanitizer}
                embedProviders={SITE_EMBED_PROVIDERS}
                onNotice={notifyEditorNotice}
              />
            </div>
          {/key}
        </div>
      {/if}

      {#each locales as locale (locale)}
        {#if locale !== activeLocale && drafts[locale]}
          <input type="hidden" name={`title[${locale}]`} value={drafts[locale].title} />
          <input type="hidden" name={`eyebrow[${locale}]`} value={drafts[locale].eyebrow} />
          <input type="hidden" name={`lede[${locale}]`} value={drafts[locale].lede} />
          <input type="hidden" name={`body[${locale}]`} value={drafts[locale].body} />
        {/if}
      {/each}
    </div>

    <div class="composer__meta">
      <div class="form-row">
        <div class="composer__sidebar-label">Page</div>
        <p class="meta" style="margin:0;">
          <code>/{pageKey}</code> · {localeLabels[activeLocale] ?? activeLocale}
        </p>
      </div>
      <div class="form-row">
        <div class="composer__sidebar-label">Public URL</div>
        <p class="meta" style="margin:0;">
          <a href={`/${pageKey}`} target="_blank">/{pageKey}</a>
        </p>
      </div>
      <div class="row-actions" style="margin-top:var(--spacing-md);">
        <button type="submit" class="btn">Save</button>
      </div>
    </div>
  </div>
</form>

<style>
  .composer {
    display: flex;
    flex-direction: column;
    gap: var(--spacing-md);
  }

  .composer__grid {
    display: grid;
    grid-template-columns: 1fr 280px;
    gap: var(--spacing-lg);
    align-items: start;
  }

  .composer__main {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
  }

  .composer__meta {
    background: var(--color-surface);
    border-radius: var(--radius-lg);
    padding: var(--spacing-md);
    border: 1px solid var(--color-border);
    display: flex;
    flex-direction: column;
    gap: 4px;
    position: sticky;
    top: calc(56px + var(--spacing-md));
  }

  .composer__sidebar-label {
    font-size: var(--font-size-label, 0.75rem);
    color: var(--color-secondary);
    text-transform: uppercase;
    letter-spacing: var(--letter-spacing-label, 0.04em);
    font-weight: 500;
    margin-bottom: 4px;
  }

  @media (max-width: 768px) {
    .composer__grid {
      grid-template-columns: 1fr;
    }

    .composer__meta {
      position: static;
    }
  }
</style>
