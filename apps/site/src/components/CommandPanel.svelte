<script lang="ts">
  import { Command, Dialog } from "bits-ui"
  import { onMount } from "svelte"
  import {
    adminLoginUrl,
    currentReturnTo,
    readerLoginUrl,
    readerLogoutUrl,
  } from "../lib/auth/returnTo"
  import {
    LOCALES,
    localeFlag,
    localeLabel,
    withLangParam,
    type Locale,
    type Messages,
  } from "../lib/i18n"
  import { readTheme, THEME_CHANGE_EVENT, toggleTheme, type Theme } from "../lib/theme"
  import { toast } from "../lib/toast"
  import {
    type ClipboardCaptureMode,
    formatClipboardProgressLabel,
    NOTES_CLIPBOARD_EVENT,
    readClipboardContent,
    resolveClipboardPayloadToMarkdown,
    stashClipboardPrefill,
  } from "../lib/notes/clipboard"

  interface ContentHit {
    id: string
    type: string
    slug: string
    title: string
    summary: string | null
    url: string
  }

  interface TagHit {
    id: string
    name: string
    slug: string
    url: string
  }

  interface MyCommentHit {
    id: string
    body: string
    status: string
    createdAt: string
    url: string
    content: { id: string; type: string; slug: string; title: string; url: string }
  }

  interface MyPostHit {
    id: string
    type: string
    slug: string
    title: string
    url: string
    commentCount: number
    latestCommentedAt: string
  }

  interface NavItem {
    href: string
    label: string
    keywords: string[]
  }

  interface PanelAction {
    id: string
    label: string
    keywords: string[]
    meta?: string
    href?: string
    run?: () => void
  }

  interface Props {
    messages: Messages
    locale: Locale
    path: string
    search?: string
    isAdmin?: boolean
    isReader?: boolean
  }

  const {
    messages,
    locale,
    path,
    search: pageSearch = "",
    isAdmin = false,
    isReader = false,
  }: Props = $props()

  const DEBOUNCE_MS = 200
  const MY_COMMENTS_PREVIEW = 8

  let open = $state(false)
  let livePath = $state<string | null>(null)
  let liveSearch = $state<string | null>(null)
  let search = $state("")
  let theme = $state<Theme>("light")
  let contentResults = $state<ContentHit[]>([])
  let tagResults = $state<TagHit[]>([])
  let myComments = $state<MyCommentHit[]>([])
  let myPosts = $state<MyPostHit[]>([])
  let loading = $state(false)
  let activityLoading = $state(false)

  const effectivePagePath = $derived(livePath ?? path)
  const effectivePageSearch = $derived(liveSearch ?? pageSearch)

  function syncLiveSearch() {
    if (typeof window !== "undefined") {
      livePath = window.location.pathname
      liveSearch = window.location.search
    }
  }

  const pages = $derived<NavItem[]>([
    { href: "/", label: messages["nav.feed"], keywords: ["home", "feed", "index"] },
    { href: "/links", label: messages["nav.links"], keywords: ["links"] },
    { href: "/quotes", label: messages["nav.quotes"], keywords: ["quotes"] },
    { href: "/tags", label: messages["nav.tags"], keywords: ["tags"] },
    { href: "/about", label: messages["nav.about"], keywords: ["about"] },
    { href: "/affiliate", label: messages["nav.affiliate"], keywords: ["affiliate"] },
    { href: "/legal", label: messages["nav.legal"], keywords: ["legal"] },
  ])

  const dashItems = $derived<NavItem[]>([
    { href: "/dash", label: "Overview", keywords: ["dash", "dashboard", "overview"] },
    { href: "/dash/posts", label: "All posts", keywords: ["posts", "content", "list"] },
    { href: "/dash/media", label: "Media library", keywords: ["media", "images", "upload"] },
    { href: "/dash/tags", label: "Manage tags", keywords: ["tags", "manage"] },
    { href: "/dash/comments", label: "Moderate comments", keywords: ["comments", "moderate"] },
    { href: "/dash/pages", label: "Edit site pages", keywords: ["pages", "about", "legal", "affiliate"] },
    { href: "/dash/prompts", label: "AI & Prompts", keywords: ["ai", "prompts", "llm", "model"] },
    {
      href: "/dash/tokens",
      label: "API Tokens",
      keywords: ["api", "tokens", "agent", "bearer", "mcp", "key"],
    },
    {
      href: "/dash/settings",
      label: "Settings",
      keywords: ["settings", "analytics", "google", "tracking"],
    },
    {
      href: "/dash/reserved-paths",
      label: "Reserved paths",
      keywords: ["reserved", "paths", "slugs"],
    },
    {
      href: "/",
      label: messages["search.viewSite"],
      keywords: ["view", "site", "home", "public", "front"],
    },
  ])

  function adminSignOut() {
    const form = document.createElement("form")
    form.method = "POST"
    form.action = "/auth/logout"
    document.body.appendChild(form)
    form.submit()
  }

  async function createNoteFromClipboard(mode: ClipboardCaptureMode) {
    if (typeof window === "undefined") return

    if (window.location.pathname === "/notes") {
      window.dispatchEvent(new CustomEvent(NOTES_CLIPBOARD_EVENT, { detail: { mode } }))
      return
    }

    const payload = await readClipboardContent()
    if (payload.unsupported) {
      toast.error("Clipboard access is not supported in this browser.")
      if (mode === "modal") window.location.href = "/notes?new=1"
      return
    }
    if (payload.permissionDenied) {
      toast.error("Clipboard permission denied. Press ⌘V / Ctrl+V to paste manually.")
      if (mode === "modal") window.location.href = "/notes?new=1"
      return
    }
    if (!payload.text && payload.images.length === 0 && payload.htmlImages.length === 0) {
      toast.info("Clipboard is empty.")
      return
    }

    const controller = new AbortController()
    const totalImages = payload.images.length + payload.htmlImages.length
    const hasImages = totalImages > 0
    const pendingToastId =
      hasImages || mode === "quick"
        ? toast.loading(
            hasImages
              ? totalImages === 1
                ? "Uploading clipboard image..."
                : `Uploading clipboard images (0/${totalImages})...`
              : "Saving note from clipboard...",
            hasImages
              ? {
                  action: {
                    label: "Cancel",
                    onClick: () => controller.abort(),
                  },
                }
              : undefined,
          )
        : undefined

    try {
      const resolved = await resolveClipboardPayloadToMarkdown(payload, {
        signal: controller.signal,
        onProgress: (progress) => {
          if (pendingToastId === undefined || progress.cancelled) return
          toast.loading(formatClipboardProgressLabel(progress), {
            id: pendingToastId,
            action: {
              label: "Cancel",
              onClick: () => controller.abort(),
            },
          })
        },
      })
      if (resolved.cancelled) {
        toast.info("Clipboard import cancelled.", { id: pendingToastId })
        return
      }
      const markdown = resolved.markdown
      if (!markdown) {
        if (pendingToastId !== undefined) toast.dismiss(pendingToastId)
        toast.error("Could not extract content from clipboard.")
        return
      }

      if (mode === "modal") {
        if (pendingToastId !== undefined) {
          if (resolved.failedCount > 0) {
            toast.warning(
              `${resolved.failedCount} image(s) kept as original link or skipped.`,
              { id: pendingToastId },
            )
          } else {
            toast.dismiss(pendingToastId)
          }
        }
        stashClipboardPrefill(markdown)
        window.location.href = "/notes?new=1"
        return
      }

      const res = await fetch("/api/notes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          content: markdown,
          visibility: "private",
          isPinned: false,
        }),
      })
      if (!res.ok) throw new Error("Failed to save note")

      const data = (await res.json()) as { memo?: { id: string }; id?: string }
      const createdId = data.memo?.id ?? data.id
      toast.success(
        resolved.failedCount > 0
          ? `Note saved (${resolved.failedCount} image(s) kept as original links).`
          : "Note saved from clipboard!",
        {
          id: pendingToastId,
          action: createdId
            ? {
                label: "Edit",
                onClick: () => {
                  window.location.href = `/notes?edit=${encodeURIComponent(createdId)}`
                },
              }
            : undefined,
        },
      )
    } catch {
      toast.error("Failed to create note from clipboard", { id: pendingToastId })
    }
  }

  const preferenceActions = $derived.by((): PanelAction[] => {
    const themeAction: PanelAction = {
      id: "theme-toggle",
      label:
        theme === "light" ? messages["search.themeToDark"] : messages["search.themeToLight"],
      keywords: ["theme", "dark", "light", "mode", "appearance"],
      run: () => {
        toggleTheme()
      },
    }

    const languageActions: PanelAction[] = LOCALES.filter((code) => code !== locale).map(
      (code) => ({
        id: `lang-${code}`,
        label: messages["search.switchLanguage"].replace("{lang}", localeLabel(code)),
        meta: localeFlag(code),
        href: withLangParam(effectivePagePath, effectivePageSearch, code),
        keywords: [
          "language",
          "lang",
          "locale",
          "en",
          "zh",
          "vi",
          "english",
          "chinese",
          "vietnamese",
          "tiếng việt",
          "tieng viet",
          "中文",
          "ngôn ngữ",
          "语言",
          code,
        ],
      }),
    )

    return [themeAction, ...languageActions]
  })

  const roleActions = $derived.by((): PanelAction[] => {
    const actions: PanelAction[] = []

    if (isAdmin) {
      actions.push(
        {
          id: "new-note-from-clipboard",
          label: "New note from clipboard",
          meta: "Notes",
          keywords: ["create", "note", "memo", "clipboard", "paste", "new", "add"],
          run: () => {
            void createNoteFromClipboard("modal")
          },
        },
        {
          id: "quick-note-from-clipboard",
          label: "Quick save note from clipboard",
          meta: "Private note",
          keywords: ["create", "note", "memo", "clipboard", "paste", "quick", "save", "capture"],
          run: () => {
            void createNoteFromClipboard("quick")
          },
        },
        {
          id: "new-quote",
          href: "/dash/posts/new?type=quote",
          label: "New quote",
          keywords: ["create", "quote", "new", "write", "add"],
        },
        {
          id: "new-post",
          href: "/dash/posts/new?type=post",
          label: "New post",
          keywords: ["create", "post", "new", "write", "add"],
        },
        {
          id: "new-article",
          href: "/dash/posts/new?type=article",
          label: "New article",
          keywords: ["create", "article", "new", "write", "add"],
        },
        {
          id: "new-link",
          href: "/dash/posts/new?type=link",
          label: "New link",
          keywords: ["create", "link", "new", "bookmark", "add"],
        },
        {
          id: "new-image",
          href: "/dash/posts/new?type=image",
          label: "New image",
          keywords: ["create", "image", "photo", "new", "add"],
        },
        {
          id: "new-code",
          href: "/dash/posts/new?type=code",
          label: "New code snippet",
          keywords: ["create", "code", "snippet", "new", "add"],
        },
        {
          id: "new-video",
          href: "/dash/posts/new?type=video",
          label: "New video",
          keywords: ["create", "video", "new", "add"],
        },
      )
    }

    if (isReader) {
      actions.push({
        id: "view-activity",
        href: "/me",
        label: messages["me.viewActivity"],
        keywords: ["my", "activity", "comments", "me", "profile"],
      })
    } else if (!isAdmin) {
      actions.push({
        id: "sign-in",
        href: readerLoginUrl(currentReturnTo(effectivePagePath, effectivePageSearch)),
        label: messages["search.signIn"],
        keywords: ["sign", "in", "login", "comment", "auth"],
      })
    }

    if (!isAdmin) {
      actions.push({
        id: "admin-login",
        href: adminLoginUrl(),
        label: messages["search.adminLogin"],
        keywords: ["admin", "login", "dash", "dashboard"],
      })
    }

    if (isAdmin) {
      actions.push({
        id: "admin-sign-out",
        label: messages["nav.signOut"],
        meta: "Admin",
        keywords: ["sign", "out", "logout", "exit", "admin"],
        run: adminSignOut,
      })
    }

    if (isReader) {
      actions.push({
        id: "reader-sign-out",
        href: readerLogoutUrl(),
        label: messages["nav.signOut"],
        meta: isAdmin ? "Reader" : undefined,
        keywords: ["sign", "out", "logout", "exit"],
      })
    }

    return actions
  })

  function matchesQuery(item: NavItem, q: string): boolean {
    if (!q) return true
    const needle = q.toLowerCase()
    return (
      item.label.toLowerCase().includes(needle) ||
      item.href.toLowerCase().includes(needle) ||
      item.keywords.some((keyword) => keyword.includes(needle))
    )
  }

  function matchesAction(item: PanelAction, q: string): boolean {
    if (!q) return true
    const needle = q.toLowerCase()
    return (
      item.label.toLowerCase().includes(needle) ||
      (item.href != null && item.href.toLowerCase().includes(needle)) ||
      (item.meta != null && item.meta.toLowerCase().includes(needle)) ||
      item.keywords.some((keyword) => keyword.includes(needle))
    )
  }

  function matchesText(parts: string[], q: string): boolean {
    if (!q) return true
    const needle = q.toLowerCase()
    return parts.some((part) => part.toLowerCase().includes(needle))
  }

  function commentStatusLabel(status: string): string {
    if (status === "pending") return messages["me.statusPending"]
    if (status === "spam") return messages["me.statusSpam"]
    return messages["me.statusApproved"]
  }

  function truncate(text: string, max = 90): string {
    const cleaned = text.replace(/\s+/g, " ").trim()
    if (cleaned.length <= max) return cleaned
    return `${cleaned.slice(0, max - 1)}…`
  }

  const query = $derived(search.trim())
  const visiblePages = $derived(pages.filter((item) => matchesQuery(item, query)))
  const visibleActions = $derived(
    [...preferenceActions, ...roleActions].filter((item) => matchesAction(item, query)),
  )
  const visibleDash = $derived(
    isAdmin ? dashItems.filter((item) => matchesQuery(item, query)) : [],
  )
  const visibleMyComments = $derived(
    myComments
      .filter((comment) =>
        matchesText([comment.body, comment.content.title, comment.content.slug], query),
      )
      .slice(0, query ? 20 : MY_COMMENTS_PREVIEW),
  )
  const visibleMyPosts = $derived(
    myPosts
      .filter((post) => matchesText([post.title, post.slug, post.type], query))
      .slice(0, query ? 20 : MY_COMMENTS_PREVIEW),
  )
  const hasRemoteQuery = $derived(query.length >= 2)
  const hasResults = $derived(
    visiblePages.length > 0 ||
      visibleActions.length > 0 ||
      visibleDash.length > 0 ||
      visibleMyComments.length > 0 ||
      visibleMyPosts.length > 0 ||
      contentResults.length > 0 ||
      tagResults.length > 0,
  )

  function handleKeydown(event: KeyboardEvent) {
    const isK = event.code === "KeyK" || event.key.toLowerCase() === "k"
    if (!isK) return
    if (!(event.metaKey || event.ctrlKey)) return
    if (event.altKey) return
    event.preventDefault()
    event.stopPropagation()
    open = !open
    if (open) {
      syncLiveSearch()
      theme = readTheme()
    } else {
      resetPanel()
    }
  }

  function close() {
    open = false
  }

  function clearRemoteResults() {
    contentResults = []
    tagResults = []
    loading = false
  }

  function clearActivity() {
    myComments = []
    myPosts = []
    activityLoading = false
  }

  function resetPanel() {
    search = ""
    clearRemoteResults()
    clearActivity()
  }

  function onOpenChange(next: boolean) {
    if (next) {
      syncLiveSearch()
      theme = readTheme()
    } else {
      resetPanel()
    }
  }

  function runAction(action: PanelAction) {
    action.run?.()
    close()
  }

  onMount(() => {
    syncLiveSearch()
    theme = readTheme()

    const onThemeChange = (event: Event) => {
      const next = (event as CustomEvent<Theme>).detail
      if (next === "light" || next === "dark") theme = next
    }

    const onOpenPanel = () => {
      syncLiveSearch()
      open = true
      theme = readTheme()
    }

    window.addEventListener(THEME_CHANGE_EVENT, onThemeChange)
    window.addEventListener("anh:open-command-panel", onOpenPanel)
    return () => {
      window.removeEventListener(THEME_CHANGE_EVENT, onThemeChange)
      window.removeEventListener("anh:open-command-panel", onOpenPanel)
    }
  })

  $effect(() => {
    window.addEventListener("keydown", handleKeydown, true)
    return () => window.removeEventListener("keydown", handleKeydown, true)
  })

  // Load reader activity when the panel opens
  $effect(() => {
    if (!open || !isReader) {
      if (!open) clearActivity()
      return
    }

    const controller = new AbortController()
    activityLoading = true

    void (async () => {
      try {
        const response = await fetch("/api/me/activity.json", { signal: controller.signal })
        if (!response.ok) throw new Error("activity failed")
        const data = (await response.json()) as {
          comments: MyCommentHit[]
          posts: MyPostHit[]
        }
        myComments = data.comments
        myPosts = data.posts
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return
        myComments = []
        myPosts = []
      } finally {
        if (!controller.signal.aborted) activityLoading = false
      }
    })()

    return () => {
      controller.abort()
    }
  })

  // Debounced remote search — abort in-flight requests when the query changes
  $effect(() => {
    if (!open || !hasRemoteQuery) {
      clearRemoteResults()
      return
    }

    const q = query
    const controller = new AbortController()
    loading = true

    const timer = setTimeout(() => {
      void (async () => {
        try {
          const response = await fetch(
            `/api/search.json?q=${encodeURIComponent(q)}&lang=${encodeURIComponent(locale)}`,
            {
              signal: controller.signal,
            },
          )
          if (!response.ok) throw new Error("search failed")
          const data = (await response.json()) as { results: ContentHit[]; tags: TagHit[] }
          contentResults = data.results
          tagResults = data.tags
        } catch (error) {
          if (error instanceof DOMException && error.name === "AbortError") return
          contentResults = []
          tagResults = []
        } finally {
          if (!controller.signal.aborted) loading = false
        }
      })()
    }, DEBOUNCE_MS)

    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  })
