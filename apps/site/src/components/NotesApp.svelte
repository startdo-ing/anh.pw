<script lang="ts">
  import { onMount } from "svelte"
  import { Marked } from "marked"
  import { toast } from "../lib/toast"
  import type { MemoItem, MemosStats } from "../lib/models/memos"

  interface Props {
    initialMemos: MemoItem[]
    initialStats: MemosStats
    locale?: string
  }

  const { initialMemos, initialStats }: Props = $props()

  // State
  let memos = $state<MemoItem[]>(initialMemos)
  let stats = $state<MemosStats>(initialStats)
  let newContent = $state("")
  let newVisibility = $state<"private" | "protected" | "public">("private")
  let newSpace = $state("")
  let newIsPinned = $state(false)
  let isSubmitting = $state(false)

  // Layout Views: single | 2-col | 3-col | auto
  type ViewMode = "single" | "2-col" | "3-col" | "auto"
  let viewMode = $state<ViewMode>("auto")

  // Filters
  let activeTag = $state<string | null>(null)
  let activeSpace = $state<string | null>(null)
  let activeDate = $state<string | null>(null)
  let searchQuery = $state("")
  let isLoading = $state(false)

  // Edit modal / inline editing
  let editingId = $state<string | null>(null)
  let editContent = $state("")

  // PWA Install Prompt
  let deferredPrompt = $state<any>(null)
  let canInstall = $state(false)

  // Custom Marked parser for memos with GFM, task checklists, and hashtags
  const memoMarked = new Marked({
    gfm: true,
    breaks: true,
    renderer: {
      checkbox({ checked }) {
        return `<input type="checkbox" class="task-checkbox" ${checked ? "checked" : ""} aria-label="Task item" /> `
      },
      link({ href, title, text }) {
        const titleAttr = title ? ` title="${title}"` : ""
        return `<a href="${href}"${titleAttr} target="_blank" rel="noopener noreferrer" class="memo-link">${text}</a>`
      },
    },
  })

  // Hashtag inline token extension so it never conflicts with code blocks, links, or headings
  memoMarked.use({
    extensions: [
      {
        name: "hashtag",
        level: "inline",
        start(src) {
          return src.indexOf("#")
        },
        tokenizer(src) {
          const rule = /^(?:^|(\s))#([\p{L}\p{N}_/-]+)/u
          const match = rule.exec(src)
          if (match) {
            return {
              type: "hashtag",
              raw: match[0],
              tag: match[2],
              prefix: match[1] || "",
            }
          }
        },
        renderer(token) {
          return `${token.prefix}<button type="button" class="inline-tag-pill" data-tag="${token.tag}" aria-label="Filter by tag #${token.tag}">#${token.tag}</button>`
        },
      },
    ],
  })

  function renderMemoHtml(content: string): string {
    if (!content) return ""
    try {
      return memoMarked.parse(content) as string
    } catch {
      return content
    }
  }

  // Filtered memos derived
  let filteredMemos = $derived(() => {
    return memos.filter((m) => {
      if (activeTag) {
        const meta = (m.metadata || {}) as { tags?: string[] }
        const tags = meta.tags || []
        if (!tags.includes(activeTag)) return false
      }
      if (activeSpace && m.space !== activeSpace) return false
      if (activeDate) {
        const d = new Date(m.createdAt)
        const dateStr = d.toISOString().slice(0, 10)
        if (dateStr !== activeDate) return false
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase()
        if (!m.content.toLowerCase().includes(q)) return false
      }
      return true
    })
  })

  onMount(() => {
    // Layout view recovery
    const savedView = localStorage.getItem("notes_view_mode") as ViewMode | null
    if (savedView && ["single", "2-col", "3-col", "auto"].includes(savedView)) {
      viewMode = savedView
    }

    // Draft recovery
    const savedDraft = localStorage.getItem("notes_draft_content")
    if (savedDraft) newContent = savedDraft

    // PWA Install Event Listener
    window.addEventListener("beforeinstallprompt", (e) => {
      e.preventDefault()
      deferredPrompt = e
      canInstall = true
    })

    // Register Service Worker for PWA
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {})
    }
  })

  function changeViewMode(mode: ViewMode) {
    viewMode = mode
    localStorage.setItem("notes_view_mode", mode)
  }

  function handleDraftChange(val: string) {
    newContent = val
    localStorage.setItem("notes_draft_content", val)
  }

  async function handleInstallApp() {
    if (!deferredPrompt) return
    deferredPrompt.prompt()
    const { outcome } = await deferredPrompt.userChoice
    if (outcome === "accepted") {
      canInstall = false
    }
    deferredPrompt = null
  }

  async function fetchMemos() {
    isLoading = true
    try {
      const params = new URLSearchParams()
      if (activeTag) params.set("tag", activeTag)
      if (activeSpace) params.set("space", activeSpace)
      if (activeDate) params.set("date", activeDate)
      if (searchQuery.trim()) params.set("search", searchQuery.trim())

      const res = await fetch(`/api/notes?${params.toString()}`)
      if (!res.ok) throw new Error("Failed to load notes")
      const data = await res.json()
      memos = data.memos
      stats = data.stats
    } catch {
      toast.error("Could not refresh notes")
    } finally {
      isLoading = false
    }
  }

  async function handleCreate() {
    if (!newContent.trim()) return
    isSubmitting = true

    try {
      const res = await fetch("/api/notes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          content: newContent.trim(),
          visibility: newVisibility,
          isPinned: newIsPinned,
          space: newSpace.trim() || undefined,
        }),
      })

      if (!res.ok) throw new Error("Failed to save note")
      const data = await res.json()
      memos = [data.memo, ...memos]
      newContent = ""
      localStorage.removeItem("notes_draft_content")
      toast.success("Note saved!")
      fetchMemos()
    } catch {
      toast.error("Failed to save note")
    } finally {
      isSubmitting = false
    }
  }

  function handleKeydown(e: KeyboardEvent) {
    if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
      e.preventDefault()
      handleCreate()
    }
  }

  // Handle in-content clicks (interactive tasks & inline tags)
  function handleContentClick(e: MouseEvent, memo: MemoItem) {
    const target = e.target as HTMLElement
    if (!target) return

    // Interactive Checklist toggle
    if (target.matches("input.task-checkbox")) {
      const checkbox = target as HTMLInputElement
      const container = checkbox.closest(".memo-html-content")
      if (!container) return
      const allCheckboxes = Array.from(container.querySelectorAll("input.task-checkbox"))
      const taskIndex = allCheckboxes.indexOf(checkbox)
      if (taskIndex !== -1) {
        handleToggleTask(memo.id, taskIndex, !checkbox.checked)
      }
      return
    }

    // Inline hashtag click
    if (target.matches(".inline-tag-pill")) {
      e.preventDefault()
      const tag = target.getAttribute("data-tag")
      if (tag) {
        activeTag = activeTag === tag ? null : tag
      }
    }
  }

  async function handleToggleTask(memoId: string, taskIndex: number, currentStatus: boolean) {
    // Optimistic UI update
    memos = memos.map((m) => {
      if (m.id !== memoId) return m
      const lines = m.content.split("\n")
      let idx = 0
      const newLines = lines.map((l) => {
        const mTask = l.match(/^(\s*[-*]\s+)\[([ xX])\](\s+.*)$/)
        if (mTask) {
          if (idx === taskIndex) {
            l = `${mTask[1]}[${currentStatus ? " " : "x"}]${mTask[3]}`
          }
          idx++
        }
        return l
      })
      return { ...m, content: newLines.join("\n") }
    })

    try {
      await fetch(`/api/notes/${memoId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          taskIndex,
          taskCompleted: !currentStatus,
        }),
      })
    } catch {
      toast.error("Failed to update task")
      fetchMemos()
    }
  }

  async function handleTogglePin(memo: MemoItem) {
    const updated = !memo.isPinned
    memos = memos.map((m) => (m.id === memo.id ? { ...m, isPinned: updated } : m))

    try {
      await fetch(`/api/notes/${memo.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isPinned: updated }),
      })
      toast.success(updated ? "Pinned to top" : "Unpinned")
    } catch {
      toast.error("Failed to update pin")
      fetchMemos()
    }
  }

  async function handleDelete(id: string) {
    if (!confirm("Are you sure you want to delete this note?")) return
    memos = memos.filter((m) => m.id !== id)

    try {
      await fetch(`/api/notes/${id}`, { method: "DELETE" })
      toast.success("Note deleted")
    } catch {
      toast.error("Failed to delete note")
      fetchMemos()
    }
  }

  function startEdit(memo: MemoItem) {
    editingId = memo.id
    editContent = memo.content
  }

  async function saveEdit(id: string) {
    if (!editContent.trim()) return
    try {
      const res = await fetch(`/api/notes/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: editContent.trim() }),
      })
      if (!res.ok) throw new Error()
      const data = await res.json()
      memos = memos.map((m) => (m.id === id ? data.memo : m))
      editingId = null
      toast.success("Updated!")
    } catch {
      toast.error("Failed to update")
    }
  }

  // Quick toolbar helpers
  function insertTag(tag: string) {
    newContent = newContent + (newContent.endsWith(" ") || !newContent ? "" : " ") + `#${tag} `
  }

  function insertChecklist() {
    newContent = newContent + (newContent.endsWith("\n") || !newContent ? "" : "\n") + "- [ ] "
  }

  function insertCodeBlock() {
    newContent = newContent + "\n```\n\n```\n"
  }

  function formatRelativeDate(isoStr: string | Date): string {
    const d = new Date(isoStr)
    const now = new Date()
    const diffSec = Math.floor((now.getTime() - d.getTime()) / 1000)

    if (diffSec < 60) return "Just now"
    if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`
    if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`
    if (diffSec < 86400 * 7) return `${Math.floor(diffSec / 86400)}d ago`

    return d.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: d.getFullYear() !== now.getFullYear() ? "numeric" : undefined,
    })
  }

  // Extract URLs for link preview cards
  function extractUrls(text: string): string[] {
    const urlRegex = /(https?:\/\/[^\s<]+)/g
    const matches = text.match(urlRegex)
    return matches ? Array.from(new Set(matches)) : []
  }

  // Draft Article with Lily helper
  function triggerDraftWithLily(memo: MemoItem) {
    const url = `/dash/content/new?type=article&memo_source=${memo.id}`
    window.open(url, "_blank")
  }
