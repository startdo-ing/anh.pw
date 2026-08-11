<script lang="ts">
  /**
   * Carta-backed Markdown composer for dash forms.
   *
   * Usage:
   *   <MarkdownEditor name="body" bind:value={body} label="Body" required />
   *
   * Parent can `bind:value` to read/write markdown, or `bind:this` and call
   * `appendMarkdown(md)` to insert at the end. Also listens for media-picker
   * `window` messages (`anh-pw:media-pick`) and appends markdown automatically.
   *
   * Chrome follows Carta’s GitHub example (tabs + toolbar), adapted to site tokens:
   * https://github.com/BearToCode/carta/blob/master/docs/src/lib/examples/GitHubExample.svelte
   */
  import { onMount } from "svelte"
  import { Carta, MarkdownEditor as CartaMarkdownEditor } from "carta-md"
  import { attachment } from "@cartamd/plugin-attachment"
  import { code } from "@cartamd/plugin-code"
  import { emoji } from "@cartamd/plugin-emoji"
  import { slash } from "@cartamd/plugin-slash"
  import DOMPurify from "isomorphic-dompurify"
  import { hasArmedMediaPicker, isMediaPickPayload, markdownForMedia } from "../lib/media/picker"

  import "carta-md/default.css"
  import "@cartamd/plugin-attachment/default.css"
  import "@cartamd/plugin-code/default.css"
  import "@cartamd/plugin-emoji/default.css"
  import "@cartamd/plugin-slash/default.css"

  interface Props {
    name?: string
    value?: string
    placeholder?: string
    minHeight?: string
    label?: string
    required?: boolean
    /** When false, ignore media-library pick postMessages (e.g. gallery caption). */
    listenForMediaPick?: boolean
    /** When false, omit the attachment plugin (paperclip / drag-drop upload). */
    enableAttachment?: boolean
  }

  let {
    name = "body",
    value = $bindable(""),
    placeholder,
    minHeight = "280px",
    label,
    required = false,
    listenForMediaPick = true,
    enableAttachment = true,
  }: Props = $props()

  let carta = $state.raw<Carta | null>(null)
  const fieldId = $props.id()

  /** Append markdown at the end of the current value (with a separating newline). */
  export function appendMarkdown(md: string) {
    const trimmed = md.trim()
    if (!trimmed) return
    const pad = value.length > 0 && !value.endsWith("\n") ? "\n" : ""
    value = `${value}${pad}${trimmed}\n`
  }

  function onMediaPickMessage(event: MessageEvent) {
    if (!listenForMediaPick) return
    // Cover/gallery claimed this pick — don't also insert into the body.
    if (hasArmedMediaPicker()) return
    if (event.origin !== window.location.origin) return
    if (!isMediaPickPayload(event.data)) return
    appendMarkdown(markdownForMedia(event.data.filename, event.data.url, event.data.mime))
  }

  onMount(() => {
    const extensions = [
      ...(enableAttachment
        ? [
            attachment({
              supportedMimeTypes: [
                "image/png",
                "image/jpeg",
                "image/gif",
                "image/svg+xml",
                "image/webp",
                "image/avif",
                "video/mp4",
                "video/webm",
                "video/quicktime",
                "application/pdf",
              ],
              upload: async (file) => {
                const fd = new FormData()
                fd.append("file", file)
                const res = await fetch("/api/dash/media/upload.json", {
                  method: "POST",
                  body: fd,
                })
                const data = await res.json()
                if (!data.ok || !data.url) return null
                return data.url as string
              },
            }),
          ]
        : []),
      emoji(),
      slash(),
      code(),
    ]

    carta = new Carta({
      sanitizer: (html) => DOMPurify.sanitize(html),
      extensions,
    })
  })
</script>

<svelte:window onmessage={onMediaPickMessage} />