</script>

<Dialog.Root bind:open {onOpenChange}>
  <Dialog.Portal>
    <Dialog.Overlay class="command-overlay" />
    <Dialog.Content class="command-content">
      <Dialog.Title class="sr-only">{messages["search.label"]}</Dialog.Title>
      <Dialog.Description class="sr-only">
        {messages["search.placeholder"]}
      </Dialog.Description>

      <Command.Root
        shouldFilter={false}
        label={messages["search.label"]}
        class="command-root"
        loop
        vimBindings={false}
      >
        <div class="command-input-row">
          <Command.Input
            bind:value={search}
            class="command-input"
            placeholder={messages["search.placeholder"]}
            autocomplete="off"
            autocorrect="off"
            spellcheck="false"
          />
          <button
            type="button"
            class="command-close-btn"
            onclick={close}
            aria-label={messages["home.closeDrawer"]}
          >
            ✕
          </button>
        </div>

        <Command.List class="command-list">
          <Command.Viewport>
            {#if loading && hasRemoteQuery}
              <Command.Loading class="command-status">{messages["search.loading"]}</Command.Loading>
            {/if}

            {#if activityLoading && isReader && !hasRemoteQuery && visibleMyComments.length === 0 && visibleMyPosts.length === 0}
              <Command.Loading class="command-status">{messages["search.loading"]}</Command.Loading>
            {/if}

            {#if !loading && !activityLoading && hasRemoteQuery && !hasResults}
              <Command.Empty class="command-status">{messages["search.noResults"]}</Command.Empty>
            {/if}

            {#if visibleActions.length > 0}
              <Command.Group value="actions">
                <Command.GroupHeading class="command-heading"
                  >{messages["search.actions"]}</Command.GroupHeading
                >
                <Command.GroupItems>
                  {#each visibleActions as action (action.id)}
                    {#if action.href}
                      <Command.LinkItem
                        value={`action:${action.id}`}
                        href={action.href}
                        keywords={action.keywords}
                        class="command-item"
                        onSelect={close}
                      >
                        <span class="command-item__label">{action.label}</span>
                        {#if action.meta}
                          <span class="command-item__meta">{action.meta}</span>
                        {:else}
                          <span class="command-item__meta">{action.href}</span>
                        {/if}
                      </Command.LinkItem>
                    {:else}
                      <Command.Item
                        value={`action:${action.id}`}
                        keywords={action.keywords}
                        class="command-item"
                        onSelect={() => runAction(action)}
                      >
                        <span class="command-item__label">{action.label}</span>
                        {#if action.meta}
                          <span class="command-item__meta">{action.meta}</span>
                        {/if}
                      </Command.Item>
                    {/if}
                  {/each}
                </Command.GroupItems>
              </Command.Group>
            {/if}

            {#if visiblePages.length > 0}
              <Command.Group value="pages">
                <Command.GroupHeading class="command-heading"
                  >{messages["search.pages"]}</Command.GroupHeading
                >
                <Command.GroupItems>
                  {#each visiblePages as page (page.href)}
                    <Command.LinkItem
                      value={`page:${page.href}`}
                      href={page.href}
                      keywords={page.keywords}
                      class="command-item"
                      onSelect={close}
                    >
                      <span class="command-item__label">{page.label}</span>
                      <span class="command-item__meta">{page.href}</span>
                    </Command.LinkItem>
                  {/each}
                </Command.GroupItems>
              </Command.Group>
            {/if}

            {#if visibleMyComments.length > 0}
              <Command.Group value="my-comments">
                <Command.GroupHeading class="command-heading"
                  >{messages["search.myComments"]}</Command.GroupHeading
                >
                <Command.GroupItems>
                  {#each visibleMyComments as comment (comment.id)}
                    <Command.LinkItem
                      value={`my-comment:${comment.id}`}
                      href={comment.url}
                      keywords={[comment.body, comment.content.title, comment.content.slug]}
                      class="command-item"
                      onSelect={close}
                    >
                      <span class="command-item__label">{comment.content.title}</span>
                      <span class="command-item__meta"
                        >{commentStatusLabel(comment.status)} · {truncate(comment.body)}</span
                      >
                    </Command.LinkItem>
                  {/each}
                </Command.GroupItems>
              </Command.Group>
            {/if}

            {#if visibleMyPosts.length > 0}
              <Command.Group value="my-posts">
                <Command.GroupHeading class="command-heading"
                  >{messages["search.myPosts"]}</Command.GroupHeading
                >
                <Command.GroupItems>
                  {#each visibleMyPosts as post (post.id)}
                    <Command.LinkItem
                      value={`my-post:${post.id}`}
                      href={post.url}
                      keywords={[post.title, post.slug, post.type]}
                      class="command-item"
                      onSelect={close}
                    >
                      <span class="command-item__type">
                        {messages[`type.${post.type}` as keyof Messages] || post.type}
                      </span>
                      <span class="command-item__label">{post.title}</span>
                      <span class="command-item__meta"
                        >{messages["me.commentCount"].replace(
                          "{count}",
                          String(post.commentCount),
                        )}</span
                      >
                    </Command.LinkItem>
                  {/each}
                </Command.GroupItems>
              </Command.Group>
            {/if}

            {#if contentResults.length > 0}
              <Command.Group value="content">
                <Command.GroupHeading class="command-heading"
                  >{messages["search.content"]}</Command.GroupHeading
                >
                <Command.GroupItems>
                  {#each contentResults as hit (hit.id)}
                    <Command.LinkItem
                      value={`content:${hit.id}`}
                      href={hit.url}
                      keywords={[hit.type, hit.slug, hit.summary ?? ""]}
                      class="command-item"
                      onSelect={close}
                    >
                      <span class="command-item__type">
                        {messages[`type.${hit.type}` as keyof Messages] || hit.type}
                      </span>
                      <span class="command-item__label">{hit.title}</span>
                      {#if hit.summary}
                        <span class="command-item__meta">{hit.summary}</span>
                      {/if}
                    </Command.LinkItem>
                  {/each}
                </Command.GroupItems>
              </Command.Group>
            {/if}

            {#if tagResults.length > 0}
              <Command.Group value="tags">
                <Command.GroupHeading class="command-heading"
                  >{messages["search.tags"]}</Command.GroupHeading
                >
                <Command.GroupItems>
                  {#each tagResults as tag (tag.id)}
                    <Command.LinkItem
                      value={`tag:${tag.id}`}
                      href={tag.url}
                      keywords={[tag.slug, tag.name]}
                      class="command-item"
                      onSelect={close}
                    >
                      <span class="command-item__label">#{tag.name}</span>
                      <span class="command-item__meta">/{tag.slug}</span>
                    </Command.LinkItem>
                  {/each}
                </Command.GroupItems>
              </Command.Group>
            {/if}

            {#if visibleDash.length > 0}
              <Command.Group value="dash">
                <Command.GroupHeading class="command-heading"
                  >{messages["search.dash"]}</Command.GroupHeading
                >
                <Command.GroupItems>
                  {#each visibleDash as item (item.href)}
                    <Command.LinkItem
                      value={`dash:${item.href}`}
                      href={item.href}
                      keywords={item.keywords}
                      class="command-item"
                      onSelect={close}
                    >
                      <span class="command-item__label">{item.label}</span>
                      <span class="command-item__meta">{item.href}</span>
                    </Command.LinkItem>
                  {/each}
                </Command.GroupItems>
              </Command.Group>
            {/if}
          </Command.Viewport>
        </Command.List>
      </Command.Root>
    </Dialog.Content>
  </Dialog.Portal>
</Dialog.Root>

<style>
  :global(.command-overlay) {
    position: fixed;
    inset: 0;
    z-index: 200;
    background: color-mix(in srgb, var(--color-primary) 28%, transparent);
    animation: command-fade-in 0.15s ease both;
  }

  :global(.command-content) {
    position: fixed;
    top: 15vh;
    left: 0;
    right: 0;
    z-index: 201;
    width: min(560px, calc(100vw - 24px));
    margin-inline: auto;
    outline: none;
    animation: command-pop-in 0.18s cubic-bezier(0.22, 1, 0.36, 1) both;
  }

  :global(.command-root) {
    display: flex;
    flex-direction: column;
    overflow: hidden;
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg);
    box-shadow: var(--shadow-modal);
  }

  :global(.command-input-row) {
    display: flex;
    align-items: center;
    border-bottom: 1px solid var(--color-border);
  }

  :global(.command-input) {
    flex: 1 1 auto;
    min-width: 0;
    width: 100%;
    border: none;
    border-radius: 0;
    background: transparent;
    color: var(--color-primary);
    padding: 16px 14px 16px 20px;
    font: inherit;
    font-size: 16px;
    outline: none;
  }

  :global(.command-close-btn) {
    display: none;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    width: 36px;
    height: 36px;
    margin-right: 10px;
    padding: 0;
    border-radius: var(--radius-md);
    border: 1px solid var(--color-border);
    background: var(--color-neutral);
    color: var(--color-secondary);
    font-size: 0.9rem;
  }

  @media (max-width: 640px) {
    :global(.command-content) {
      top: max(10px, env(safe-area-inset-top, 0px));
      width: calc(100vw - 16px);
    }

    :global(.command-input) {
      padding: 14px 10px 14px 14px;
    }

    :global(.command-close-btn) {
      display: inline-flex;
    }

    :global(.command-list) {
      max-height: min(62dvh, 380px);
    }
  }

  :global(.command-input::placeholder) {
    color: var(--color-secondary);
  }

  :global(.command-list) {
    max-height: 360px;
    overflow-y: auto;
    overflow-x: hidden;
  }

  :global(.command-heading) {
    padding: 12px 16px 6px;
    color: var(--color-secondary);
    font-size: var(--font-size-label);
    letter-spacing: var(--letter-spacing-label);
    text-transform: uppercase;
    font-weight: 600;
  }

  :global(.command-item) {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 2px;
    width: 100%;
    padding: 10px 16px;
    color: var(--color-primary);
    text-decoration: none;
    cursor: pointer;
    outline: none;
  }

  :global(.command-item[data-selected]) {
    background: color-mix(in srgb, var(--color-tertiary) 10%, transparent);
  }

  :global(.command-item__type) {
    font-size: var(--font-size-label);
    color: var(--color-secondary);
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }

  :global(.command-item__label) {
    font-weight: 600;
    line-height: 1.3;
  }

  :global(.command-item__meta) {
    font-size: 0.82rem;
    color: var(--color-secondary);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    max-width: 100%;
  }

  :global(.command-status) {
    padding: 20px 16px;
    text-align: center;
    color: var(--color-secondary);
    font-size: 0.9rem;
  }

  @keyframes command-fade-in {
    from {
      opacity: 0;
    }
    to {
      opacity: 1;
    }
  }

  @keyframes command-pop-in {
    from {
      opacity: 0;
      transform: translateY(-8px) scale(0.98);
    }
    to {
      opacity: 1;
      transform: translateY(0) scale(1);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    :global(.command-overlay),
    :global(.command-content) {
      animation: none;
    }
  }
</style>
