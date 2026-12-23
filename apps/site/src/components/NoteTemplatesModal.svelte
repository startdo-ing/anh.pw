<script lang="ts">
  import {
    Dialog,
    DialogBackdrop,
    DialogClose,
    DialogContent,
    DialogDescription,
    DialogTitle,
  } from "@ui-sdk/svelte/dialog"
  import type { CustomPropertyType } from "../lib/notes/metadata"
  import {
    CUSTOM_PROPERTY_TYPES,
    PROPERTY_ROLES,
    type NoteTemplate,
    type PropertyRole,
    type TemplateProperty,
  } from "../lib/notes/templates"
  import { toast } from "../lib/toast"

  interface Props {
    open: boolean
    templates: NoteTemplate[]
    onClose: () => void
    onChanged: (templates: NoteTemplate[]) => void
  }

  let { open, templates, onClose, onChanged }: Props = $props()

  let editingId = $state<string | null>(null)
  let name = $state("")
  let description = $state("")
  let starterBody = $state("")
  let tagsText = $state("")
  let properties = $state<Array<TemplateProperty & { id: string }>>([])
  let saving = $state(false)

  function resetForm() {
    editingId = null
    name = ""
    description = ""
    starterBody = ""
    tagsText = ""
    properties = []
  }

  function startEdit(template: NoteTemplate) {
    editingId = template.id
    name = template.name
    description = template.description
    starterBody = template.starterBody
    tagsText = template.tags.join(", ")
    properties = template.properties.map((property) => ({
      ...property,
      id: crypto.randomUUID(),
    }))
  }

  function addProperty() {
    properties = [...properties, { id: crypto.randomUUID(), key: "", type: "text" }]
  }

  function updateProperty(index: number, patch: Partial<TemplateProperty>) {
    properties = properties.map((property, i) => (i === index ? { ...property, ...patch } : property))
  }

  async function refresh() {
    const res = await fetch("/api/notes/templates")
    const data = await res.json()
    if (res.ok) onChanged(data.templates ?? [])
  }

  async function saveTemplate() {
    saving = true
    try {
      const payload = {
        name,
        description,
        starterBody,
        tags: tagsText
          .split(",")
          .map((tag) => tag.trim())
          .filter(Boolean),
        properties: properties.map(({ id: _id, ...property }) => property),
      }
      const res = await fetch(editingId ? `/api/notes/templates/${editingId}` : "/api/notes/templates", {
        method: editingId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "Failed to save template")
      toast.success(editingId ? "Template updated" : "Template created")
      resetForm()
      await refresh()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save template")
    } finally {
      saving = false
    }
  }

  async function removeTemplate(id: string) {
    const res = await fetch(`/api/notes/templates/${id}`, { method: "DELETE" })
    if (!res.ok) {
      toast.error("Failed to delete template")
      return
    }
    if (editingId === id) resetForm()
    await refresh()
  }

  async function installStarters() {
    const res = await fetch("/api/notes/templates", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "install_starters" }),
    })
    const data = await res.json()
    if (!res.ok) {
      toast.error(data.error || "Failed to install starter templates")
      return
    }
    onChanged(data.templates ?? [])
    toast.success("Starter templates ready")
  }
</script>