<div class="markdown-editor" style:--editor-min-height={minHeight}>
  {#if label}
    <label class="markdown-editor__label" for={fieldId}>{label}</label>
  {/if}

  <!-- Native form POST + progressive enhancement -->
  <input type="hidden" {name} {value} {required} id={fieldId} />

  {#if carta}
    <CartaMarkdownEditor
      {carta}
      bind:value
      {placeholder}
      theme="github"
      mode="tabs"
      userLabels={{ writeTab: "Write", previewTab: "Preview" }}
    />
  {:else}
    <div class="markdown-editor__fallback" aria-busy="true">
      <textarea
        class="markdown-editor__fallback-input"
        {placeholder}
        {required}
        bind:value
        rows={12}
      ></textarea>
    </div>
  {/if}
</div>

<style>
  .markdown-editor {
    display: flex;
    flex-direction: column;
    gap: var(--spacing-xs, 0.35rem);
  }

  .markdown-editor__label {
    font-size: var(--font-size-label, 0.75rem);
    color: var(--color-secondary, #706a60);
    text-transform: uppercase;
    letter-spacing: var(--letter-spacing-label, 0.04em);
    font-weight: 500;
  }

  .markdown-editor__fallback-input {
    width: 100%;
    min-height: var(--editor-min-height, 280px);
    padding: var(--spacing-md, 0.75rem);
    font: inherit;
    line-height: 1.6;
    color: var(--color-primary);
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
    resize: vertical;
  }

  .markdown-editor__fallback-input::placeholder {
    color: color-mix(in srgb, var(--color-secondary) 75%, transparent);
    opacity: 1;
  }

  /*
   * GitHub-example chrome (tabs + toolbar), adapted to site tokens.
   * Structure mirrors docs/src/lib/styles/github.scss from Carta.
   */
  .markdown-editor :global(.carta-theme__github) {
    --carta-bg: var(--color-surface);
    --carta-bg-toolbar: color-mix(in srgb, var(--color-secondary) 8%, var(--color-surface));
    --carta-border: var(--color-border);
    --carta-accent: var(--color-tertiary, #b55c4d);
    --carta-text: var(--color-primary);
    --carta-muted: var(--color-secondary);
    --selection-color: color-mix(in srgb, var(--color-tertiary, #b55c4d) 28%, transparent);
    --focus-outline: var(--carta-accent);
    --hover-color: color-mix(in srgb, var(--color-secondary) 12%, transparent);
    --caret-color: var(--carta-text);
    --text-color: var(--carta-text);
  }

  .markdown-editor :global(.carta-theme__github.carta-editor) {
    background: var(--carta-bg);
    color: var(--carta-text);
    border: 1px solid var(--carta-border);
    border-radius: var(--radius-md);
    min-height: var(--editor-min-height, 280px);
  }

  .markdown-editor :global(.carta-theme__github.carta-editor:focus-within) {
    outline: 2px solid var(--carta-accent);
    outline-offset: 1px;
  }

  .markdown-editor :global(.carta-theme__github .carta-wrapper) {
    padding: 1rem;
    flex-grow: 1;
  }

  .markdown-editor :global(.carta-font-code) {
    font-family:
      ui-monospace,
      SFMono-Regular,
      "SF Mono",
      Menlo,
      Consolas,
      "Liberation Mono",
      monospace;
    font-size: 0.95rem;
    line-height: 1.55;
    letter-spacing: normal;
    color: var(--carta-text);
    caret-color: var(--carta-text);
  }

  /* ── Toolbar shell ── */
  .markdown-editor :global(.carta-theme__github .carta-toolbar) {
    height: 2.5rem;
    padding: 0;
    background: var(--carta-bg-toolbar);
    border-bottom: none;
    border-top-left-radius: var(--radius-md);
    border-top-right-radius: var(--radius-md);
    color: var(--carta-text);
  }

  .markdown-editor :global(.carta-theme__github .carta-toolbar-left button),
  .markdown-editor :global(.carta-theme__github .carta-toolbar-right),
  .markdown-editor :global(.carta-theme__github .carta-filler) {
    border-bottom: 1px solid var(--carta-border);
  }

  /* ── Write / Preview tabs ── */
  .markdown-editor :global(.carta-theme__github .carta-toolbar-left) {
    display: flex;
    align-items: stretch;
    height: 100%;
    gap: 0;
  }

  .markdown-editor :global(.carta-theme__github .carta-toolbar-left > *:first-child) {
    border-top-left-radius: var(--radius-md);
  }

  .markdown-editor :global(.carta-theme__github .carta-toolbar-left > *) {
    padding-left: 1rem;
    padding-right: 1rem;
    font-size: 0.95rem;
  }

  .markdown-editor :global(.carta-theme__github .carta-toolbar-left button) {
    height: 100%;
    margin-right: 0;
    padding-bottom: 0;
    border: none;
    border-bottom: 1px solid var(--carta-border);
    border-radius: 0;
    background: transparent;
    color: var(--carta-muted);
    font-weight: 500;
    cursor: pointer;
  }

  .markdown-editor :global(.carta-theme__github .carta-toolbar-left button:hover) {
    color: var(--carta-text);
  }

  .markdown-editor :global(.carta-theme__github .carta-toolbar-left button.carta-active) {
    background: var(--carta-bg);
    color: var(--carta-text);
    font-weight: 600;
    border-right: 1px solid var(--carta-border);
    border-bottom: 1px solid var(--carta-bg);
  }

  .markdown-editor
    :global(.carta-theme__github .carta-toolbar-left button.carta-active:not(:first-child)) {
    border-left: 1px solid var(--carta-border);
  }

  /* ── Icon toolbar ── */
  .markdown-editor :global(.carta-theme__github .carta-toolbar-right) {
    padding-right: 12px;
  }

  .markdown-editor :global(.carta-theme__github .carta-icon) {
    width: 2rem;
    height: 2rem;
    margin-left: 2px;
    border: 0;
    border-radius: var(--radius-sm);
    background: transparent;
    color: var(--carta-muted);
  }

  .markdown-editor :global(.carta-theme__github .carta-icon:hover) {
    color: var(--carta-text);
    background: var(--hover-color);
  }

  .markdown-editor :global(.carta-theme__github .carta-icons-menu) {
    padding: 8px;
    border: 1px solid var(--carta-border);
    border-radius: var(--radius-md);
    min-width: 180px;
    background: var(--carta-bg);
  }

  .markdown-editor :global(.carta-theme__github .carta-icon-full) {
    padding-left: 6px;
    padding-right: 6px;
    margin-top: 2px;
    border: 0;
    background: transparent;
    color: var(--carta-text);
  }

  .markdown-editor :global(.carta-theme__github .carta-icon-full:first-child) {
    margin-top: 0;
  }

  .markdown-editor :global(.carta-theme__github .carta-icon-full:hover) {
    background: var(--hover-color);
  }

  .markdown-editor :global(.carta-theme__github .carta-icon-full span) {
    margin-left: 6px;
    color: var(--carta-text);
    font-size: 0.85rem;
  }

  /* ── Input / preview panes ── */
  .markdown-editor :global(.carta-theme__github .carta-input),
  .markdown-editor :global(.carta-theme__github .carta-renderer) {
    min-height: calc(var(--editor-min-height, 280px) - 2.5rem);
    max-height: none;
    height: auto;
    overflow: auto;
    color: var(--carta-text);
  }

  .markdown-editor :global(.carta-theme__github .carta-input ::placeholder),
  .markdown-editor :global(.carta-theme__github .carta-input textarea::placeholder) {
    color: color-mix(in srgb, var(--carta-muted) 75%, transparent) !important;
    opacity: 1;
  }

  .markdown-editor :global(.carta-theme__github .carta-input textarea),
  .markdown-editor :global(.carta-theme__github .carta-input pre),
  .markdown-editor :global(.carta-theme__github .carta-input code) {
    color: inherit;
  }

  .markdown-editor :global(.carta-theme__github .carta-renderer) {
    line-height: 1.75;
  }

  .markdown-editor :global(.carta-theme__github .carta-renderer a) {
    color: var(--carta-accent);
    text-decoration: underline;
    text-underline-offset: 2px;
  }

  .markdown-editor :global(.carta-theme__github .carta-renderer p) {
    margin: 1.25em 0;
  }

  .markdown-editor :global(.carta-theme__github .carta-renderer h1),
  .markdown-editor :global(.carta-theme__github .carta-renderer h2),
  .markdown-editor :global(.carta-theme__github .carta-renderer h3),
  .markdown-editor :global(.carta-theme__github .carta-renderer h4) {
    margin: 1.1em 0 0.5em;
    line-height: 1.3;
    font-weight: 650;
  }

  .markdown-editor :global(.carta-theme__github .carta-renderer blockquote) {
    border-left: 3px solid var(--carta-accent);
    margin: 0.75em 0;
    padding-left: var(--spacing-md);
    color: var(--carta-muted);
    font-style: italic;
  }

  /* Tailwind preflight zeroes list markers — restore them in the preview */
  .markdown-editor :global(.carta-theme__github .carta-renderer ul),
  .markdown-editor :global(.carta-theme__github .carta-renderer ol) {
    margin: 0.75em 0;
    padding-left: 1.5em;
  }

  .markdown-editor :global(.carta-theme__github .carta-renderer ul) {
    list-style-type: disc;
  }

  .markdown-editor :global(.carta-theme__github .carta-renderer ol) {
    list-style-type: decimal;
  }

  .markdown-editor :global(.carta-theme__github .carta-renderer li) {
    margin: 0.4em 0;
    padding-left: 0.25em;
    display: list-item;
  }

  .markdown-editor :global(.carta-theme__github .carta-renderer li::marker) {
    color: var(--carta-muted);
  }

  .markdown-editor :global(.carta-theme__github .carta-renderer li > ul),
  .markdown-editor :global(.carta-theme__github .carta-renderer li > ol) {
    margin: 0.35em 0;
  }

  .markdown-editor :global(.carta-theme__github .carta-renderer ul ul) {
    list-style-type: circle;
  }

  .markdown-editor :global(.carta-theme__github .carta-renderer ul ul ul) {
    list-style-type: square;
  }

  .markdown-editor :global(.carta-theme__github .carta-renderer ol ol) {
    list-style-type: lower-alpha;
  }

  .markdown-editor :global(.carta-theme__github .carta-renderer hr) {
    border: none;
    border-top: 1px solid var(--carta-border);
    margin: 1.25em 0;
  }

  .markdown-editor :global(.carta-theme__github .carta-renderer img) {
    max-width: 100%;
    border-radius: var(--radius-md);
  }

  .markdown-editor :global(.carta-theme__github .carta-renderer code) {
    color: var(--carta-text);
    background: color-mix(in srgb, var(--color-secondary) 10%, transparent);
    padding: 2px 6px;
    border-radius: var(--radius-sm);
    font-size: 0.875em;
  }

  .markdown-editor :global(.carta-theme__github .carta-renderer pre) {
    background: color-mix(in srgb, var(--color-secondary) 8%, var(--color-surface));
    border: 1px solid var(--carta-border);
    padding: var(--spacing-md);
    border-radius: var(--radius-md);
    overflow-x: auto;
    font-size: 0.875rem;
  }

  .markdown-editor :global(.carta-theme__github .carta-renderer pre code) {
    background: none;
    padding: 0;
  }

  /*
   * Carta’s docs use `html.dark`; anh.pw uses `data-theme="dark"`.
   * Map both so Shiki dual-theme tokens stay readable.
   */
  :global(html[data-theme="dark"]) .markdown-editor :global(.shiki),
  :global(html[data-theme="dark"]) .markdown-editor :global(.shiki span),
  :global(html.dark) .markdown-editor :global(.shiki),
  :global(html.dark) .markdown-editor :global(.shiki span) {
    color: var(--shiki-dark) !important;
    background-color: transparent !important;
  }

  :global(html[data-theme="dark"]) .markdown-editor :global(.carta-renderer code),
  :global(html.dark) .markdown-editor :global(.carta-renderer code) {
    color: var(--shiki-dark, var(--color-primary));
  }

  :global(html[data-theme="dark"]) .markdown-editor :global(.carta-renderer pre code),
  :global(html.dark) .markdown-editor :global(.carta-renderer pre code) {
    color: var(--shiki-dark, var(--color-primary));
  }

  /*
   * Slash + emoji portal to document.body (carta.bindToCaret), so theme
   * via CSS variables that the plugin default styles already consume.
   */
  :global(.carta-emoji),
  :global(.carta-slash) {
    --background: var(--color-surface);
    --contrast-background: color-mix(in srgb, var(--color-secondary) 8%, var(--color-surface));
    --hover-background: color-mix(in srgb, var(--color-secondary) 12%, transparent);
    --group-color: var(--color-secondary);
    --title-color: var(--color-primary);
    --description-color: var(--color-secondary);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
    box-shadow: var(--shadow-card);
  }
</style>
