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
   */
  import { onMount } from "svelte"
  import { Carta, MarkdownEditor as CartaMarkdownEditor } from "carta-md"
  import { attachment } from "@cartamd/plugin-attachment"
  import { code } from "@cartamd/plugin-code"
  import DOMPurify from "isomorphic-dompurify"
  import { hasArmedMediaPicker, isMediaPickPayload, markdownForMedia } from "../lib/media/picker"

  import "carta-md/default.css"
  import "@cartamd/plugin-attachment/default.css"
  import "@cartamd/plugin-code/default.css"

  interface Props {
    name?: string
    value?: string
    placeholder?: string
    minHeight?: string
    label?: string
    required?: boolean
    /** When false, ignore media-library pick postMessages (e.g. gallery caption). */
    listenForMediaPick?: boolean
  }

  let {
    name = "body",
    value = $bindable(""),
    placeholder,
    minHeight = "280px",
    label,
    required = false,
    listenForMediaPick = true,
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
    carta = new Carta({
      sanitizer: (html) => DOMPurify.sanitize(html),
      extensions: [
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
        code(),
      ],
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
      theme="default"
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

  /* Carta chrome — follow site tokens in both themes */
  .markdown-editor :global(.carta-theme__default) {
    --border-color: var(--color-border);
    --selection-color: color-mix(in srgb, var(--color-tertiary, #c4a574) 28%, transparent);
    --focus-outline: var(--color-tertiary, #c4a574);
    --hover-color: color-mix(in srgb, var(--color-secondary, #706a60) 10%, transparent);
    --caret-color: var(--color-primary);
    --text-color: var(--color-primary);
    --border-color-dark: var(--color-border);
    --selection-color-dark: color-mix(in srgb, var(--color-tertiary, #c4a574) 32%, transparent);
    --focus-outline-dark: var(--color-tertiary, #c4a574);
    --hover-color-dark: color-mix(in srgb, var(--color-secondary, #9a9288) 16%, transparent);
    --caret-color-dark: var(--color-primary);
    --text-color-dark: var(--color-primary);
  }

  /*
   * Carta’s docs use `html.dark`; anh.pw uses `data-theme="dark"`.
   * Map both so editor chrome + Shiki dual-theme tokens stay readable.
   */
  :global(html[data-theme="dark"]) .markdown-editor :global(.carta-theme__default),
  :global(html.dark) .markdown-editor :global(.carta-theme__default) {
    --border-color: var(--border-color-dark);
    --selection-color: var(--selection-color-dark);
    --focus-outline: var(--focus-outline-dark);
    --hover-color: var(--hover-color-dark);
    --caret-color: var(--caret-color-dark);
    --text-color: var(--text-color-dark);
  }

  :global(html[data-theme="dark"]) .markdown-editor :global(.shiki),
  :global(html[data-theme="dark"]) .markdown-editor :global(.shiki span),
  :global(html.dark) .markdown-editor :global(.shiki),
  :global(html.dark) .markdown-editor :global(.shiki span) {
    color: var(--shiki-dark) !important;
    background-color: transparent !important;
  }

  .markdown-editor :global(.carta-theme__default.carta-editor) {
    background: var(--color-surface);
    color: var(--color-primary);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
    min-height: var(--editor-min-height, 280px);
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
    color: var(--color-primary);
  }

  .markdown-editor :global(.carta-toolbar) {
    background: color-mix(in srgb, var(--color-secondary) 8%, var(--color-surface));
    color: var(--color-primary);
  }

  .markdown-editor :global(.carta-toolbar button),
  .markdown-editor :global(.carta-icon),
  .markdown-editor :global(.carta-icon-full) {
    color: var(--color-primary);
  }

  .markdown-editor :global(.carta-toolbar-left) {
    gap: 4px;
    align-items: stretch;
  }

  .markdown-editor :global(.carta-toolbar-left button) {
    margin-right: 0;
    padding: 8px 12px 6px;
    border-radius: var(--radius-md) var(--radius-md) 0 0;
    border-bottom: 2px solid transparent;
    background: transparent;
    color: var(--color-secondary);
    font-weight: 500;
  }

  .markdown-editor :global(.carta-toolbar-left button:hover) {
    color: var(--color-primary);
    background: color-mix(in srgb, var(--color-secondary) 10%, transparent);
  }

  .markdown-editor :global(.carta-toolbar-left button.carta-active) {
    color: var(--color-primary);
    font-weight: 650;
    background: var(--color-surface);
    border-bottom-color: var(--color-tertiary);
    box-shadow: inset 0 1px 0 color-mix(in srgb, var(--color-border) 80%, transparent);
  }

  .markdown-editor :global(.carta-input),
  .markdown-editor :global(.carta-renderer) {
    min-height: calc(var(--editor-min-height, 280px) - 2.5rem);
    color: var(--color-primary);
  }

  .markdown-editor :global(.carta-theme__default .carta-input ::placeholder),
  .markdown-editor :global(.carta-theme__default .carta-input textarea::placeholder) {
    color: color-mix(in srgb, var(--color-secondary) 75%, transparent) !important;
    opacity: 1;
  }

  .markdown-editor :global(.carta-input textarea),
  .markdown-editor :global(.carta-input pre),
  .markdown-editor :global(.carta-input code) {
    color: inherit;
  }

  .markdown-editor :global(.carta-renderer) {
    line-height: 1.75;
  }

  .markdown-editor :global(.carta-renderer a) {
    color: var(--color-tertiary);
    text-decoration: underline;
    text-underline-offset: 2px;
  }

  .markdown-editor :global(.carta-renderer p) {
    margin: 1.25em 0;
  }

  .markdown-editor :global(.carta-renderer h1),
  .markdown-editor :global(.carta-renderer h2),
  .markdown-editor :global(.carta-renderer h3),
  .markdown-editor :global(.carta-renderer h4) {
    margin: 1.1em 0 0.5em;
    line-height: 1.3;
    font-weight: 650;
  }

  .markdown-editor :global(.carta-renderer blockquote) {
    border-left: 3px solid var(--color-tertiary);
    margin: 0.75em 0;
    padding-left: var(--spacing-md);
    color: var(--color-secondary);
    font-style: italic;
  }

  /* Tailwind preflight zeroes list markers — restore them in the preview */
  .markdown-editor :global(.carta-renderer ul),
  .markdown-editor :global(.carta-renderer ol) {
    margin: 0.75em 0;
    padding-left: 1.5em;
  }

  .markdown-editor :global(.carta-renderer ul) {
    list-style-type: disc;
  }

  .markdown-editor :global(.carta-renderer ol) {
    list-style-type: decimal;
  }

  .markdown-editor :global(.carta-renderer li) {
    margin: 0.4em 0;
    padding-left: 0.25em;
    display: list-item;
  }

  .markdown-editor :global(.carta-renderer li::marker) {
    color: var(--color-secondary);
  }

  .markdown-editor :global(.carta-renderer li > ul),
  .markdown-editor :global(.carta-renderer li > ol) {
    margin: 0.35em 0;
  }

  .markdown-editor :global(.carta-renderer ul ul) {
    list-style-type: circle;
  }

  .markdown-editor :global(.carta-renderer ul ul ul) {
    list-style-type: square;
  }

  .markdown-editor :global(.carta-renderer ol ol) {
    list-style-type: lower-alpha;
  }

  .markdown-editor :global(.carta-renderer hr) {
    border: none;
    border-top: 1px solid var(--color-border);
    margin: 1.25em 0;
  }

  .markdown-editor :global(.carta-renderer img) {
    max-width: 100%;
    border-radius: var(--radius-md);
  }

  .markdown-editor :global(.carta-icons-menu) {
    background: var(--color-surface);
    border-color: var(--color-border);
    color: var(--color-primary);
  }

  /* plugin-code hardcodes near-black; force readable in both themes */
  .markdown-editor :global(.carta-renderer code) {
    color: var(--color-primary);
    background: color-mix(in srgb, var(--color-secondary) 10%, transparent);
    padding: 2px 6px;
    border-radius: var(--radius-sm);
    font-size: 0.875em;
  }

  .markdown-editor :global(.carta-renderer pre) {
    background: color-mix(in srgb, var(--color-secondary) 8%, var(--color-surface));
    border: 1px solid var(--color-border);
    padding: var(--spacing-md);
    border-radius: var(--radius-md);
    overflow-x: auto;
    font-size: 0.875rem;
  }

  .markdown-editor :global(.carta-renderer pre code) {
    background: none;
    padding: 0;
  }

  :global(html[data-theme="dark"]) .markdown-editor :global(.carta-renderer code),
  :global(html.dark) .markdown-editor :global(.carta-renderer code) {
    color: var(--shiki-dark, var(--color-primary));
  }

  :global(html[data-theme="dark"]) .markdown-editor :global(.carta-renderer pre code),
  :global(html.dark) .markdown-editor :global(.carta-renderer pre code) {
    color: var(--shiki-dark, var(--color-primary));
  }
</style>
