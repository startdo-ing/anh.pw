<script lang="ts">
  import {
    type EditorAsset,
    MarkdownEditor as UpstreamMarkdownEditor,
  } from "@startdoing/markdown-editor"
  import type { ComponentProps } from "svelte"
  import { toast } from "svelte-sonner"
  import {
    extractClipboardEventPayload,
    uploadNoteMediaFile,
  } from "../lib/notes/clipboard"
  import { loadCachedPeople } from "../lib/relationships/peopleClientCache"
  import type { PersonSummaryDto } from "../lib/relationships/peopleHelpers"
  import PersonMentionOverlay from "./PersonMentionOverlay.svelte"

  type UpstreamProps = ComponentProps<typeof UpstreamMarkdownEditor>

  interface Props extends UpstreamProps {
    /** Enable `@` contact mention search popup. Defaults to `true`. */
    mentions?: boolean
    /** Optional contact list; when omitted and `mentions` is enabled, loads from `/api/notes/people`. */
    people?: PersonSummaryDto[]
    /** Mention insertion format: `"token"` (`[[person:<uuid>|Name]]`) or `"plain"` (`@Name`). */
    mentionFormat?: "token" | "plain"
    onMentionSelect?: (person: PersonSummaryDto) => void
  }

  let {
    value = $bindable(""),
    mentions = true,
    people = undefined,
    mentionFormat = "token",
    onMentionSelect,
    ...rest
  }: Props = $props()

  let editorRef = $state<UpstreamMarkdownEditor | null>(null)
  let hostEl = $state<HTMLElement | null>(null)
  let loadedPeople = $state.raw<PersonSummaryDto[]>([])
  let hasRequestedPeople = false

  const resolvedPeople = $derived(people ?? loadedPeople)

  $effect(() => {
    if (!mentions || people !== undefined || hasRequestedPeople) return
    hasRequestedPeople = true
    void loadCachedPeople().then((list) => {
      loadedPeople = list
    })
  })

  export function trackSessionUpload(asset: EditorAsset) {
    editorRef?.trackSessionUpload(asset)
  }

  export function resetAttachmentSession() {
    editorRef?.resetAttachmentSession()
  }

  export function hasPendingAttachmentChanges(): boolean {
    return editorRef?.hasPendingAttachmentChanges() ?? false
  }

  export async function commitPendingRenames(): Promise<boolean> {
    return (await editorRef?.commitPendingRenames()) ?? true
  }

  export async function commitPendingDeletes(): Promise<void> {
    await editorRef?.commitPendingDeletes()
  }

  export async function commitAttachmentChanges(): Promise<boolean> {
    return (await editorRef?.commitAttachmentChanges()) ?? true
  }

  export async function discardPendingAttachmentChanges(options?: {
    keepUrls?: string[]
  }): Promise<void> {
    await editorRef?.discardPendingAttachmentChanges(options)
  }

  export function focus() {
    editorRef?.focus()
  }

  export function resize() {
    editorRef?.resize()
  }

  export function appendMarkdown(md: string) {
    editorRef?.appendMarkdown(md)
  }

  function insertAtTextareaCaret(textarea: HTMLTextAreaElement, snippet: string) {
    const start = textarea.selectionStart ?? value.length
    const end = textarea.selectionEnd ?? start
    const before = value.slice(0, start)
    const after = value.slice(end)
    const next = before + snippet + after
    value = next
    textarea.value = next
    const nextCaret = start + snippet.length
    textarea.setSelectionRange(nextCaret, nextCaret)
    textarea.dispatchEvent(new Event("input", { bubbles: true }))
  }

  async function uploadPastedImageFiles(files: File[], textarea: HTMLTextAreaElement) {
    for (let i = 0; i < files.length; i++) {
      const file = files[i]
      if (!file) continue
      const label = file.name || `pasted-image-${i + 1}`
      const placeholder = `![Uploading ${label}...]()`
      const needsLead = value.length > 0 && !value.endsWith("\n")
      insertAtTextareaCaret(textarea, `${needsLead ? "\n" : ""}${placeholder}`)

      let uploadedUrl: string | null = null
      let errorMsg: string | undefined
      try {
        if (rest.adapter?.upload) {
          const asset = await rest.adapter.upload(file)
          if (asset?.url) {
            uploadedUrl = asset.url
            trackSessionUpload(asset)
          }
        } else {
          const res = await uploadNoteMediaFile(file)
          uploadedUrl = res.url
          errorMsg = res.error
          if (res.asset) {
            trackSessionUpload({
              id: res.asset.id ?? res.asset.url,
              url: res.asset.url,
              filename: res.asset.filename ?? file.name,
              mime: res.asset.mime ?? file.type,
              size: res.asset.size ?? file.size,
              width: res.asset.width ?? null,
              height: res.asset.height ?? null,
            })
          }
        }
      } catch (err) {
        errorMsg = err instanceof Error ? err.message : "Upload failed"
      }

      if (uploadedUrl) {
        value = value.replace(placeholder, `![${label}](${uploadedUrl})`)
      } else {
        value = value.replace(placeholder, "").replace(/\n{3,}/g, "\n\n")
        toast.error(errorMsg || `Failed to upload ${label}.`)
      }
    }
  }

  function handlePasteCapture(event: ClipboardEvent) {
    if (rest.disabled || !event.clipboardData) return
    const target = event.target
    if (!(target instanceof HTMLTextAreaElement) || !target.closest(".carta-input")) return

    const clipboardData = event.clipboardData
    const hasDirectFiles = Boolean(clipboardData.files && clipboardData.files.length > 0)

    // iOS Safari/PWA sometimes exposes pasted images only in `clipboardData.items` while `files` is empty.
    if (!hasDirectFiles && clipboardData.items && clipboardData.items.length > 0) {
      const itemImages: File[] = []
      for (let i = 0; i < clipboardData.items.length; i++) {
        const item = clipboardData.items[i]
        if (item && item.kind === "file" && item.type.startsWith("image/")) {
          const file = item.getAsFile()
          if (file) itemImages.push(file)
        }
      }
      if (itemImages.length > 0) {
        event.preventDefault()
        event.stopPropagation()
        void uploadPastedImageFiles(itemImages, target)
        return
      }
    }

    // Prevent upstream MarkdownEditor from calling preventDefault() and inserting nothing
    // when iOS Safari puts `<img src="webkit-fake-url://...">` in `text/html`.
    if (!hasDirectFiles) {
      const html = clipboardData.getData("text/html") || ""
      if (/webkit-fake-url:/i.test(html)) {
        const payload = extractClipboardEventPayload(clipboardData)
        event.stopPropagation()
        if (payload.text) {
          event.preventDefault()
          insertAtTextareaCaret(target, payload.text)
        }
      }
    }
  }
</script>

<div class="site-markdown-editor" bind:this={hostEl} onpastecapture={handlePasteCapture}>
  <UpstreamMarkdownEditor bind:this={editorRef} bind:value {...rest} />
  {#if mentions}
    <PersonMentionOverlay
      container={hostEl}
      {value}
      people={resolvedPeople}
      format={mentionFormat}
      onChange={(next) => {
        value = next
      }}
      {onMentionSelect}
    />
  {/if}
</div>

<style>
  .site-markdown-editor {
    width: 100%;
  }
</style>
