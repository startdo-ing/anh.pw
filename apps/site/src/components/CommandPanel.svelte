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
  import { nextTheme, readTheme, THEME_CHANGE_EVENT, toggleTheme, type Theme } from "../lib/theme"
  import { toast } from "../lib/toast"
  import {
    NOTES_MODULE_VIEWS,
    NOTES_OPEN_VIEW_EVENT,
    type NotesModuleView,
    type NotesOpenViewDetail,
  } from "../lib/notes/modules"
  import {
    type ClipboardCaptureMode,
    formatClipboardProgressLabel,
    getClipboardPermissionDeniedMessage,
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

  type SearchScope = "all" | "people" | "notes" | "tasks" | "assets" | "schedule" | "posts"

  const SEARCH_SCOPES: Array<{ value: SearchScope; label: string }> = [
    { value: "all", label: "All" },
    { value: "people", label: "People" },
    { value: "notes", label: "Notes" },
    { value: "tasks", label: "Tasks" },
    { value: "assets", label: "Assets" },
    { value: "schedule", label: "Schedule" },
    { value: "posts", label: "Posts" },
  ]

  interface UniversalPeopleHit {
    id: string
    name: string
    nickname: string | null
    avatarUrl: string | null
    circle: string
    subtitle: string
    url: string
  }

  interface UniversalNoteHit {
    id: string
    title: string
    streamScope: string
    createdAt: string
    url: string
  }

  interface UniversalTaskHit {
    id: string
    title: string
    status: string
    dueAt: string | null
    streamScope: string
    url: string
  }

  interface UniversalAssetHit {
    id: string
    title: string
    category: string
    personId: string | null
    personName: string | null
    mime: string
    url: string
  }

  interface UniversalScheduleHit {
    id: string
    kind: string
    title: string
    dateStr: string
    location: string | null
    url: string
  }

  interface UniversalPostHit {
    id: string
    type: string
    slug: string
    title: string
    summary: string | null
    url: string
  }

  let open = $state(false)
  let livePath = $state<string | null>(null)
  let liveSearch = $state<string | null>(null)
  let search = $state("")
  let searchScope = $state<SearchScope>("all")
  let scopedPerson = $state<{ id: string; name: string } | null>(null)
  let theme = $state<Theme>("light")
  let contentResults = $state<ContentHit[]>([])
  let tagResults = $state<TagHit[]>([])
  let uPeople = $state<UniversalPeopleHit[]>([])
  let uNotes = $state<UniversalNoteHit[]>([])
  let uTasks = $state<UniversalTaskHit[]>([])
  let uAssets = $state<UniversalAssetHit[]>([])
  let uSchedule = $state<UniversalScheduleHit[]>([])
  let uPosts = $state<UniversalPostHit[]>([])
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
    {
      href: "/features",
      label: messages["nav.features"],
      keywords: ["features", "architecture", "system", "stack", "tour", "capabilities"],
    },
    { href: "/affiliate", label: messages["nav.affiliate"], keywords: ["affiliate"] },
    { href: "/legal", label: messages["nav.legal"], keywords: ["legal"] },
  ])

  const dashItems = $derived<NavItem[]>([
    { href: "/dash", label: "Overview", keywords: ["dash", "dashboard", "overview"] },
    { href: "/dash/posts", label: "All posts", keywords: ["posts", "content", "list"] },
    { href: "/dash/media", label: "Media library", keywords: ["media", "images", "upload"] },
    { href: "/dash/tags", label: "Manage tags", keywords: ["tags", "manage"] },
    { href: "/dash/comments", label: "Moderate comments", keywords: ["comments", "moderate"] },
    {
      href: "/dash/pages",
      label: "Edit site pages",
      keywords: ["pages", "about", "now", "features", "legal", "affiliate"],
    },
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

  async function adminSignOut() {
    // Everything private leaves this device with the session.
    const { purgeDevice, readDeviceStatus } = await import("../lib/offline/client")
    const waiting = (await readDeviceStatus().catch(() => null))?.waiting ?? 0
    const question = messages["offline.signOut.confirm"].replace("{count}", String(waiting))
    if (waiting > 0 && !window.confirm(question)) return
    await purgeDevice().catch(() => {})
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
      if (mode === "modal") window.location.href = "/notes?dialog=new"
      return
    }
    if (payload.permissionDenied) {
      toast.error(getClipboardPermissionDeniedMessage())
      if (mode === "modal") window.location.href = "/notes?dialog=new"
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
        window.location.href = "/notes?dialog=new"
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
                  window.location.href = `/notes?dialog=edit&id=${encodeURIComponent(createdId)}`
                },
              }
            : undefined,
        },
      )
    } catch {
      toast.error("Failed to create note from clipboard", { id: pendingToastId })
    }
  }

  const NOTES_VIEW_KEYWORDS: Record<NotesModuleView, string[]> = {
    assistant: ["assistant", "ai", "chat", "ask", "trợ lý", "tro ly", "助手"],
    inbox: ["inbox", "capture", "triage", "hộp thư", "hop thu", "收件箱"],
    habits: ["habits", "routine", "streak", "thói quen", "thoi quen", "习惯"],
    money: ["money", "renewals", "subscriptions", "spend", "vault", "tiền", "tien", "财务"],
  }

  /** Switches the running Notes app in place; from any other page it is a normal navigation. */
  function openNotesView(view: NotesModuleView) {
    if (typeof window === "undefined") return
    if (window.location.pathname === "/notes") {
      window.dispatchEvent(
        new CustomEvent<NotesOpenViewDetail>(NOTES_OPEN_VIEW_EVENT, { detail: { view } }),
      )
      return
    }
    window.location.href = `/notes?view=${view}`
  }

  const notesActions = $derived.by((): PanelAction[] => {
    if (!isAdmin) return []
    return [
      ...NOTES_MODULE_VIEWS.map(
        (view): PanelAction => ({
          id: `notes-view-${view}`,
          label: messages["command.openView"].replace("{name}", messages[`notesView.${view}`]),
          meta: messages["nav.notes"],
          keywords: ["notes", "open", "view", "go", view, ...NOTES_VIEW_KEYWORDS[view]],
          run: () => openNotesView(view),
        }),
      ),
      {
        id: "notes-settings",
        href: "/notes/settings",
        label: messages["command.notesSettings"],
        meta: messages["nav.notes"],
        keywords: [
          "notes",
          "settings",
          "preferences",
          "notifications",
          "brief",
          "privacy",
          "cài đặt",
          "cai dat",
          "设置",
        ],
      },
    ]
  })

  const preferenceActions = $derived.by((): PanelAction[] => {
    const nextThemePreference = nextTheme(theme)
    const themeAction: PanelAction = {
      id: "theme-toggle",
      label:
        nextThemePreference === "dark"
          ? messages["search.themeToDark"]
          : nextThemePreference === "light"
            ? messages["search.themeToLight"]
            : messages["search.themeToSystem"],
      keywords: ["theme", "dark", "light", "system", "auto", "mode", "appearance"],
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
    [...preferenceActions, ...notesActions, ...roleActions].filter((item) =>
      matchesAction(item, query),
    ),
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
  const hasRemoteQuery = $derived(query.length >= 2 || (isAdmin && scopedPerson !== null))
  const hasUniversalResults = $derived(
    uPeople.length > 0 ||
      uNotes.length > 0 ||
      uTasks.length > 0 ||
      uAssets.length > 0 ||
      uSchedule.length > 0 ||
      uPosts.length > 0,
  )
  const hasResults = $derived(
    visiblePages.length > 0 ||
      visibleActions.length > 0 ||
      visibleDash.length > 0 ||
      visibleMyComments.length > 0 ||
      visibleMyPosts.length > 0 ||
      contentResults.length > 0 ||
      tagResults.length > 0 ||
      hasUniversalResults,
  )

  // "Ask the assistant: <query>" when nothing else matches, or when the query starts with "?".
  // It only opens the assistant with the question in the composer; nothing is sent from here.
  const assistantQuestion = $derived(query.replace(/^\?+\s*/, "").slice(0, 400))
  const showAskAssistant = $derived(
    isAdmin &&
      assistantQuestion.length >= 2 &&
      (query.startsWith("?") || (!loading && !hasResults)),
  )

  function askAssistant() {
    const params = { q: assistantQuestion }
    close()
    if (typeof window === "undefined") return
    if (window.location.pathname === "/notes") {
      window.dispatchEvent(
        new CustomEvent<NotesOpenViewDetail>(NOTES_OPEN_VIEW_EVENT, {
          detail: { view: "assistant", params },
        }),
      )
      return
    }
    window.location.href = `/notes?view=assistant&m_q=${encodeURIComponent(assistantQuestion)}`
  }

  function applyDefaultScopeFromContext() {
    if (!isAdmin) return
    if (effectivePagePath === "/notes") {
      const params = new URLSearchParams(effectivePageSearch)
      if (params.get("view") === "people") {
        searchScope = "people"
        return
      }
      if (params.get("view") === "tasks") {
        searchScope = "tasks"
        return
      }
    }
    searchScope = "all"
  }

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
      applyDefaultScopeFromContext()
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
    uPeople = []
    uNotes = []
    uTasks = []
    uAssets = []
    uSchedule = []
    uPosts = []
    loading = false
  }

  function clearActivity() {
    myComments = []
    myPosts = []
    activityLoading = false
  }

  function resetPanel() {
    search = ""
    searchScope = "all"
    scopedPerson = null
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

  function handleInputKeydown(event: KeyboardEvent) {
    if (!isAdmin) return
    if (event.key === "Tab") {
      event.preventDefault()
      const idx = SEARCH_SCOPES.findIndex((s) => s.value === searchScope)
      const nextIdx = (idx + (event.shiftKey ? -1 : 1) + SEARCH_SCOPES.length) % SEARCH_SCOPES.length
      searchScope = SEARCH_SCOPES[nextIdx]!.value
    } else if (event.key === "Backspace" && search === "") {
      if (scopedPerson) {
        event.preventDefault()
        scopedPerson = null
      } else if (searchScope !== "all") {
        event.preventDefault()
        searchScope = "all"
      }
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
      if (next === "light" || next === "dark" || next === "system") theme = next
    }

    const onOpenPanel = (event: Event) => {
      syncLiveSearch()
      const detail = (
        event as CustomEvent<{
          scope?: SearchScope
          person?: { id: string; name: string } | null
        }>
      ).detail
      if (detail?.person) {
        scopedPerson = detail.person
        searchScope = detail.scope ?? "all"
      } else if (detail?.scope) {
        scopedPerson = null
        searchScope = detail.scope
      } else {
        scopedPerson = null
        applyDefaultScopeFromContext()
      }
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
    const currentScope = searchScope
    const currentPersonId = scopedPerson?.id ?? null
    const controller = new AbortController()
    loading = true

    const timer = setTimeout(() => {
      void (async () => {
        try {
          if (isAdmin) {
            const qs = new URLSearchParams({
              q,
              scope: currentScope,
            })
            if (currentPersonId) qs.set("personId", currentPersonId)
            const response = await fetch(`/api/notes/universal-search.json?${qs.toString()}`, {
              signal: controller.signal,
            })
            if (!response.ok) throw new Error("universal search failed")
            const data = (await response.json()) as {
              people?: UniversalPeopleHit[]
              notes?: UniversalNoteHit[]
              tasks?: UniversalTaskHit[]
              assets?: UniversalAssetHit[]
              schedule?: UniversalScheduleHit[]
              posts?: UniversalPostHit[]
            }
            uPeople = data.people ?? []
            uNotes = data.notes ?? []
            uTasks = data.tasks ?? []
            uAssets = data.assets ?? []
            uSchedule = data.schedule ?? []
            uPosts = data.posts ?? []
            contentResults = []
            tagResults = []
          } else {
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
          }
        } catch (error) {
          if (error instanceof DOMException && error.name === "AbortError") return
          clearRemoteResults()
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
            placeholder={scopedPerson
              ? `Search everything for ${scopedPerson.name}…`
              : messages["search.placeholder"]}
            autocomplete="off"
            autocorrect="off"
            spellcheck="false"
            onkeydown={handleInputKeydown}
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

        {#if isAdmin}
          <div class="command-scope-bar" role="toolbar" aria-label="Search scope">
            {#if scopedPerson}
              <button
                type="button"
                class="command-person-chip"
                title="Clear person filter (Backspace)"
                onclick={() => (scopedPerson = null)}
              >
                👤 {scopedPerson.name} ×
              </button>
            {/if}
            {#each SEARCH_SCOPES as s (s.value)}
              <button
                type="button"
                class="command-scope-chip"
                data-active={searchScope === s.value}
                onclick={() => (searchScope = s.value)}
              >
                {s.label}
              </button>
            {/each}
          </div>
        {/if}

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

            {#if uPeople.length > 0}
              <Command.Group value="u-people">
                <Command.GroupHeading class="command-heading">People</Command.GroupHeading>
                <Command.GroupItems>
                  {#each uPeople as person (person.id)}
                    <Command.LinkItem
                      value={`u-person:${person.id}`}
                      href={person.url}
                      class="command-item"
                      onSelect={close}
                    >
                      <span class="command-item__label">
                        👤 {person.name}{person.nickname ? ` (${person.nickname})` : ""}
                      </span>
                      {#if person.subtitle}
                        <span class="command-item__meta">{person.subtitle}</span>
                      {/if}
                    </Command.LinkItem>
                  {/each}
                </Command.GroupItems>
              </Command.Group>
            {/if}

            {#if uNotes.length > 0}
              <Command.Group value="u-notes">
                <Command.GroupHeading class="command-heading">Notes</Command.GroupHeading>
                <Command.GroupItems>
                  {#each uNotes as note (note.id)}
                    <Command.LinkItem
                      value={`u-note:${note.id}`}
                      href={note.url}
                      class="command-item"
                      onSelect={close}
                    >
                      <span class="command-item__label">📝 {note.title}</span>
                      <span class="command-item__meta">
                        {note.streamScope === "contact" ? "Contact note" : "Note"} · {note.createdAt.slice(0, 10)}
                      </span>
                    </Command.LinkItem>
                  {/each}
                </Command.GroupItems>
              </Command.Group>
            {/if}

            {#if uTasks.length > 0}
              <Command.Group value="u-tasks">
                <Command.GroupHeading class="command-heading">Tasks</Command.GroupHeading>
                <Command.GroupItems>
                  {#each uTasks as task (task.id)}
                    <Command.LinkItem
                      value={`u-task:${task.id}`}
                      href={task.url}
                      class="command-item"
                      onSelect={close}
                    >
                      <span class="command-item__label">☑️ {task.title}</span>
                      <span class="command-item__meta">
                        {task.status}{task.dueAt ? ` · Due ${task.dueAt}` : ""}
                      </span>
                    </Command.LinkItem>
                  {/each}
                </Command.GroupItems>
              </Command.Group>
            {/if}

            {#if uAssets.length > 0}
              <Command.Group value="u-assets">
                <Command.GroupHeading class="command-heading">Assets</Command.GroupHeading>
                <Command.GroupItems>
                  {#each uAssets as asset (asset.id)}
                    <Command.LinkItem
                      value={`u-asset:${asset.id}`}
                      href={asset.url}
                      class="command-item"
                      onSelect={close}
                    >
                      <span class="command-item__label">📎 {asset.title}</span>
                      <span class="command-item__meta">
                        {asset.category}{asset.personName ? ` · ${asset.personName}` : ""}
                      </span>
                    </Command.LinkItem>
                  {/each}
                </Command.GroupItems>
              </Command.Group>
            {/if}

            {#if uSchedule.length > 0}
              <Command.Group value="u-schedule">
                <Command.GroupHeading class="command-heading">Schedule</Command.GroupHeading>
                <Command.GroupItems>
                  {#each uSchedule as item (item.id)}
                    <Command.LinkItem
                      value={`u-sched:${item.id}`}
                      href={item.url}
                      class="command-item"
                      onSelect={close}
                    >
                      <span class="command-item__label">
                        {item.kind === "mr" ? "🤝" : "📅"} {item.title}
                      </span>
                      <span class="command-item__meta">
                        {item.dateStr}{item.location ? ` · ${item.location}` : ""}
                      </span>
                    </Command.LinkItem>
                  {/each}
                </Command.GroupItems>
              </Command.Group>
            {/if}

            {#if uPosts.length > 0}
              <Command.Group value="u-posts">
                <Command.GroupHeading class="command-heading">Posts</Command.GroupHeading>
                <Command.GroupItems>
                  {#each uPosts as post (post.id)}
                    <Command.LinkItem
                      value={`u-post:${post.id}`}
                      href={post.url}
                      class="command-item"
                      onSelect={close}
                    >
                      <span class="command-item__type">{post.type}</span>
                      <span class="command-item__label">{post.title}</span>
                      {#if post.summary}
                        <span class="command-item__meta">{post.summary}</span>
                      {/if}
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

            {#if showAskAssistant}
              <Command.Group value="assistant">
                <Command.GroupItems>
                  <Command.Item
                    value="action:ask-assistant"
                    class="command-item"
                    onSelect={askAssistant}
                  >
                    <span class="command-item__label">
                      {messages["assistant.command.ask"].replace("{query}", assistantQuestion)}
                    </span>
                    <span class="command-item__meta">{messages["notesView.assistant"]}</span>
                  </Command.Item>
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

  :global(.command-scope-bar) {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 8px 16px;
    border-bottom: 1px solid var(--color-border);
    overflow-x: auto;
    flex-wrap: nowrap;
  }

  :global(.command-person-chip) {
    display: inline-flex;
    align-items: center;
    padding: 3px 9px;
    border-radius: 999px;
    border: 1px solid var(--color-accent, #2563eb);
    background: rgba(37, 99, 235, 0.12);
    color: var(--color-accent, #2563eb);
    font-size: 0.76rem;
    font-weight: 600;
    white-space: nowrap;
    cursor: pointer;
  }

  :global(.command-scope-chip) {
    padding: 3px 10px;
    border-radius: 999px;
    border: 1px solid var(--color-border);
    background: transparent;
    color: var(--color-secondary);
    font-size: 0.76rem;
    font-weight: 600;
    white-space: nowrap;
    cursor: pointer;
  }

  :global(.command-scope-chip[data-active="true"]) {
    background: var(--color-primary);
    color: var(--color-surface);
    border-color: var(--color-primary);
  }

</style>
