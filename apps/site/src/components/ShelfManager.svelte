<script lang="ts">
  import { untrack } from "svelte"
  import type { KnowledgeEntityType } from "../lib/knowledge/refs"
  import type { ShelfItem, ShelfKind, ShelfLinkedRef, ShelfStatus } from "../lib/models/shelf"
  import { toast } from "../lib/toast"
  import KnowledgeRefPickerModal, { type KnowledgePickerItem } from "./KnowledgeRefPickerModal.svelte"
  import VirtualWindow from "./VirtualWindow.svelte"
  import DashIcon from "./dash/DashIcon.svelte"

  interface LinkedRefDisplay extends ShelfLinkedRef {
    label?: string
  }

  interface Props {
    initialItems: ShelfItem[]
    initialRefLabels?: Record<string, string>
  }

  const { initialItems, initialRefLabels = {} }: Props = $props()

  const KINDS: Array<{ value: ShelfKind; label: string }> = [
    { value: "book", label: "Book" },
    { value: "paper", label: "Paper" },
    { value: "video", label: "Video" },
    { value: "podcast", label: "Podcast" },
    { value: "course", label: "Course" },
  ]

  const STATUSES: Array<{ value: ShelfStatus; label: string }> = [
    { value: "consuming", label: "In Progress" },
    { value: "finished", label: "Finished" },
    { value: "queued", label: "Up Next" },
    { value: "dropped", label: "Shelved" },
  ]

  let items = $state.raw<ShelfItem[]>(untrack(() => initialItems))
  let refLabels = $state<Record<string, string>>(untrack(() => ({ ...initialRefLabels })))
  let editingId = $state<string | null>(null)
  let deletingId = $state<string | null>(null)
  let saving = $state(false)

  let title = $state("")
  let creator = $state("")
  let kind = $state<ShelfKind>("book")
  let status = $state<ShelfStatus>("consuming")
  let url = $state("")
  let rating = $state<string>("")
  let takeaway = $state("")
  let linkedRefs = $state<LinkedRefDisplay[]>([])
  let pickerOpen = $state(false)

  function resetForm() {
    editingId = null
    title = ""
    creator = ""
    kind = "book"
    status = "consuming"
    url = ""
    rating = ""
    takeaway = ""
    linkedRefs = []
  }

  function startEdit(item: ShelfItem) {
    editingId = item.id
    title = item.title
    creator = item.creator ?? ""
    kind = item.kind
    status = item.status
    url = item.url ?? ""
    rating = item.rating ? String(item.rating) : ""
    takeaway = item.takeaway ?? ""
    linkedRefs = (item.linkedRefs ?? []).map((r) => ({
      type: r.type,
      id: r.id,
      label: refLabels[`${r.type}:${r.id}`],
    }))
  }

  function addLinkedRef(_token: string, chosen: KnowledgePickerItem) {
    if (linkedRefs.some((r) => r.type === chosen.type && r.id === chosen.id)) return
    refLabels = { ...refLabels, [`${chosen.type}:${chosen.id}`]: chosen.title }
    linkedRefs = [
      ...linkedRefs,
      { type: chosen.type as KnowledgeEntityType, id: chosen.id, label: chosen.title },
    ]
  }

  function removeLinkedRef(type: KnowledgeEntityType, id: string) {
    linkedRefs = linkedRefs.filter((r) => !(r.type === type && r.id === id))
  }

  async function handleSubmit(e: SubmitEvent) {
    e.preventDefault()
    if (!title.trim() || saving) return
    saving = true

    const parsedRating = rating ? Number(rating) : null
    const payload = {
      title: title.trim(),
      creator: creator.trim() || null,
      kind,
      status,
      url: url.trim() || null,
      rating: parsedRating && Number.isFinite(parsedRating) ? parsedRating : null,
      takeaway: takeaway.trim(),
      linkedRefs: linkedRefs.map((r) => ({ type: r.type, id: r.id })),
    }

    try {
      const endpoint = editingId ? `/api/dash/shelf/${editingId}` : "/api/dash/shelf"
      const method = editingId ? "PATCH" : "POST"
      const res = await fetch(endpoint, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      })
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean
        item?: ShelfItem
        error?: string
      } | null
      if (!res.ok || !data?.ok || !data.item) {
        toast.error(data?.error ?? `Failed to save shelf item (${res.status}).`)
        return
      }

      if (editingId) {
        items = items.map((i) => (i.id === editingId ? data.item! : i))
        toast.success("Shelf item updated.")
      } else {
        items = [data.item, ...items]
        toast.success("Added to shelf!")
      }
      resetForm()
    } catch {
      toast.error("Network error saving shelf item.")
    } finally {
      saving = false
    }
  }

  async function handleDelete(item: ShelfItem) {
    if (deletingId) return
    if (!confirm(`Delete "${item.title}" from your shelf?`)) return
    deletingId = item.id
    try {
      const res = await fetch(`/api/dash/shelf/${item.id}`, { method: "DELETE" })
      if (!res.ok) {
        toast.error("Failed to delete item.")
        return
      }
      items = items.filter((i) => i.id !== item.id)
      if (editingId === item.id) resetForm()
      toast.success("Removed from shelf.")
    } catch {
      toast.error("Network error deleting item.")
    } finally {
      deletingId = null
    }
  }
