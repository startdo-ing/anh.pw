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
  import { isMediaPickPayload, markdownForMedia } from "../lib/media/picker"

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
    if (event.origin !== window.location.origin) return
    if (!isMediaPickPayload(event.data)) return
    appendMarkdown(markdownForMedia(event.data.filename, event.data.url, event.data.mime))
  }

  onMount(() => {
    carta = new Carta({
      sanitizer: (html) => DOMPurify.sanitize(html),
      extensions: [
        attachment({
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
    <CartaMarkdownEditor {carta} bind:value {placeholder} theme="default" />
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

  .markdown-editor :global(.carta-theme__default) {
    --border-color: var(--color-border);
    --selection-color: color-mix(in srgb, var(--color-tertiary, #c4a574) 25%, transparent);
    --focus-outline: var(--color-tertiary, #c4a574);
    --hover-color: color-mix(in srgb, var(--color-secondary, #706a60) 8%, transparent);
    --caret-color: var(--color-primary);
    --text-color: var(--color-primary);
    --border-color-dark: var(--color-border);
    --selection-color-dark: color-mix(in srgb, var(--color-tertiary, #c4a574) 25%, transparent);
    --focus-outline-dark: var(--color-tertiary, #c4a574);
    --hover-color-dark: color-mix(in srgb, var(--color-secondary, #9a9288) 12%, transparent);
    --caret-color-dark: var(--color-primary);
    --text-color-dark: var(--color-primary);
  }

  .markdown-editor :global(.carta-theme__default.carta-editor) {
    background: var(--color-surface);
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
  }

  .markdown-editor :global(.carta-toolbar) {
    background: color-mix(in srgb, var(--color-surface) 92%, var(--color-secondary, #706a60));
  }

  .markdown-editor :global(.carta-input),
  .markdown-editor :global(.carta-renderer) {
    min-height: calc(var(--editor-min-height, 280px) - 2.5rem);
  }
</style>