</script>

<div class="notes-container">
  <!-- Top App Bar -->
  <header class="notes-header">
    <div class="header-left">
      <h1 class="header-title">Notes <span>{memos.length}</span></h1>
      <span class="private-badge" aria-label="100% Private Notes">🔒 Private</span>

      <!-- View Switcher Controls -->
      <div class="view-switcher" role="radiogroup" aria-label="View Layout">
        <button
          type="button"
          class="view-btn"
          class:active={viewMode === "single"}
          title="Single Column (Centered)"
          aria-label="Single column layout"
          aria-pressed={viewMode === "single"}
          onclick={() => changeViewMode("single")}
        >
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="3" width="14" height="18" rx="2"/></svg>
          <span>1 Col</span>
        </button>
        <button
          type="button"
          class="view-btn"
          class:active={viewMode === "2-col"}
          title="2 Columns Grid"
          aria-label="2 columns layout"
          aria-pressed={viewMode === "2-col"}
          onclick={() => changeViewMode("2-col")}
        >
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="8" height="18" rx="2"/><rect x="13" y="3" width="8" height="18" rx="2"/></svg>
          <span>2 Col</span>
        </button>
        <button
          type="button"
          class="view-btn"
          class:active={viewMode === "3-col"}
          title="3 Columns Grid"
          aria-label="3 columns layout"
          aria-pressed={viewMode === "3-col"}
          onclick={() => changeViewMode("3-col")}
        >
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="3" width="5.5" height="18" rx="1.5"/><rect x="9.25" y="3" width="5.5" height="18" rx="1.5"/><rect x="16.5" y="3" width="5.5" height="18" rx="1.5"/></svg>
          <span>3 Col</span>
        </button>
        <button
          type="button"
          class="view-btn"
          class:active={viewMode === "auto"}
          title="Auto Responsive Masonry Grid"
          aria-label="Auto responsive grid layout"
          aria-pressed={viewMode === "auto"}
          onclick={() => changeViewMode("auto")}
        >
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/></svg>
          <span>Auto</span>
        </button>
      </div>
    </div>

    <div class="header-right">
      {#if canInstall}
        <button class="install-btn" onclick={handleInstallApp}>
          📲 Install App
        </button>
      {/if}
      <div class="search-box">
        <input
          type="text"
          placeholder="Search notes..."
          aria-label="Search notes"
          bind:value={searchQuery}
        />
        {#if searchQuery}
          <button
            class="clear-search"
            aria-label="Clear search query"
            onclick={() => (searchQuery = "")}
          >
            ✕
          </button>
        {/if}
      </div>
    </div>
  </header>

  <!-- Heatmap Strip -->
  {#if Object.keys(stats.heatmap).length > 0}
    <div class="heatmap-section">
      <div class="heatmap-header">
        <span>Activity & Streaks</span>
        {#if activeDate}
          <button
            class="filter-chip active"
            aria-label="Remove date filter {activeDate}"
            onclick={() => (activeDate = null)}
          >
            <span>Date: {activeDate}</span>
            <span class="chip-remove" aria-hidden="true">✕</span>
          </button>
        {/if}
      </div>
      <div class="heatmap-grid" role="region" aria-label="Activity heatmap">
        {#each Object.entries(stats.heatmap).slice(-45) as [date, count]}
          <button
            class="heatmap-cell"
            class:selected={activeDate === date}
            data-count={count}
            aria-label="{date}: {count} notes"
            title="{date}: {count} notes"
            onclick={() => (activeDate = activeDate === date ? null : date)}
          ></button>
        {/each}
      </div>
    </div>
  {/if}

  <!-- Main 2-Column Layout -->
  <div class="notes-layout">
    <!-- Left / Center: Composer & Feed -->
    <main class="feed-column">
      <!-- Composer Box -->
      <div class="composer-card">
        <textarea
          class="composer-input"
          placeholder="What's on your mind? (Markdown, #tags, links...)"
          aria-label="Write a note"
          rows="3"
          value={newContent}
          oninput={(e) => handleDraftChange((e.target as HTMLTextAreaElement).value)}
          onkeydown={handleKeydown}
        ></textarea>

        <div class="composer-footer">
          <div class="composer-toolbar">
            <button
              type="button"
              class="tool-btn"
              title="Add Task Checkbox"
              aria-label="Add task checkbox"
              onclick={insertChecklist}
            >
              ☑️ Task
            </button>
            <button
              type="button"
              class="tool-btn"
              title="Add Code Block"
              aria-label="Add code block"
              onclick={insertCodeBlock}
            >
              {`</>`} Code
            </button>
            <button
              type="button"
              class="tool-btn"
              title="Add Hashtag"
              aria-label="Add hashtag idea"
              onclick={() => insertTag("idea")}
            >
              # Tag
            </button>
          </div>

          <div class="composer-actions">
            <span class="hint">⌘+Enter</span>
            <button
              type="button"
              class="submit-btn"
              disabled={!newContent.trim() || isSubmitting}
              onclick={handleCreate}
            >
              {isSubmitting ? "Saving..." : "Save Note"}
            </button>
          </div>
        </div>
      </div>

      <!-- Active Filters Bar (High Contrast Accessible Styling) -->
      {#if activeTag || activeSpace || activeDate || searchQuery}
        <div class="active-filters" role="region" aria-label="Active filters">
          <span class="filter-label">Filtering by:</span>
          {#if activeTag}
            <button
              class="filter-chip"
              aria-label="Remove tag filter #{activeTag}"
              onclick={() => (activeTag = null)}
            >
              <span class="chip-text">#{activeTag}</span>
              <span class="chip-remove" aria-hidden="true">✕</span>
            </button>
          {/if}
          {#if activeSpace}
            <button
              class="filter-chip"
              aria-label="Remove space filter {activeSpace}"
              onclick={() => (activeSpace = null)}
            >
              <span class="chip-text">Space: {activeSpace}</span>
              <span class="chip-remove" aria-hidden="true">✕</span>
            </button>
          {/if}
          {#if activeDate}
            <button
              class="filter-chip"
              aria-label="Remove date filter {activeDate}"
              onclick={() => (activeDate = null)}
            >
              <span class="chip-text">Date: {activeDate}</span>
              <span class="chip-remove" aria-hidden="true">✕</span>
            </button>
          {/if}
          {#if searchQuery}
            <button
              class="filter-chip"
              aria-label="Remove search filter {searchQuery}"
              onclick={() => (searchQuery = "")}
            >
              <span class="chip-text">"{searchQuery}"</span>
              <span class="chip-remove" aria-hidden="true">✕</span>
            </button>
          {/if}
          <button
            class="clear-all-btn"
            aria-label="Clear all active filters"
            onclick={() => {
              activeTag = null
              activeSpace = null
              activeDate = null
              searchQuery = ""
            }}
          >
            Clear all
          </button>
        </div>
      {/if}

      <!-- Feed List with Dynamic View Modes -->
      <div class="notes-feed view-{viewMode}">
        {#if isLoading}
          <div class="empty-state">Loading notes...</div>
        {:else if filteredMemos().length === 0}
          <div class="empty-state">No notes found. Create your first note above! 🌸</div>
        {:else}
          {#each filteredMemos() as memo (memo.id)}
            <article class="memo-card" class:pinned={memo.isPinned}>
              <!-- Header -->
              <div class="memo-header">
                <div class="memo-meta">
                  <span class="memo-time">{formatRelativeDate(memo.createdAt)}</span>
                  {#if memo.space}
                    <span class="space-badge">{memo.space}</span>
                  {/if}
                  {#if memo.isPinned}
                    <span class="pin-badge">📌 Pinned</span>
                  {/if}
                </div>

                <div class="memo-menu">
                  <button
                    class="action-btn"
                    title={memo.isPinned ? "Unpin note" : "Pin note to top"}
                    aria-label={memo.isPinned ? "Unpin" : "Pin"}
                    onclick={() => handleTogglePin(memo)}
                  >
                    📌
                  </button>
                  <button
                    class="action-btn article-btn"
                    title="Draft Article with Lily"
                    aria-label="Draft Article with Lily"
                    onclick={() => triggerDraftWithLily(memo)}
                  >
                    🌸 Article
                  </button>
                  <button
                    class="action-btn"
                    title="Edit Note"
                    aria-label="Edit note"
                    onclick={() => startEdit(memo)}
                  >
                    ✏️
                  </button>
                  <button
                    class="action-btn delete"
                    title="Delete Note"
                    aria-label="Delete note"
                    onclick={() => handleDelete(memo.id)}
                  >
                    🗑️
                  </button>
                </div>
              </div>

              <!-- Body / Content (Full Markdown Rendering) -->
              {#if editingId === memo.id}
                <div class="edit-area">
                  <textarea bind:value={editContent} rows="5" aria-label="Edit note content"></textarea>
                  <div class="edit-actions">
                    <button class="cancel-btn" onclick={() => (editingId = null)}>Cancel</button>
                    <button class="save-btn" onclick={() => saveEdit(memo.id)}>Save</button>
                  </div>
                </div>
              {:else}
                <!-- svelte-ignore a11y_click_events_have_key_events -->
                <!-- svelte-ignore a11y_no_static_element_interactions -->
                <div
                  class="memo-html-content"
                  onclick={(e) => handleContentClick(e, memo)}
                >
                  {@html renderMemoHtml(memo.content)}
                </div>

                <!-- URL link cards preview if any -->
                {#each extractUrls(memo.content) as url}
                  <a href={url} target="_blank" rel="noopener noreferrer" class="link-card">
                    <span class="link-icon" aria-hidden="true">🔗</span>
                    <span class="link-url">{url}</span>
                  </a>
                {/each}

                <!-- Tags footer -->
                {#if (memo.metadata as any)?.tags && (memo.metadata as any).tags.length > 0}
                  <div class="memo-tags">
                    {#each (memo.metadata as any).tags as tag}
                      <button
                        class="tag-pill"
                        class:selected={activeTag === tag}
                        aria-label="Filter by #{tag}"
                        onclick={() => (activeTag = activeTag === tag ? null : tag)}
                      >
                        #{tag}
                      </button>
                    {/each}
                  </div>
                {/if}
              {/if}
            </article>
          {/each}
        {/if}
      </div>
    </main>

    <!-- Right Sidebar: Tags & Spaces -->
    <aside class="sidebar-column">
      <!-- Spaces -->
      {#if stats.spaces.length > 0}
        <div class="sidebar-card">
          <h2 class="sidebar-title">Spaces</h2>
          <div class="space-list">
            <button
              class="space-item"
              class:active={activeSpace === null}
              onclick={() => (activeSpace = null)}
            >
              All Spaces
            </button>
            {#each stats.spaces as sp}
              <button
                class="space-item"
                class:active={activeSpace === sp.name}
                onclick={() => (activeSpace = activeSpace === sp.name ? null : sp.name)}
              >
                <span>{sp.name}</span>
                <span class="count">{sp.count}</span>
              </button>
            {/each}
          </div>
        </div>
      {/if}

      <!-- Tags Cloud -->
      <div class="sidebar-card">
        <h2 class="sidebar-title">Tags ({stats.tags.length})</h2>
        <div class="tags-cloud">
          {#each stats.tags as t}
            <button
              class="tag-badge"
              class:active={activeTag === t.name}
              aria-label="Filter by tag #{t.name} ({t.count})"
              onclick={() => (activeTag = activeTag === t.name ? null : t.name)}
            >
              <span>#{t.name}</span>
              <span class="tag-count">{t.count}</span>
            </button>
          {/each}
        </div>
      </div>
    </aside>
  </div>
</div>

<style>
  .notes-container {
    max-width: 1300px;
    margin: 0 auto;
    padding: 1.5rem 1rem 4rem;
    font-family: var(--font-sans, system-ui, sans-serif);
    color: var(--color-primary, #0f172a);
  }

  /* Header */
  .notes-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    flex-wrap: wrap;
    gap: 1rem;
    margin-bottom: 1.5rem;
  }

  .header-left {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.75rem;
  }

  .header-title {
    font-size: 1.75rem;
    font-weight: 700;
    margin: 0;
    display: flex;
    align-items: center;
    gap: 0.5rem;
    color: inherit;
  }

  .header-title span {
    font-size: 0.85rem;
    font-weight: 600;
    padding: 0.15rem 0.55rem;
    background: color-mix(in srgb, var(--color-primary, #0f172a) 8%, transparent);
    border-radius: 9999px;
    color: var(--color-secondary, #475569);
  }

  .private-badge {
    font-size: 0.8rem;
    font-weight: 600;
    padding: 0.2rem 0.65rem;
    background: rgba(16, 185, 129, 0.15);
    color: #047857;
    border-radius: 9999px;
    border: 1px solid rgba(16, 185, 129, 0.3);
  }

  /* View Switcher */
  .view-switcher {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    background: color-mix(in srgb, var(--color-secondary, #64748b) 12%, transparent);
    padding: 3px;
    border-radius: 8px;
    margin-left: 0.5rem;
  }

  .view-btn,
  button.view-btn {
    display: inline-flex !important;
    align-items: center !important;
    gap: 0.3rem !important;
    padding: 0.25rem 0.55rem !important;
    font-size: 0.75rem !important;
    font-weight: 600 !important;
    font-family: inherit !important;
    line-height: 1 !important;
    border: none !important;
    border-radius: 6px !important;
    background: transparent !important;
    color: var(--color-secondary, #475569) !important;
    cursor: pointer !important;
    transition: all 0.15s ease !important;
    white-space: nowrap !important;
  }

  .view-btn:hover,
  button.view-btn:hover {
    color: var(--color-primary, #0f172a) !important;
    background: rgba(0, 0, 0, 0.05) !important;
  }

  .view-btn.active,
  button.view-btn.active {
    background: var(--color-surface, #ffffff) !important;
    color: #0284c7 !important;
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.12) !important;
  }

  :global(html[data-theme="dark"]) .view-btn.active,
  :global(html[data-theme="dark"]) button.view-btn.active,
  :global(html.dark) .view-btn.active,
  :global(html.dark) button.view-btn.active {
    background: #1e293b !important;
    color: #38bdf8 !important;
  }

  .header-right {
    display: flex;
    align-items: center;
    gap: 0.75rem;
  }

  .install-btn {
    padding: 0.4rem 0.85rem;
    background: #0284c7;
    color: white;
    font-size: 0.85rem;
    font-weight: 600;
    border-radius: 8px;
    border: none;
    cursor: pointer;
    transition: opacity 0.2s;
  }
  .install-btn:hover {
    opacity: 0.9;
  }

  .search-box {
    position: relative;
  }

  .search-box input {
    padding: 0.45rem 1.75rem 0.45rem 0.85rem;
    font-size: 0.875rem;
    border-radius: 8px;
    border: 1px solid var(--color-border, #cbd5e1);
    background: var(--color-surface, #ffffff);
    color: inherit;
    outline: none;
  }

  .clear-search {
    position: absolute;
    right: 6px;
    top: 50%;
    transform: translateY(-50%);
    background: none;
    border: none;
    cursor: pointer;
    color: var(--color-secondary, #64748b);
  }

  /* Heatmap */
  .heatmap-section {
    background: var(--color-surface, #ffffff);
    border: 1px solid var(--color-border, #e2e8f0);
    border-radius: 12px;
    padding: 0.75rem 1rem;
    margin-bottom: 1.5rem;
  }

  .heatmap-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    font-size: 0.8rem;
    font-weight: 600;
    color: var(--color-secondary, #64748b);
    margin-bottom: 0.5rem;
  }

  .heatmap-grid {
    display: flex;
    gap: 4px;
    overflow-x: auto;
    padding-bottom: 4px;
  }

  .heatmap-cell {
    width: 14px;
    height: 14px;
    border-radius: 3px;
    border: 1px solid rgba(0, 0, 0, 0.05);
    background: color-mix(in srgb, var(--color-secondary, #64748b) 12%, transparent);
    cursor: pointer;
    flex-shrink: 0;
  }

  .heatmap-cell[data-count="1"] { background: #bbf7d0; }
  .heatmap-cell[data-count="2"] { background: #86efac; }
  .heatmap-cell[data-count="3"] { background: #4ade80; }
  .heatmap-cell[data-count="4"], .heatmap-cell[data-count="5"] { background: #22c55e; }
  .heatmap-cell[data-count="6"], .heatmap-cell[data-count="7"], .heatmap-cell[data-count="8"] { background: #15803d; }
  .heatmap-cell.selected {
    outline: 2px solid #0284c7;
  }

  /* Layout */
  .notes-layout {
    display: grid;
    grid-template-columns: 1fr;
    gap: 1.5rem;
  }

  @media (min-width: 960px) {
    .notes-layout {
      grid-template-columns: 1fr 280px;
    }
  }

  /* Composer */
  .composer-card {
    background: var(--color-surface, #ffffff);
    border: 1px solid var(--color-border, #e2e8f0);
    border-radius: 12px;
    padding: 1rem;
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.04);
    margin-bottom: 1.5rem;
  }

  .composer-input {
    width: 100%;
    border: none;
    outline: none;
    resize: vertical;
    font-size: 0.95rem;
    font-family: inherit;
    color: inherit;
    background: transparent;
    min-height: 80px;
  }

  .composer-footer {
    display: flex;
    justify-content: space-between;
    align-items: center;
    border-top: 1px solid var(--color-border, #f1f5f9);
    padding-top: 0.75rem;
    margin-top: 0.5rem;
  }

  .composer-toolbar {
    display: flex;
    gap: 0.4rem;
  }

  .tool-btn {
    padding: 0.3rem 0.6rem;
    font-size: 0.8rem;
    background: color-mix(in srgb, var(--color-secondary, #64748b) 8%, transparent);
    border: 1px solid var(--color-border, #e2e8f0);
    border-radius: 6px;
    color: var(--color-primary, #1e293b);
    cursor: pointer;
  }

  .composer-actions {
    display: flex;
    align-items: center;
    gap: 0.6rem;
  }

  .hint {
    font-size: 0.75rem;
    color: var(--color-secondary, #64748b);
  }

  .submit-btn {
    padding: 0.45rem 1rem;
    font-size: 0.875rem;
    font-weight: 600;
    background: #0284c7;
    color: white;
    border: none;
    border-radius: 8px;
    cursor: pointer;
  }
  .submit-btn:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  /* Active Filters Bar (High Contrast Accessible) */
  .active-filters {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.5rem;
    margin-bottom: 1.25rem;
    padding: 0.6rem 0.85rem;
    background: color-mix(in srgb, var(--color-secondary, #64748b) 6%, transparent);
    border: 1px solid var(--color-border, #e2e8f0);
    border-radius: 8px;
  }

  .filter-label {
    font-size: 0.85rem;
    font-weight: 600;
    color: var(--color-primary, #0f172a);
    margin-right: 0.25rem;
  }

  .filter-chip,
  button.filter-chip {
    display: inline-flex !important;
    align-items: center !important;
    gap: 0.4rem !important;
    padding: 0.25rem 0.75rem !important;
    font-size: 0.85rem !important;
    font-weight: 600 !important;
    font-family: inherit !important;
    line-height: 1.4 !important;
    border-radius: 9999px !important;
    border: 1px solid #0284c7 !important;
    background: #e0f2fe !important;
    color: #0369a1 !important;
    cursor: pointer !important;
    transition: all 0.15s ease !important;
    white-space: nowrap !important;
  }

  .filter-chip:hover,
  button.filter-chip:hover {
    background: #bae6fd !important;
    color: #0c4a6e !important;
    border-color: #0284c7 !important;
  }

  .filter-chip.active,
  button.filter-chip.active {
    background: #0284c7 !important;
    color: #ffffff !important;
    border-color: #0369a1 !important;
  }

  .chip-text {
    color: inherit !important;
    font-weight: 600 !important;
  }

  .chip-remove {
    font-size: 0.8rem !important;
    font-weight: 700 !important;
    color: inherit !important;
    opacity: 0.85 !important;
  }

  .clear-all-btn,
  button.clear-all-btn {
    display: inline-flex !important;
    align-items: center !important;
    background: transparent !important;
    border: none !important;
    padding: 0.25rem 0.5rem !important;
    color: #b91c1c !important;
    font-weight: 600 !important;
    font-size: 0.85rem !important;
    cursor: pointer !important;
    text-decoration: underline !important;
    transition: color 0.15s ease !important;
  }

  .clear-all-btn:hover,
  button.clear-all-btn:hover {
    color: #7f1d1d !important;
    background: transparent !important;
  }

  /* Dark mode overrides for filter chip */
  :global(html[data-theme="dark"]) .filter-chip,
  :global(html[data-theme="dark"]) button.filter-chip,
  :global(html.dark) .filter-chip,
  :global(html.dark) button.filter-chip {
    background: #0c4a6e !important;
    color: #e0f2fe !important;
    border-color: #38bdf8 !important;
  }

  :global(html[data-theme="dark"]) .filter-chip:hover,
  :global(html[data-theme="dark"]) button.filter-chip:hover,
  :global(html.dark) .filter-chip:hover,
  :global(html.dark) button.filter-chip:hover {
    background: #075985 !important;
    color: #ffffff !important;
  }

  :global(html[data-theme="dark"]) .clear-all-btn,
  :global(html[data-theme="dark"]) button.clear-all-btn,
  :global(html.dark) .clear-all-btn,
  :global(html.dark) button.clear-all-btn {
    color: #f87171 !important;
  }
  :global(html[data-theme="dark"]) .clear-all-btn:hover,
  :global(html[data-theme="dark"]) button.clear-all-btn:hover,
  :global(html.dark) .clear-all-btn:hover,
  :global(html.dark) button.clear-all-btn:hover {
    color: #fca5a5 !important;
  }

  /* Feed Layouts (Multiple Views with CSS Column Masonry) */
  .notes-feed {
    width: 100%;
  }

  .notes-feed.view-single {
    column-count: 1;
    max-width: 720px;
    margin: 0 auto;
  }

  .notes-feed.view-2-col {
    column-count: 1;
    column-gap: 1rem;
  }
  @media (min-width: 680px) {
    .notes-feed.view-2-col {
      column-count: 2;
    }
  }

  .notes-feed.view-3-col {
    column-count: 1;
    column-gap: 1rem;
  }
  @media (min-width: 680px) {
    .notes-feed.view-3-col {
      column-count: 2;
    }
  }
  @media (min-width: 1100px) {
    .notes-feed.view-3-col {
      column-count: 3;
    }
  }

  .notes-feed.view-auto {
    column-width: 320px;
    column-gap: 1rem;
  }

  /* Memo Card */
  .memo-card {
    display: inline-block;
    width: 100%;
    margin-bottom: 1rem;
    break-inside: avoid;
    box-sizing: border-box;
    background: var(--color-surface, #ffffff);
    border: 1px solid var(--color-border, #e2e8f0);
    border-radius: 12px;
    padding: 1.15rem;
    transition: box-shadow 0.2s, transform 0.15s;
    vertical-align: top;
  }
  .memo-card:hover {
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.06);
  }
  .memo-card.pinned {
    border-left: 4px solid #0284c7;
    background: color-mix(in srgb, #0284c7 3%, var(--color-surface, #ffffff));
  }

  .memo-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 0.75rem;
  }

  .memo-meta {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.45rem;
    font-size: 0.8rem;
    color: var(--color-secondary, #64748b);
  }

  .space-badge {
    background: #e0f2fe;
    color: #0369a1;
    padding: 0.1rem 0.45rem;
    border-radius: 4px;
    font-weight: 600;
    font-size: 0.75rem;
  }

  .pin-badge {
    color: #0284c7;
    font-weight: 700;
  }

  .memo-menu {
    display: flex;
    align-items: center;
    gap: 0.2rem;
    opacity: 0.7;
    transition: opacity 0.2s;
  }
  .memo-card:hover .memo-menu {
    opacity: 1;
  }

  .action-btn,
  button.action-btn {
    display: inline-flex !important;
    align-items: center !important;
    justify-content: center !important;
    background: transparent !important;
    border: none !important;
    cursor: pointer !important;
    padding: 0.25rem 0.4rem !important;
    font-size: 0.85rem !important;
    border-radius: 6px !important;
    color: inherit !important;
    transition: background 0.15s ease !important;
  }
  .action-btn:hover,
  button.action-btn:hover {
    background: color-mix(in srgb, var(--color-secondary, #64748b) 12%, transparent) !important;
  }

  .article-btn,
  button.article-btn {
    font-size: 0.75rem !important;
    font-weight: 600 !important;
    color: #be185d !important;
    background: #fdf2f8 !important;
    border-radius: 6px !important;
    padding: 0.2rem 0.45rem !important;
  }
  .article-btn:hover,
  button.article-btn:hover {
    background: #fce7f3 !important;
  }

  /* Full Markdown HTML Content Styling */
  .memo-html-content {
    font-size: 0.95rem;
    line-height: 1.65;
    color: var(--color-primary, #0f172a);
    word-break: break-word;
  }

  :global(.memo-html-content h1),
  :global(.memo-html-content h2),
  :global(.memo-html-content h3),
  :global(.memo-html-content h4) {
    margin: 0.6rem 0 0.4rem;
    font-weight: 700;
    color: inherit;
    line-height: 1.3;
  }
  :global(.memo-html-content h1) { font-size: 1.25rem; }
  :global(.memo-html-content h2) { font-size: 1.15rem; }
  :global(.memo-html-content h3) { font-size: 1.05rem; }

  :global(.memo-html-content p) {
    margin: 0.4rem 0;
  }

  :global(.memo-html-content ul),
  :global(.memo-html-content ol) {
    margin: 0.4rem 0;
    padding-left: 1.3rem;
  }

  :global(.memo-html-content li) {
    margin: 0.2rem 0;
  }

  /* GFM Tables */
  :global(.memo-html-content table) {
    width: 100%;
    border-collapse: collapse;
    margin: 0.75rem 0;
    font-size: 0.875rem;
    display: block;
    overflow-x: auto;
  }
  :global(.memo-html-content th),
  :global(.memo-html-content td) {
    border: 1px solid var(--color-border, #cbd5e1);
    padding: 0.45rem 0.75rem;
    text-align: left;
  }
  :global(.memo-html-content th) {
    background: color-mix(in srgb, var(--color-secondary, #64748b) 12%, transparent);
    font-weight: 600;
  }
  :global(.memo-html-content tr:nth-child(even)) {
    background: color-mix(in srgb, var(--color-secondary, #64748b) 4%, transparent);
  }

  /* Interactive Task Checkboxes & Lists */
  :global(.memo-html-content ul:has(input.task-checkbox)) {
    list-style: none !important;
    padding-left: 0.25rem !important;
  }
  :global(.memo-html-content li:has(input.task-checkbox)) {
    list-style: none !important;
    display: flex;
    align-items: baseline;
    gap: 0.45rem;
    margin: 0.3rem 0;
  }
  :global(.memo-html-content li:has(input.task-checkbox:checked)) {
    text-decoration: line-through;
    opacity: 0.65;
  }
  :global(.memo-html-content input.task-checkbox) {
    width: 16px;
    height: 16px;
    cursor: pointer;
    vertical-align: middle;
    margin-right: 0.35rem;
    accent-color: #0284c7;
    flex-shrink: 0;
  }

  /* Blockquotes */
  :global(.memo-html-content blockquote) {
    margin: 0.6rem 0;
    padding: 0.4rem 0.85rem;
    border-left: 4px solid #0284c7;
    background: color-mix(in srgb, #0284c7 6%, transparent);
    border-radius: 0 6px 6px 0;
    color: var(--color-secondary, #475569);
    font-style: italic;
  }

  /* Code block & Inline code */
  :global(.memo-html-content code) {
    font-family: var(--font-mono, "SFMono-Regular", Consolas, monospace);
    font-size: 0.85em;
    padding: 0.15rem 0.4rem;
    border-radius: 4px;
    background: color-mix(in srgb, var(--color-secondary, #64748b) 12%, transparent);
  }

  :global(.memo-html-content pre) {
    margin: 0.6rem 0;
    padding: 0.85rem 1rem;
    border-radius: 8px;
    background: #0f172a;
    color: #f8fafc;
    overflow-x: auto;
    font-size: 0.85rem;
    line-height: 1.5;
  }
  :global(.memo-html-content pre code) {
    background: transparent;
    padding: 0;
    color: inherit;
    font-size: inherit;
  }
  :global(html[data-theme="dark"]) :global(.memo-html-content pre),
  :global(html.dark) :global(.memo-html-content pre) {
    background: #020617;
    border: 1px solid #1e293b;
  }

  /* Strikethrough */
  :global(.memo-html-content del),
  :global(.memo-html-content s) {
    text-decoration: line-through;
    opacity: 0.7;
  }

  /* Images */
  :global(.memo-html-content img) {
    max-width: 100%;
    height: auto;
    border-radius: 8px;
    margin: 0.5rem 0;
    border: 1px solid var(--color-border, #e2e8f0);
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.08);
  }

  /* Horizontal Rules */
  :global(.memo-html-content hr) {
    border: none;
    border-top: 1px solid var(--color-border, #e2e8f0);
    margin: 1rem 0;
  }

  /* Links */
  :global(.memo-html-content a.memo-link) {
    color: #0284c7;
    text-decoration: underline;
    font-weight: 500;
    word-break: break-all;
  }
  :global(.memo-html-content a.memo-link:hover) {
    color: #0369a1;
  }

  /* Inline Hashtag Pills */
  :global(.memo-html-content button.inline-tag-pill) {
    display: inline-flex !important;
    align-items: center !important;
    padding: 0.1rem 0.45rem !important;
    font-size: 0.8rem !important;
    font-weight: 600 !important;
    font-family: inherit !important;
    border-radius: 9999px !important;
    border: 1px solid #cbd5e1 !important;
    background: #f1f5f9 !important;
    color: #0369a1 !important;
    cursor: pointer !important;
    vertical-align: middle !important;
    margin: 0 0.15rem !important;
    transition: all 0.15s ease !important;
    line-height: 1.3 !important;
  }

  :global(.memo-html-content button.inline-tag-pill:hover) {
    background: #e0f2fe !important;
    border-color: #0284c7 !important;
    color: #0c4a6e !important;
  }

  :global(html[data-theme="dark"]) :global(.memo-html-content button.inline-tag-pill),
  :global(html.dark) :global(.memo-html-content button.inline-tag-pill) {
    background: #1e293b !important;
    border-color: #334155 !important;
    color: #38bdf8 !important;
  }

  /* Link Preview Cards */
  .link-card {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    margin: 0.5rem 0;
    padding: 0.45rem 0.75rem;
    border-radius: 8px;
    background: color-mix(in srgb, var(--color-secondary, #64748b) 6%, transparent);
    border: 1px solid var(--color-border, #e2e8f0);
    text-decoration: none;
    color: #0284c7;
    font-size: 0.85rem;
    overflow: hidden;
  }
  .link-url {
    text-overflow: ellipsis;
    overflow: hidden;
    white-space: nowrap;
    font-weight: 500;
  }

  /* Tags in Footer */
  .memo-tags {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
    margin-top: 0.75rem;
  }

  .tag-pill,
  button.tag-pill {
    display: inline-flex !important;
    align-items: center !important;
    font-size: 0.75rem !important;
    font-weight: 600 !important;
    font-family: inherit !important;
    padding: 0.15rem 0.5rem !important;
    background: #f1f5f9 !important;
    border: 1px solid #cbd5e1 !important;
    border-radius: 9999px !important;
    color: #334155 !important;
    cursor: pointer !important;
    line-height: 1.3 !important;
    transition: all 0.15s ease !important;
  }
  .tag-pill:hover,
  button.tag-pill:hover {
    background: #e2e8f0 !important;
    color: #0f172a !important;
  }
  .tag-pill.selected,
  button.tag-pill.selected {
    background: #0284c7 !important;
    color: #ffffff !important;
    border-color: #0284c7 !important;
  }

  /* Edit Area */
  .edit-area textarea {
    width: 100%;
    padding: 0.5rem;
    border-radius: 8px;
    border: 1px solid var(--color-border, #cbd5e1);
    font-family: inherit;
    font-size: 0.95rem;
    color: inherit;
    background: var(--color-surface, #ffffff);
  }
  .edit-actions {
    display: flex;
    justify-content: flex-end;
    gap: 0.5rem;
    margin-top: 0.5rem;
  }
  .cancel-btn,
  button.cancel-btn,
  .save-btn,
  button.save-btn {
    padding: 0.35rem 0.75rem !important;
    font-size: 0.8rem !important;
    border-radius: 6px !important;
    cursor: pointer !important;
  }
  .cancel-btn,
  button.cancel-btn {
    background: #f1f5f9 !important;
    border: 1px solid #cbd5e1 !important;
    color: #334155 !important;
  }
  .save-btn,
  button.save-btn {
    background: #0284c7 !important;
    color: #ffffff !important;
    border: none !important;
    font-weight: 600 !important;
  }

  /* Sidebar */
  .sidebar-column {
    display: flex;
    flex-direction: column;
    gap: 1.25rem;
  }

  .sidebar-card {
    background: var(--color-surface, #ffffff);
    border: 1px solid var(--color-border, #e2e8f0);
    border-radius: 12px;
    padding: 1rem;
  }

  .sidebar-title {
    font-size: 0.9rem;
    font-weight: 700;
    margin: 0 0 0.75rem;
    color: var(--color-primary, #0f172a);
  }

  .space-list {
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
  }

  .space-item,
  button.space-item {
    display: flex !important;
    justify-content: space-between !important;
    align-items: center !important;
    width: 100% !important;
    padding: 0.4rem 0.6rem !important;
    border-radius: 6px !important;
    border: none !important;
    background: transparent !important;
    cursor: pointer !important;
    font-size: 0.85rem !important;
    font-family: inherit !important;
    color: var(--color-primary, #0f172a) !important;
    text-align: left !important;
    transition: background 0.15s ease !important;
  }
  .space-item:hover,
  button.space-item:hover,
  .space-item.active,
  button.space-item.active {
    background: color-mix(in srgb, var(--color-secondary, #64748b) 12%, transparent) !important;
    font-weight: 600 !important;
  }
  .space-item .count {
    font-size: 0.75rem !important;
    color: var(--color-secondary, #64748b) !important;
  }

  .tags-cloud {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
  }

  .tag-badge,
  button.tag-badge {
    display: inline-flex !important;
    align-items: center !important;
    gap: 0.3rem !important;
    font-size: 0.8rem !important;
    font-weight: 500 !important;
    font-family: inherit !important;
    padding: 0.25rem 0.55rem !important;
    border-radius: 8px !important;
    border: 1px solid var(--color-border, #e2e8f0) !important;
    background: color-mix(in srgb, var(--color-secondary, #64748b) 6%, transparent) !important;
    cursor: pointer !important;
    color: var(--color-primary, #0f172a) !important;
    line-height: 1.3 !important;
    transition: all 0.15s ease !important;
  }
  .tag-badge:hover,
  button.tag-badge:hover,
  .tag-badge.active,
  button.tag-badge.active {
    background: #0284c7 !important;
    color: #ffffff !important;
    border-color: #0284c7 !important;
  }
  .tag-count {
    font-size: 0.7rem !important;
    opacity: 0.8 !important;
    color: inherit !important;
  }

  .empty-state {
    padding: 3rem 1rem;
    text-align: center;
    color: var(--color-secondary, #64748b);
    font-size: 0.95rem;
    grid-column: 1 / -1;
  }
</style>