</script>

<div class="shelf-mgr">
  <form class="shelf-form" onsubmit={handleSubmit}>
    <div class="shelf-form__header">
      <h2>{editingId ? "Edit Shelf Item" : "Add to Shelf"}</h2>
      {#if editingId}
        <button type="button" class="btn" data-variant="secondary" data-size="sm" onclick={resetForm}>
          Cancel edit
        </button>
      {/if}
    </div>

    <div class="shelf-form__grid">
      <div class="shelf-field">
        <label for="shelf-title">Title *</label>
        <input id="shelf-title" type="text" bind:value={title} required placeholder="Designing Data-Intensive Applications" />
      </div>
      <div class="shelf-field">
        <label for="shelf-creator">Author / Creator</label>
        <input id="shelf-creator" type="text" bind:value={creator} placeholder="Martin Kleppmann" />
      </div>
      <div class="shelf-field">
        <label for="shelf-kind">Kind</label>
        <select id="shelf-kind" bind:value={kind}>
          {#each KINDS as k (k.value)}
            <option value={k.value}>{k.label}</option>
          {/each}
        </select>
      </div>
      <div class="shelf-field">
        <label for="shelf-status">Status</label>
        <select id="shelf-status" bind:value={status}>
          {#each STATUSES as s (s.value)}
            <option value={s.value}>{s.label}</option>
          {/each}
        </select>
      </div>
      <div class="shelf-field">
        <label for="shelf-url">URL</label>
        <input id="shelf-url" type="url" bind:value={url} placeholder="https://..." />
      </div>
      <div class="shelf-field">
        <label for="shelf-rating">Rating (1–5)</label>
        <select id="shelf-rating" bind:value={rating}>
          <option value="">No rating</option>
          <option value="5">★★★★★ (5)</option>
          <option value="4">★★★★☆ (4)</option>
          <option value="3">★★★☆☆ (3)</option>
          <option value="2">★★☆☆☆ (2)</option>
          <option value="1">★☆☆☆☆ (1)</option>
        </select>
      </div>
    </div>

    <div class="shelf-field">
      <label for="shelf-takeaway">Short Takeaway</label>
      <textarea
        id="shelf-takeaway"
        rows={3}
        bind:value={takeaway}
        placeholder="Key insight or why this matters…"
      ></textarea>
    </div>

    <div class="shelf-refs">
      <div class="shelf-refs__header">
        <span>Linked Notes, Quotes & Articles</span>
        <button
          type="button"
          class="btn"
          data-variant="secondary"
          data-size="sm"
          onclick={() => (pickerOpen = true)}
        >
          <DashIcon name="link" size={14} />
          Link a note or article
        </button>
      </div>
      {#if linkedRefs.length > 0}
        <div class="shelf-refs__chips">
          {#each linkedRefs as ref (`${ref.type}:${ref.id}`)}
            <span class="shelf-ref-chip">
              <span>{ref.type === "memo" ? "Note" : "Post"}: {ref.label ?? ref.id.slice(0, 8)}</span>
              <button
                type="button"
                class="shelf-ref-chip__x"
                onclick={() => removeLinkedRef(ref.type, ref.id)}
                aria-label="Remove link"
              >
                <DashIcon name="close" size={12} />
              </button>
            </span>
          {/each}
        </div>
      {/if}
    </div>

    <div class="shelf-form__actions">
      <button type="submit" class="btn" data-variant="primary" disabled={saving || !title.trim()}>
        {saving ? "Saving…" : editingId ? "Update Item" : "Add to Shelf"}
      </button>
      <a href="/shelf" class="btn" data-variant="secondary" target="_blank" rel="noopener noreferrer">
        View /shelf ↗
      </a>
    </div>
  </form>

  <section class="shelf-list">
    <h2>Shelf Items ({items.length})</h2>
    {#if items.length === 0}
      <p class="shelf-empty">Nothing on your shelf yet. Add your first book, paper, video, or podcast above.</p>
    {:else}
      <VirtualWindow
        {items}
        getKey={(item) => item.id}
        layout="list"
        estimateSize={120}
        gap={10}
        class="shelf-table"
      >
        {#snippet item(item)}
          {@const kindInfo = KINDS.find((k) => k.value === item.kind)}
          {@const statusInfo = STATUSES.find((s) => s.value === item.status)}
          <article class="shelf-row">
            <div class="shelf-row__main">
              <div class="shelf-row__top">
                <span class="shelf-row__kind">{kindInfo?.label}</span>
                <span class="shelf-row__status">{statusInfo?.label}</span>
                {#if item.rating}
                  <span class="shelf-row__rating">{"★".repeat(item.rating)}</span>
                {/if}
              </div>
              <div class="shelf-row__title">{item.title}</div>
              {#if item.creator}
                <div class="shelf-row__creator">{item.creator}</div>
              {/if}
              {#if item.takeaway}
                <p class="shelf-row__takeaway">{item.takeaway}</p>
              {/if}
              {#if item.linkedRefs?.length}
                <div class="shelf-row__links-count">
                  <DashIcon name="link" size={13} /> {item.linkedRefs.length} linked {item.linkedRefs.length === 1 ? "item" : "items"}
                </div>
              {/if}
            </div>
            <div class="shelf-row__actions">
              <button
                type="button"
                class="btn"
                data-variant="secondary"
                data-size="sm"
                onclick={() => startEdit(item)}
              >
                Edit
              </button>
              <button
                type="button"
                class="btn"
                data-variant="danger"
                data-size="sm"
                disabled={deletingId === item.id}
                onclick={() => handleDelete(item)}
              >
                {deletingId === item.id ? "Deleting…" : "Delete"}
              </button>
            </div>
          </article>
        {/snippet}
      </VirtualWindow>
    {/if}
  </section>
</div>

<KnowledgeRefPickerModal
  open={pickerOpen}
  onSelect={addLinkedRef}
  onClose={() => (pickerOpen = false)}
/>

<style>
  .shelf-mgr {
    display: flex;
    flex-direction: column;
    gap: 28px;
  }

  .shelf-form {
    background: var(--color-surface, #ffffff);
    border: 1px solid var(--color-border, #e5e2dc);
    border-radius: 10px;
    padding: 20px;
    display: flex;
    flex-direction: column;
    gap: 14px;
  }

  .shelf-form__header {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  .shelf-form__header h2,
  .shelf-list h2 {
    margin: 0;
    font-size: 1.05rem;
  }

  .shelf-form__grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
    gap: 12px;
  }

  .shelf-field {
    display: flex;
    flex-direction: column;
    gap: 5px;
  }

  .shelf-field label {
    font-size: 0.78rem;
    font-weight: 600;
    color: var(--color-secondary);
  }

  .shelf-field textarea {
    min-height: 88px;
  }

  .shelf-refs {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .shelf-refs__header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 0.8rem;
    font-weight: 600;
    color: var(--color-secondary, #706a60);
  }

  .shelf-refs__chips {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .shelf-ref-chip {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 3px 8px;
    border-radius: 6px;
    background: var(--color-neutral, #f7f6f3);
    border: 1px solid var(--color-border, #e5e2dc);
    font-size: 0.78rem;
  }

  .shelf-ref-chip__x {
    border: none;
    background: transparent;
    cursor: pointer;
    color: var(--color-secondary, #706a60);
    padding: 0 2px;
  }

  .shelf-form__actions {
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .shelf-empty {
    color: var(--color-secondary, #706a60);
    font-size: 0.9rem;
  }

  :global(.shelf-table) {
    display: flex;
    flex-direction: column;
    gap: 10px;
    margin-top: 12px;
  }

  .shelf-row {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 14px;
    padding: 14px 16px;
    border-radius: 10px;
    background: var(--color-surface, #ffffff);
    border: 1px solid var(--color-border, #e5e2dc);
  }

  .shelf-row__top {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 0.74rem;
    color: var(--color-secondary, #706a60);
    margin-bottom: 4px;
  }

  .shelf-row__status {
    padding: 1px 7px;
    border-radius: 999px;
    background: var(--color-neutral, #f7f6f3);
    border: 1px solid var(--color-border, #e5e2dc);
  }

  .shelf-row__rating {
    color: var(--color-tertiary, #b55c4d);
  }

  .shelf-row__title {
    font-size: 0.96rem;
    font-weight: 700;
  }

  .shelf-row__creator {
    font-size: 0.82rem;
    color: var(--color-secondary, #706a60);
  }

  .shelf-row__takeaway {
    margin: 6px 0 0;
    font-size: 0.84rem;
    color: var(--color-secondary, #706a60);
  }

  .shelf-row__links-count {
    margin-top: 6px;
    font-size: 0.76rem;
    color: var(--color-tertiary, #b55c4d);
  }

  .shelf-row__actions {
    display: flex;
    gap: 6px;
    flex-shrink: 0;
  }
</style>
