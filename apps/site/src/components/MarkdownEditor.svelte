<script lang="ts">
  import {
    type EditorAsset,
    MarkdownEditor as UpstreamMarkdownEditor,
  } from "@startdoing/markdown-editor"
  import type { ComponentProps } from "svelte"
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
</script>

<div class="site-markdown-editor" bind:this={hostEl}>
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
