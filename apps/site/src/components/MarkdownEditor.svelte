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
  import { onMount, untrack } from "svelte"
  import type { Attachment } from "svelte/attachments"
  import { Carta, MarkdownEditor as CartaMarkdownEditor, type InputEnhancer, type Plugin } from "carta-md"
  import { attachment } from "@cartamd/plugin-attachment"
  import { code } from "@cartamd/plugin-code"
  import { emoji } from "@cartamd/plugin-emoji"
  import { slash } from "@cartamd/plugin-slash"
  import DOMPurify from "isomorphic-dompurify"
  import { extractIframeSrc, transformHtmlEmbeds } from "../lib/embeds"
  import { hasArmedMediaPicker, isMediaPickPayload, markdownForMedia } from "../lib/media/picker"
  import {
    type ClipboardUploadProgress,
    formatClipboardProgressLabel,
    replaceHtmlImagePlaceholder,
    resolveClipboardPayloadToMarkdown,
  } from "../lib/notes/clipboard"
  import { convertClipboardHtmlToMarkdown } from "../lib/notes/htmlToMarkdown"
  import { toast } from "../lib/toast"
  import EmbedIcon from "./icons/EmbedIcon.svelte"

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
    /** When true, initialize Carta immediately in the browser instead of waiting for onMount. */
    eager?: boolean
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
    eager = false,
  }: Props = $props()

  let rootEl = $state<HTMLDivElement | null>(null)
  const fieldId = $props.id()
  let pasteUploadProgress = $state<ClipboardUploadProgress | null>(null)
  let pasteUploadController: AbortController | null = null

  function cancelPasteUpload() {
    pasteUploadController?.abort()
  }

  /** Focus the editor textarea synchronously (preserving mobile user gesture). */
  export function focus() {
    const textarea = rootEl?.querySelector<HTMLTextAreaElement>(
      ".carta-input textarea, .markdown-editor__fallback-input",
    )
    textarea?.focus()
  }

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

  /**
   * Carta’s textarea uses overflow:hidden (grows with content) and often traps
   * wheel events. Scroll the visible input/preview pane first; at the edges
   * (or when it can’t scroll), continue scrolling the page.
   */
  const wheelScrollChain: Attachment<HTMLDivElement> = (node) => {
    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey) return
      const delta = event.deltaY
      if (delta === 0) return

      const pane = [...node.querySelectorAll<HTMLElement>(".carta-input, .carta-renderer")].find(
        (el) => getComputedStyle(el).display !== "none",
      )
      if (!pane || !pane.contains(event.target as Node)) return

      const maxScroll = pane.scrollHeight - pane.clientHeight
      if (maxScroll > 0) {
        const before = pane.scrollTop
        const next = Math.min(maxScroll, Math.max(0, before + delta))
        if (next !== before) {
          pane.scrollTop = next
          event.preventDefault()
          return
        }
      }

      event.preventDefault()
      window.scrollBy({ top: delta, left: 0, behavior: "instant" })
    }

    node.addEventListener("wheel", onWheel, { passive: false })
    return () => node.removeEventListener("wheel", onWheel)
  }

  /**
   * Carta’s Input component calls `resize()` inside `requestAnimationFrame`
   * whenever `displayedOverlay` changes. If the user switches to Preview
   * (`display: none`) before that frame runs (e.g. while `plugin-code` loads a
   * nested language grammar), `scrollHeight` and `clientHeight` both read as
   * `0`, leaving `<textarea>` stuck at `height: 0px; min-height: 0px` when
   * switching back to Write so only the uneditable `.carta-highlight` is visible.
   */
  const syncHiddenInputResize: Attachment<HTMLDivElement> = (node) => {
    let rafId = 0
    let isSyncing = false
    let wasHidden = false
    let observedInput: HTMLElement | null = null
    let observedWrapper: HTMLElement | null = null
    let observedHighlight: HTMLElement | null = null

    const resizeTextarea = (inputPane: HTMLElement) => {
      if (isSyncing || getComputedStyle(inputPane).display === "none") return
      const textarea = inputPane.querySelector<HTMLTextAreaElement>("textarea")
      const wrapper = inputPane.querySelector<HTMLElement>(".carta-input-wrapper")
      if (!textarea || !wrapper) return

      isSyncing = true
      try {
        const prevScrollTop = inputPane.scrollTop
        textarea.style.height = "0"
        textarea.style.minHeight = "0"
        const nextHeight = `${textarea.scrollHeight}px`
        const nextMinHeight = `${wrapper.clientHeight}px`
        textarea.style.height = nextHeight
        textarea.style.minHeight = nextMinHeight
        textarea.scrollTop = 0
        if (inputPane.scrollTop !== prevScrollTop) {
          inputPane.scrollTop = prevScrollTop
        }
      } finally {
        isSyncing = false
      }
    }

    const scheduleResize = (inputPane: HTMLElement) => {
      if (rafId) cancelAnimationFrame(rafId)
      rafId = requestAnimationFrame(() => {
        rafId = 0
        resizeTextarea(inputPane)
      })
    }

    const resizeObserver = new ResizeObserver(() => {
      if (isSyncing || !observedInput) return
      if (getComputedStyle(observedInput).display === "none") return
      const textarea = observedInput.querySelector<HTMLTextAreaElement>("textarea")
      if (!textarea) return
      const targetHeight = Math.max(
        observedHighlight?.offsetHeight ?? 0,
        observedWrapper?.clientHeight ?? 0,
      )
      if (textarea.offsetHeight === 0 || Math.abs(textarea.offsetHeight - targetHeight) > 4) {
        resizeTextarea(observedInput)
      }
    })

    const bindInputElements = () => {
      const nextInput = node.querySelector<HTMLElement>(".carta-input")
      if (nextInput === observedInput) return

      resizeObserver.disconnect()
      observedInput = nextInput
      observedWrapper = nextInput?.querySelector<HTMLElement>(".carta-input-wrapper") ?? null
      observedHighlight = nextInput?.querySelector<HTMLElement>(".carta-highlight") ?? null

      if (observedInput) {
        wasHidden = getComputedStyle(observedInput).display === "none"
        resizeObserver.observe(observedInput)
        if (observedWrapper) resizeObserver.observe(observedWrapper)
        if (observedHighlight) resizeObserver.observe(observedHighlight)
        if (!wasHidden) resizeTextarea(observedInput)
      }
    }

    const mutationObserver = new MutationObserver(() => {
      bindInputElements()
      if (!observedInput) return
      const isHidden = getComputedStyle(observedInput).display === "none"
      if (wasHidden && !isHidden) {
        resizeTextarea(observedInput)
        scheduleResize(observedInput)
      }
      wasHidden = isHidden
    })

    const onPointerDown = (event: PointerEvent) => {
      if (!observedInput || !observedInput.contains(event.target as Node)) return
      if (getComputedStyle(observedInput).display === "none") return
      const textarea = observedInput.querySelector<HTMLTextAreaElement>("textarea")
      const highlightHeight = observedHighlight?.offsetHeight ?? 0
      if (
        textarea &&
        (textarea.offsetHeight === 0 || textarea.offsetHeight < highlightHeight - 4)
      ) {
        resizeTextarea(observedInput)
      }
    }

    bindInputElements()
    mutationObserver.observe(node, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["style"],
    })
    node.addEventListener("pointerdown", onPointerDown, true)

    return () => {
      if (rafId) cancelAnimationFrame(rafId)
      mutationObserver.disconnect()
      resizeObserver.disconnect()
      node.removeEventListener("pointerdown", onPointerDown, true)
    }
  }

  function insertAtCursor(target: EventTarget | null, insertion: string) {
    if (target instanceof HTMLTextAreaElement) {
      const start = target.selectionStart ?? target.value.length
      const end = target.selectionEnd ?? target.value.length
      const before = target.value.slice(0, start)
      const after = target.value.slice(end)
      target.value = `${before}${insertion}${after}`
      const newPos = start + insertion.length
      target.setSelectionRange(newPos, newPos)
      target.dispatchEvent(new Event("input", { bubbles: true }))
      value = target.value
    } else {
      appendMarkdown(insertion)
    }
  }

  function onPaste(event: ClipboardEvent) {
    const clipboardData = event.clipboardData
    if (!clipboardData) return
    const text = clipboardData.getData("text/plain")
    const iframeSrc = extractIframeSrc(text)
    if (iframeSrc) {
      event.preventDefault()
      const target = event.target
      if (target instanceof HTMLTextAreaElement) {
        const start = target.selectionStart ?? target.value.length
        const before = target.value.slice(0, start)
        const after = target.value.slice(target.selectionEnd ?? target.value.length)
        const padBefore = before.length > 0 && !before.endsWith("\n") ? "\n\n" : ""
        const padAfter = after.length > 0 && !after.startsWith("\n") ? "\n\n" : ""
        insertAtCursor(target, `${padBefore}@[embed](${iframeSrc})${padAfter}`)
      } else {
        appendMarkdown(`@[embed](${iframeSrc})`)
      }
      return
    }

    // Let Carta's attachment plugin handle direct image/file pastes (e.g. screenshots or single copied image)
    if (clipboardData.files && clipboardData.files.length > 0) return

    const html = clipboardData.getData("text/html")
    if (!html) return

    const converted = convertClipboardHtmlToMarkdown(html, text)
    if (!converted.usedHtml || !converted.markdown) return

    event.preventDefault()
    insertAtCursor(event.target, converted.markdown)

    if (converted.images.length > 0) {
      pasteUploadController?.abort()
      const controller = new AbortController()
      pasteUploadController = controller

      void (async () => {
        try {
          const { uploadedCount, failedCount, cancelled } = await resolveClipboardPayloadToMarkdown(
            {
              text: converted.markdown,
              images: [],
              htmlImages: converted.images,
              permissionDenied: false,
              unsupported: false,
            },
            {
              signal: controller.signal,
              onProgress: (progress) => {
                pasteUploadProgress = progress
              },
              onHtmlImageResolved: (placeholder, replacementUrl) => {
                value = replaceHtmlImagePlaceholder(value, placeholder, replacementUrl)
              },
            },
          )
          if (cancelled) {
            toast.info(
              uploadedCount > 0
                ? `Pasted upload cancelled (${uploadedCount} image(s) kept).`
                : "Pasted image upload cancelled.",
            )
          } else if (uploadedCount > 0 && failedCount === 0) {
            toast.success(
              uploadedCount === 1
                ? "Pasted image uploaded!"
                : `${uploadedCount} pasted images uploaded!`,
            )
          } else if (failedCount > 0) {
            toast.warning("Some pasted images kept their original links.")
          }
        } finally {
          if (pasteUploadController === controller) {
            pasteUploadController = null
          }
          pasteUploadProgress = null
        }
      })()
    }
  }

  function insertEmbedSnippet(input: InputEnhancer, defaultUrl = "https://...") {
    const pos = input.textarea.selectionStart
    const template = `@[embed](${defaultUrl})`
    input.insertAt(pos, template)
    const urlStart = pos + 9
    const urlEnd = urlStart + defaultUrl.length
    input.textarea.setSelectionRange(urlStart, urlEnd)
    input.update()
  }

  function createCartaInstance() {
    const embedPlugin: Plugin = {
      icons: [
        {
          id: "embed",
          label: "Embed URL",
          component: EmbedIcon,
          action: (input) => {
            insertEmbedSnippet(input, "https://...")
          },
        },
      ],
    }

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
      slash({
        snippets: [
          {
            id: "embed",
            group: "Media",
            title: "Embed (Iframe / VietCoTuong / YouTube)",
            description: "Embed VietCoTuong, YouTube, or iframe: /embed, /embeded, /embded, /iframe",
            action: (input) => {
              insertEmbedSnippet(input, "https://...")
            },
          },
          {
            id: "vietcotuong",
            group: "Media",
            title: "VietCoTuong Match Embed",
            description: "Embed Chinese Chess match from share.vietcotuong.com: /vietcotuong, /cotuong",
            action: (input) => {
              insertEmbedSnippet(input, "https://share.vietcotuong.com/game/...")
            },
          },
          {
            id: "youtube",
            group: "Media",
            title: "YouTube Video Embed",
            description: "Embed YouTube video player: /youtube, /video",
            action: (input) => {
              insertEmbedSnippet(input, "https://www.youtube.com/watch?v=...")
            },
          },
        ],
      }),
      embedPlugin,
      code(),
    ]

    return new Carta({
      sanitizer: (html) =>
        DOMPurify.sanitize(transformHtmlEmbeds(html), {
          ADD_TAGS: ["iframe"],
          ADD_ATTR: [
            "allow",
            "allowfullscreen",
            "frameborder",
            "scrolling",
            "loading",
            "style",
            "width",
            "height",
          ],
        }),
      extensions,
    })
  }

  let carta = $state.raw<Carta | null>(
    untrack(() => eager) && typeof window !== "undefined" ? createCartaInstance() : null,
  )

  onMount(() => {
    if (!carta) {
      carta = createCartaInstance()
    }
    return () => {
      pasteUploadController?.abort()
    }
  })
