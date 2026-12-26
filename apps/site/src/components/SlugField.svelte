<script lang="ts">
  import { onMount, untrack } from "svelte"
  import type { Attachment } from "svelte/attachments"

  interface SlugConflict {
    slug: string
    reason: "invalid" | "reserved" | "duplicate"
    conflictId?: string
    conflictTitle?: string
    conflictSlug?: string
  }

  interface SlugAlias {
    id: string
    slug: string
  }

  interface Props {
    initialSlug?: string
    originalSlug?: string
    excludeId?: string
    title?: string
    initialConflict?: SlugConflict | null
    aliases?: SlugAlias[]
    autoFromTitle?: boolean
  }

  const {
    initialSlug = "",
    originalSlug = "",
    excludeId = "",
    title = "",
    initialConflict = null,
    aliases = [],
    autoFromTitle = false,
  }: Props = $props()

  let slugManuallyEdited = $state(untrack(() => !!initialSlug && !autoFromTitle))
  let manualSlug = $state(untrack(() => initialSlug))
  let checking = $state(false)
  let debounceTimer: ReturnType<typeof setTimeout> | undefined
  /** Availability result for a specific slug value; ignored when slug no longer matches. */
  let checkResult = $state<{ forSlug: string; conflict: SlugConflict | null } | null>(null)

  function slugify(input: string): string {
    return input
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .replace(/-{2,}/g, "-")
  }

  const slug = $derived(
    autoFromTitle && !slugManuallyEdited && title ? slugify(title) : manualSlug,
  )

  const conflict = $derived.by(() => {
    if (checkResult && checkResult.forSlug === slug) return checkResult.conflict
    if (initialConflict && initialConflict.slug === slug) return initialConflict
    return null
  })

  const slugChanged = $derived(!!originalSlug && slug !== originalSlug)
  const hasError = $derived(conflict !== null)

  async function checkSlug(value: string) {
    if (!value) {
      checkResult = { forSlug: value, conflict: { slug: value, reason: "invalid" } }
      return
    }

    checking = true
    try {
      const params = new URLSearchParams({ slug: value })
      if (excludeId) params.set("excludeId", excludeId)
      const res = await fetch(`/api/dash/content/check-slug.json?${params}`)
      const data = await res.json()
      checkResult = { forSlug: value, conflict: data.ok ? null : data.conflict }
    } catch {
      checkResult = { forSlug: value, conflict: null }
    } finally {
      checking = false
    }
  }

  function scheduleCheck(value: string) {
    clearTimeout(debounceTimer)
    debounceTimer = setTimeout(() => checkSlug(value), 300)
  }

  function setSlugFromInput(value: string) {
    slugManuallyEdited = true
    manualSlug = value
    scheduleCheck(value)
  }

  const blockConflictSubmit: Attachment<HTMLInputElement> = (input) => {
    const form = input.closest("form")
    if (!form) return

    function onSubmit(e: Event) {
      if (conflict) {
        e.preventDefault()
        input.focus()
      }
    }

    form.addEventListener("submit", onSubmit)
    return () => form.removeEventListener("submit", onSubmit)
  }

  onMount(() => {
    if (slug && !untrack(() => initialConflict)) scheduleCheck(slug)
  })

  function errorMessage(c: SlugConflict): string {
    if (c.reason === "invalid") return "Slug is invalid — use lowercase letters, numbers, and hyphens only."
    if (c.reason === "reserved") return `"${c.slug}" is a reserved path and cannot be used as a slug.`
    return `"${c.slug}" is already used by another article.`
  }
</script>

<div class="slug-field" class:slug-field--error={hasError}>
  <label for="slug-input">Slug</label>
  <div class="slug-field__input-wrap">
    <span class="slug-field__prefix">anh.pw/</span>
    <input
      type="text"
      id="slug-input"
      name="slug"
      bind:value={
        () => slug,
        (v) => setSlugFromInput(v)
      }
      onblur={() => {
        if (slug) scheduleCheck(slug)
      }}
      {@attach blockConflictSubmit}
      placeholder="hello-world"
      class:slug-field__input--error={hasError}
      aria-invalid={hasError}
      aria-describedby={hasError ? "slug-error" : undefined}
    />
    {#if checking}
      <span class="slug-field__status meta">Checking…</span>
    {/if}
  </div>

  {#if conflict}
    <div id="slug-error" class="slug-field__error" role="alert">
      {errorMessage(conflict)}
      {#if conflict.reason === "duplicate" && conflict.conflictSlug}
        <a href="/{conflict.conflictSlug}" target="_blank" rel="noopener noreferrer" class="slug-field__link">
          View “{conflict.conflictTitle ?? conflict.conflictSlug}” (new tab)
        </a>
      {/if}
    </div>
  {/if}

  {#if slugChanged}
    <label class="slug-field__alias-option check-label">
      <input type="checkbox" name="keep_previous_slug" value="1" />
      Keep <code>{originalSlug}</code> as a redirect to the new slug
    </label>
  {/if}

  {#if aliases.length > 0}
    <div class="slug-field__aliases meta">
      Redirects from:
      {#each aliases as alias (alias.id)}
        <code>{alias.slug}</code>
      {/each}
    </div>
  {/if}
</div>

<style>
  .slug-field {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .slug-field--error label {
    color: var(--color-danger, #c0392b);
  }

  .slug-field__input-wrap {
    display: flex;
    align-items: stretch;
    gap: 0;
    flex-wrap: nowrap;
  }

  .slug-field__prefix {
    display: inline-flex;
    align-items: center;
    box-sizing: border-box;
    font-size: var(--font-size-body);
    line-height: 1.4;
    color: var(--color-secondary);
    padding: 10px 12px;
    background: color-mix(in srgb, var(--color-secondary) 14%, var(--color-surface));
    border: 1px solid var(--color-border);
    border-right: none;
    border-radius: var(--radius-md) 0 0 var(--radius-md);
    white-space: nowrap;
  }

  .slug-field__input-wrap input {
    flex: 1 1 auto;
    width: auto;
    min-width: 0;
    box-sizing: border-box;
    border-radius: 0 var(--radius-md) var(--radius-md) 0;
  }

  .slug-field__input--error {
    border-color: var(--color-danger, #c0392b);
    outline-color: var(--color-danger, #c0392b);
  }

  .slug-field__status {
    flex: 0 0 auto;
    align-self: center;
    font-size: 0.75rem;
    margin-left: 8px;
  }

  .slug-field__error {
    font-size: 0.875rem;
    color: var(--color-danger, #c0392b);
    background: color-mix(in srgb, var(--color-danger, #c0392b) 8%, transparent);
    border: 1px solid color-mix(in srgb, var(--color-danger, #c0392b) 25%, transparent);
    border-radius: var(--radius-md);
    padding: 8px 12px;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .slug-field__link {
    color: var(--color-danger, #c0392b);
    font-weight: 500;
    text-decoration: underline;
  }

  .slug-field__alias-option {
    display: flex;
    align-items: flex-start;
    gap: 8px;
    font-size: 0.875rem;
    color: var(--color-primary);
    cursor: pointer;
    margin-top: 4px;
  }

  .slug-field__alias-option input {
    width: auto;
    margin-top: 3px;
  }

  .slug-field__aliases {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    align-items: center;
    margin-top: 4px;
  }

  .slug-field__aliases code {
    font-size: 0.8rem;
    background: var(--color-surface);
    padding: 2px 6px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--color-border);
  }
</style>