<Dialog {open} onOpenChange={(next) => { if (!next) onClose() }}>
  <DialogBackdrop />
  <DialogContent class="note-templates-dialog">
    <DialogTitle>Note templates</DialogTitle>
    <DialogDescription>
      Templates stamp the same properties onto every new note in a Space.
    </DialogDescription>

    <div class="tmpl-toolbar">
      <button type="button" class="tmpl-btn" onclick={installStarters}>Install starters</button>
      <div class="tmpl-toolbar-actions">
        <button type="button" class="tmpl-btn" onclick={resetForm}>New template</button>
        <DialogClose class="tmpl-close" aria-label="Close templates">Close</DialogClose>
      </div>
    </div>

    <div class="tmpl-layout">
      <ul class="tmpl-list">
        {#each templates as template (template.id)}
          <li>
            <button type="button" class="tmpl-list-item" onclick={() => startEdit(template)}>
              <strong>{template.name}</strong>
              <span>{template.properties.length} properties</span>
            </button>
            <button type="button" class="tmpl-link" onclick={() => removeTemplate(template.id)}>
              Delete
            </button>
          </li>
        {:else}
          <li class="tmpl-empty">No templates yet. Install starters or create one.</li>
        {/each}
      </ul>

      <form
        class="tmpl-form"
        onsubmit={(event) => {
          event.preventDefault()
          void saveTemplate()
        }}
      >
        <label>
          Name
          <input bind:value={name} required />
        </label>
        <label>
          Description
          <input bind:value={description} />
        </label>
        <label>
          Tags
          <input bind:value={tagsText} placeholder="subscription, device" />
        </label>
        <label>
          Starter body
          <textarea bind:value={starterBody} rows="2"></textarea>
        </label>

        <div class="tmpl-props-head">
          <span>Properties</span>
          <button type="button" class="tmpl-link" onclick={addProperty}>Add property</button>
        </div>
        {#each properties as property, index (property.id)}
          <div class="tmpl-prop-row">
            <input
              aria-label="Property key"
              placeholder="renewsOn"
              value={property.key}
              oninput={(event) =>
                updateProperty(index, { key: (event.currentTarget as HTMLInputElement).value })}
            />
            <select
              aria-label="Property type"
              value={property.type}
              onchange={(event) =>
                updateProperty(index, {
                  type: (event.currentTarget as HTMLSelectElement).value as CustomPropertyType,
                })}
            >
              {#each CUSTOM_PROPERTY_TYPES as type (type)}
                <option value={type}>{type}</option>
              {/each}
            </select>
            <select
              aria-label="Property role"
              value={property.role ?? ""}
              onchange={(event) => {
                const value = (event.currentTarget as HTMLSelectElement).value
                updateProperty(index, { role: (value || undefined) as PropertyRole | undefined })
              }}
            >
              <option value="">Role</option>
              {#each PROPERTY_ROLES as role (role)}
                <option value={role}>{role}</option>
              {/each}
            </select>
            <input
              aria-label="Default value"
              placeholder="default"
              value={property.default ?? ""}
              oninput={(event) =>
                updateProperty(index, {
                  default: (event.currentTarget as HTMLInputElement).value,
                })}
            />
            {#if property.type === "select"}
              <input
                aria-label="Select options"
                placeholder="active, paused"
                value={(property.options ?? []).join(", ")}
                oninput={(event) =>
                  updateProperty(index, {
                    options: (event.currentTarget as HTMLInputElement).value
                      .split(",")
                      .map((opt) => opt.trim())
                      .filter(Boolean),
                  })}
              />
            {/if}
          </div>
        {/each}

        <button type="submit" class="tmpl-btn tmpl-btn-primary" disabled={saving || !name.trim()}>
          {editingId ? "Save template" : "Create template"}
        </button>
      </form>
    </div>
  </DialogContent>
</Dialog>

<style>
  :global(.note-templates-dialog) {
    width: min(920px, calc(100vw - 2rem));
    max-height: min(92vh, 860px);
    overflow: auto;
    padding: 1.25rem;
    background: var(--color-surface, #fff);
    color: var(--color-primary, #1c1917);
    border-radius: 16px;
  }
  .tmpl-toolbar,
  .tmpl-props-head,
  .tmpl-layout,
  .tmpl-prop-row,
  .tmpl-list li {
    display: flex;
    gap: 0.5rem;
  }
  .tmpl-toolbar,
  .tmpl-props-head {
    justify-content: space-between;
    margin: 0.75rem 0;
  }
  .tmpl-toolbar-actions {
    display: flex;
    gap: 0.5rem;
  }
  .tmpl-layout {
    align-items: flex-start;
  }
  .tmpl-list {
    list-style: none;
    margin: 0;
    padding: 0;
    width: 220px;
    flex: none;
  }
  .tmpl-list li {
    align-items: center;
    margin-bottom: 0.35rem;
  }
  .tmpl-list-item,
  .tmpl-btn,
  .tmpl-link,
  .tmpl-form input,
  .tmpl-form select,
  .tmpl-form textarea {
    font: inherit;
  }
  .tmpl-form input,
  .tmpl-form select,
  .tmpl-form textarea {
    color: var(--color-primary, #1c1917);
    background: var(--color-surface, #fff);
    border: 1px solid var(--color-border, #e6ddd2);
    border-radius: 8px;
    padding: 0.4rem 0.55rem;
  }
  .tmpl-form textarea {
    min-height: 3.25rem;
    max-height: 5.5rem;
    resize: vertical;
  }
  .tmpl-list-item {
    flex: 1;
    text-align: left;
    border: 1px solid var(--color-border, #e6ddd2);
    background: var(--color-surface-subtle, #faf8f4);
    color: var(--color-primary, #1c1917);
    border-radius: 10px;
    padding: 0.45rem 0.6rem;
    display: flex;
    flex-direction: column;
  }
  .tmpl-list-item span {
    color: var(--color-secondary, #655d53);
    font-size: 0.78rem;
  }
  .tmpl-form {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 0.55rem;
  }
  .tmpl-form label {
    display: flex;
    flex-direction: column;
    gap: 0.2rem;
    font-size: 0.85rem;
  }
  .tmpl-prop-row {
    flex-wrap: wrap;
  }
  .tmpl-btn {
    border: 1px solid var(--color-border-strong, #d6cfc3);
    background: var(--color-surface, #fff);
    color: var(--color-primary, #1c1917);
    border-radius: 999px;
    padding: 0.35rem 0.8rem;
  }
  .tmpl-btn-primary {
    align-self: flex-start;
    position: sticky;
    bottom: 0;
    background: var(--color-tertiary, #c84b31);
    color: var(--color-on-primary, #fff);
    border-color: transparent;
  }
  .tmpl-link {
    border: 0;
    background: transparent;
    color: var(--color-tertiary, #c84b31);
    padding: 0.2rem 0.35rem;
  }
  .tmpl-empty {
    color: var(--color-secondary, #655d53);
  }
  :global(.tmpl-close) {
    background: var(--color-surface-subtle, #faf8f4);
    color: var(--color-primary, #1c1917);
    border: 1px solid var(--color-border, #e6ddd2);
    border-radius: 999px;
    padding: 0.35rem 0.8rem;
  }
  @media (max-width: 720px) {
    .tmpl-layout {
      flex-direction: column;
    }
    .tmpl-list {
      width: 100%;
    }
  }
</style>