</script>

<svelte:window onmessage={onMediaPickMessage} />

<div
  bind:this={rootEl}
  class="markdown-editor"
  {@attach wheelScrollChain}
  {@attach syncHiddenInputResize}
  onpaste={onPaste}
  style:--editor-min-height={minHeight}
>
  {#if label}
    <label class="markdown-editor__label" for={fieldId}>{label}</label>
  {/if}

  <!-- Native form POST + progressive enhancement -->
  <input type="hidden" {name} {value} {required} id={fieldId} />

  {#if pasteUploadProgress}
    <div class="markdown-editor__upload-progress" role="region" aria-label="Pasted image upload progress">
      <div class="markdown-editor__upload-row">
        <span class="markdown-editor__upload-text">
          {formatClipboardProgressLabel(pasteUploadProgress, "pasted")}
        </span>
        <div class="markdown-editor__upload-meta">
          <span class="markdown-editor__upload-pct">{pasteUploadProgress.percent}%</span>
          <button
            type="button"
            class="markdown-editor__upload-cancel"
            onclick={cancelPasteUpload}
          >
            Cancel
          </button>
        </div>
      </div>
      <div
        class="markdown-editor__upload-track"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pasteUploadProgress.percent}
      >
        <div
          class="markdown-editor__upload-fill"
          style:width={`${pasteUploadProgress.percent}%`}
        ></div>
      </div>
    </div>
  {/if}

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

  .markdown-editor__upload-progress {
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
    padding: 0.5rem 0.7rem;
    border-radius: 6px;
    border: 1px solid var(--color-border, #cbd5e1);
    background: color-mix(in srgb, #0284c7 6%, var(--color-surface, #ffffff));
  }

  .markdown-editor__upload-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.65rem;
    font-size: 0.78rem;
  }

  .markdown-editor__upload-text {
    color: var(--color-primary, #0f172a);
    font-weight: 600;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .markdown-editor__upload-meta {
    display: inline-flex;
    align-items: center;
    gap: 0.45rem;
    flex-shrink: 0;
  }

  .markdown-editor__upload-pct {
    font-variant-numeric: tabular-nums;
    font-weight: 700;
    color: #0284c7;
  }

  .markdown-editor__upload-cancel {
    padding: 0.1rem 0.45rem;
    font-size: 0.72rem;
    font-weight: 600;
    border-radius: 4px;
    border: 1px solid var(--color-border, #cbd5e1);
    background: var(--color-surface, #ffffff);
    color: var(--color-secondary, #64748b);
    cursor: pointer;
  }

  .markdown-editor__upload-cancel:hover {
    color: #dc2626;
    border-color: #fca5a5;
  }

  .markdown-editor__upload-track {
    width: 100%;
    height: 4px;
    border-radius: 999px;
    background: color-mix(in srgb, var(--color-secondary, #64748b) 18%, transparent);
    overflow: hidden;
  }

  .markdown-editor__upload-fill {
    height: 100%;
    border-radius: 999px;
    background: linear-gradient(90deg, #0284c7, #38bdf8);
    transition: width 0.2s ease-out;
  }

  :global([data-theme="dark"]) .markdown-editor__upload-progress {
    background: rgba(2, 132, 199, 0.12);
    border-color: rgba(255, 255, 255, 0.14);
  }

  :global([data-theme="dark"]) .markdown-editor__upload-text {
    color: #e2e8f0;
  }

  :global([data-theme="dark"]) .markdown-editor__upload-pct {
    color: #38bdf8;
  }

  :global([data-theme="dark"]) .markdown-editor__upload-cancel {
    background: rgba(255, 255, 255, 0.08);
    border-color: rgba(255, 255, 255, 0.15);
    color: #cbd5e1;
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

  .markdown-editor__fallback-input:focus,
  .markdown-editor__fallback-input:focus-visible {
    outline: none;
    border-color: var(--color-border);
    box-shadow: none;
    --tw-ring-shadow: 0 0 #0000;
    --tw-ring-offset-shadow: 0 0 #0000;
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
    outline: none;
  }

  /* Kill global textarea:focus-visible border/ring inside Carta */
  .markdown-editor :global(.carta-theme__github .carta-input textarea:focus-visible),
  .markdown-editor :global(.carta-theme__github .carta-input textarea:focus) {
    outline: none;
    border-color: transparent;
    box-shadow: none;
    --tw-ring-shadow: 0 0 #0000;
    --tw-ring-offset-shadow: 0 0 #0000;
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
    height: 2.5rem !important;
    min-height: 2.5rem !important;
    max-height: 2.5rem !important;
    padding: 0;
    background: var(--carta-bg-toolbar);
    border-bottom: none;
    border-top-left-radius: var(--radius-md);
    border-top-right-radius: var(--radius-md);
    color: var(--carta-text);
    box-sizing: border-box;
    overflow-y: hidden;
  }

  .markdown-editor :global(.carta-theme__github .carta-toolbar-left),
  .markdown-editor :global(.carta-theme__github .carta-toolbar-right),
  .markdown-editor :global(.carta-theme__github .carta-filler) {
    height: 100% !important;
    box-sizing: border-box;
  }

  .markdown-editor :global(.carta-theme__github .carta-toolbar-left button),
  .markdown-editor :global(.carta-theme__github .carta-toolbar-right),
  .markdown-editor :global(.carta-theme__github .carta-filler) {
    border-bottom: 1px solid var(--carta-border);
  }

  /*
   * Global `button` styles (padding/bg/hover) also hit Carta’s tab + icon
   * buttons. With padding 10px 18px on a 2rem icon, the SVG collapses to
   * nothing — toolbar looks empty. Reset them inside the editor chrome.
   */
  .markdown-editor :global(.carta-theme__github .carta-toolbar button),
  .markdown-editor :global(.carta-theme__github .carta-icons-menu button) {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0;
    margin: 0;
    padding: 0;
    background: transparent;
    color: inherit;
    border: none;
    border-radius: 0;
    font-size: inherit;
    font-weight: inherit;
    line-height: 1;
    white-space: nowrap;
    transform: none;
    opacity: 1;
    filter: none;
    box-shadow: none;
    outline: none;
  }

  .markdown-editor :global(.carta-theme__github .carta-toolbar button:hover),
  .markdown-editor :global(.carta-theme__github .carta-toolbar button:active),
  .markdown-editor :global(.carta-theme__github .carta-toolbar button.is-pressed),
  .markdown-editor :global(.carta-theme__github .carta-icons-menu button:hover),
  .markdown-editor :global(.carta-theme__github .carta-icons-menu button:active),
  .markdown-editor :global(.carta-theme__github .carta-icons-menu button.is-pressed) {
    transform: none;
    opacity: 1;
    filter: none;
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
    font-size: 0.95rem;
  }

  .markdown-editor :global(.carta-theme__github .carta-toolbar-left button) {
    align-items: center;
    justify-content: center;
    height: 100%;
    padding: 0 1rem;
    /* Keep border widths stable so active state doesn't flash a closed box */
    border: 1px solid transparent;
    border-bottom-color: var(--carta-border);
    background: transparent;
    color: var(--carta-muted);
    font-weight: 500;
    line-height: 1;
    cursor: pointer;
    transition: color 0.15s ease;
  }

  .markdown-editor :global(.carta-theme__github .carta-toolbar-left button:hover) {
    color: var(--carta-text);
  }

  .markdown-editor :global(.carta-theme__github .carta-toolbar-left button:focus) {
    outline: none;
  }

  .markdown-editor :global(.carta-theme__github .carta-toolbar-left button:focus-visible) {
    outline: 2px solid var(--carta-accent);
    outline-offset: -2px;
  }

  .markdown-editor :global(.carta-theme__github .carta-toolbar-left button.carta-active) {
    background: var(--carta-bg);
    color: var(--carta-text);
    font-weight: 600;
    border-color: var(--carta-border);
    border-bottom-color: var(--carta-bg);
  }

  .markdown-editor
    :global(.carta-theme__github .carta-toolbar-left button.carta-active:first-child) {
    border-left-color: transparent;
  }

  .markdown-editor
    :global(.carta-theme__github .carta-toolbar-left button.carta-active:hover),
  .markdown-editor
    :global(.carta-theme__github .carta-toolbar-left button.carta-active:active),
  .markdown-editor
    :global(.carta-theme__github .carta-toolbar-left button.carta-active.is-pressed) {
    background: var(--carta-bg);
    border-color: var(--carta-border);
    border-bottom-color: var(--carta-bg);
    transform: none;
    filter: none;
    opacity: 1;
  }

  .markdown-editor
    :global(.carta-theme__github .carta-toolbar-left button.carta-active:first-child:hover),
  .markdown-editor
    :global(.carta-theme__github .carta-toolbar-left button.carta-active:first-child:active),
  .markdown-editor
    :global(.carta-theme__github .carta-toolbar-left button.carta-active:first-child.is-pressed) {
    border-left-color: transparent;
  }

  /* ── Icon toolbar ── */
  .markdown-editor :global(.carta-theme__github .carta-toolbar-right) {
    display: flex;
    align-items: center;
    padding-right: 12px;
  }

  .markdown-editor :global(.carta-theme__github button.carta-icon) {
    align-items: center;
    justify-content: center;
    width: 2rem;
    height: 2rem;
    min-width: 2rem;
    margin-left: 2px;
    padding: 0;
    border-radius: var(--radius-sm);
    background: transparent;
    color: var(--carta-muted);
  }

  .markdown-editor :global(.carta-theme__github button.carta-icon:hover) {
    color: var(--carta-text);
    background: var(--hover-color);
  }

  .markdown-editor :global(.carta-theme__github button.carta-icon svg) {
    width: 16px;
    height: 16px;
    flex-shrink: 0;
    display: block;
  }

  .markdown-editor :global(.carta-theme__github .carta-icons-menu) {
    padding: 8px;
    border: 1px solid var(--carta-border);
    border-radius: var(--radius-md);
    min-width: 180px;
    background: var(--carta-bg);
  }

  .markdown-editor :global(.carta-theme__github button.carta-icon-full) {
    width: 100%;
    justify-content: flex-start;
    align-items: center;
    padding: 6px;
    margin-top: 2px;
    border-radius: var(--radius-sm);
    background: transparent;
    color: var(--carta-text);
  }

  .markdown-editor :global(.carta-theme__github button.carta-icon-full:first-child) {
    margin-top: 0;
  }

  .markdown-editor :global(.carta-theme__github button.carta-icon-full:hover) {
    background: var(--hover-color);
  }

  .markdown-editor :global(.carta-theme__github button.carta-icon-full span) {
    margin-left: 6px;
    color: var(--carta-text);
    font-size: 0.85rem;
  }

  /* ── Input / preview panes ── */
  .markdown-editor :global(.carta-theme__github .carta-input),
  .markdown-editor :global(.carta-theme__github .carta-renderer) {
    min-height: calc(var(--editor-min-height, 280px) - 2.5rem);
    max-height: min(36rem, calc(100dvh - 14rem));
    height: auto;
    overflow: auto;
    overscroll-behavior: auto;
    color: var(--carta-text);
  }

  .markdown-editor :global(.carta-theme__github .carta-input ::placeholder),
  .markdown-editor :global(.carta-theme__github .carta-input textarea::placeholder) {
    color: color-mix(in srgb, var(--carta-muted) 75%, transparent) !important;
    opacity: 1;
  }

  /* Keep Carta's overlay textarea transparent so Shiki's .carta-highlight shows through cleanly. */
  .markdown-editor :global(.carta-theme__github .carta-input textarea) {
    color: transparent;
    background: transparent;
    caret-color: var(--carta-text);
  }

  .markdown-editor :global(.carta-theme__github .carta-input textarea::selection) {
    background: var(--selection-color);
    color: transparent;
  }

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
    margin: 0.25em 0;
    padding-left: 0.25em;
    display: list-item;
  }

  .markdown-editor :global(.carta-theme__github .carta-renderer li > p) {
    margin: 0;
  }

  .markdown-editor :global(.carta-theme__github .carta-renderer li > p + p) {
    margin-top: 0.4em;
  }

  .markdown-editor :global(.carta-theme__github .carta-renderer li.task-list-item),
  .markdown-editor :global(.carta-theme__github .carta-renderer li:has(> input[type="checkbox"], > p > input[type="checkbox"])) {
    list-style-type: none;
  }

  .markdown-editor :global(.carta-theme__github .carta-renderer li.task-list-item input[type="checkbox"]),
  .markdown-editor :global(.carta-theme__github .carta-renderer li input[type="checkbox"]) {
    width: 15px;
    height: 15px;
    margin: 0 0.35em 0 -1.35em;
    vertical-align: -0.18em;
    accent-color: var(--carta-accent);
  }

  .markdown-editor :global(.carta-theme__github .carta-renderer li:not(.task-list-item):not(:has(> input[type="checkbox"], > p > input[type="checkbox"])) + li:is(.task-list-item, :has(> input[type="checkbox"], > p > input[type="checkbox"]))),
  .markdown-editor :global(.carta-theme__github .carta-renderer li:is(.task-list-item, :has(> input[type="checkbox"], > p > input[type="checkbox"])) + li:not(.task-list-item):not(:has(> input[type="checkbox"], > p > input[type="checkbox"]))) {
    margin-top: 0.9em;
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

  .markdown-editor :global(.carta-theme__github .carta-renderer img),
  .markdown-editor :global(.carta-theme__github .carta-renderer iframe) {
    max-width: 100%;
    border-radius: var(--radius-md);
  }

  .markdown-editor :global(.carta-theme__github .carta-renderer iframe) {
    display: block;
    margin: 1.25em 0;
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

  @media (pointer: coarse) {
    .markdown-editor :global(.carta-font-code),
    .markdown-editor__fallback-input {
      font-size: 16px;
    }
  }
</style>
