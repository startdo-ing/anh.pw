<!--
  Assistant view of /notes (`?view=assistant`). Owned by workstream A.

  URL state (module params): `c` = the open conversation, `q` = a question to
  put in the composer (from the command panel; it is never sent automatically).

  Everything the assistant reads or changes happens on the server
  (lib/assistant/*); this component shows the thread, the confirm cards and Undo.
-->
<script lang="ts">
  import { onMount, tick, untrack } from "svelte"
  import { assistantApi, sendAssistantMessage } from "../../lib/assistant/api"
  import {
    ASSISTANT_LIMITS,
    type AssistantStatusDto,
    type ConversationDto,
    type ProposalDto,
    type ThreadActionDto,
    type ThreadTurnDto,
  } from "../../lib/assistant/types"
  import type { NotesModuleProps } from "../../lib/notes/modules"
  import AssistantIcon from "../assistant/AssistantIcon.svelte"
  import ConversationList from "../assistant/ConversationList.svelte"
  import ThreadTurn from "../assistant/ThreadTurn.svelte"

  const {
    locale,
    messages,
    todayDateStr,
    params,
    onParamsChange,
    onOpenNote,
    onNotify,
  }: NotesModuleProps = $props()

  const SETTINGS_HREF = "/notes/settings?section=ai"

  let status = $state.raw<AssistantStatusDto | null>(null)
  let statusState = $state<"loading" | "ready" | "error">("loading")
  let conversations = $state.raw<ConversationDto[]>([])
  let listState = $state<"loading" | "ready" | "error">("loading")
  let conversationTotal = $state(0)
  let loadingMore = $state(false)
  let turns = $state.raw<ThreadTurnDto[]>([])
  let threadState = $state<"idle" | "loading" | "ready" | "error">("idle")
  let pending = $state.raw<{ conversationId: string; question: string; tools: string[] } | null>(
    null,
  )
  let draft = $state("")
  let banner = $state<{ code: string; seconds?: number } | null>(null)
  let listOpen = $state(false)
  let renaming = $state(false)
  let renameValue = $state("")
  let confirmingDelete = $state(false)
  let headerBusy = $state(false)

  let threadEl = $state<HTMLDivElement | null>(null)
  let composerEl = $state<HTMLTextAreaElement | null>(null)
  let renameEl = $state<HTMLInputElement | null>(null)

  // Not reactive on purpose: bookkeeping for requests in flight.
  let loadedId = ""
  let threadRequest = 0
  let abortController: AbortController | null = null

  const catalogue = $derived(messages as unknown as Record<string, string | undefined>)
  const activeId = $derived(params.c ?? "")
  const activeConversation = $derived(
    conversations.find((conversation) => conversation.id === activeId) ?? null,
  )
  const blocked = $derived<"consent" | "not_configured" | null>(
    !status ? null : !status.allowPrivate ? "consent" : !status.configured ? "not_configured" : null,
  )
  const isPendingHere = $derived(pending !== null && pending.conversationId === activeId)
  const tooLong = $derived(draft.length > ASSISTANT_LIMITS.maxUserMessageChars)
  const canSend = $derived(
    draft.trim().length > 0 && !tooLong && pending === null && blocked === null,
  )
  const showEmpty = $derived(
    !isPendingHere && turns.length === 0 && (threadState === "idle" || threadState === "ready"),
  )

  const starters = $derived.by(() => {
    const counts = status?.starters
    const list: Array<{ id: string; question: string; hint: string }> = []
    if (!counts) return list
    const fill = (text: string, values: Record<string, number>) =>
      Object.entries(values).reduce(
        (out, [key, value]) => out.replace(`{${key}}`, String(value)),
        text,
      )
    if (counts.tasksDueThisWeek + counts.tasksOverdue > 0) {
      list.push({
        id: "tasks",
        question: messages["assistant.starter.tasks"],
        hint: fill(messages["assistant.starter.tasks.hint"], {
          due: counts.tasksDueThisWeek,
          overdue: counts.tasksOverdue,
        }),
      })
    }
    if (counts.eventsThisWeek > 0) {
      list.push({
        id: "events",
        question: messages["assistant.starter.events"],
        hint: fill(messages["assistant.starter.events.hint"], { count: counts.eventsThisWeek }),
      })
    }
    if (counts.renewalsNext30Days > 0) {
      list.push({
        id: "renewals",
        question: messages["assistant.starter.renewals"],
        hint: fill(messages["assistant.starter.renewals.hint"], {
          count: counts.renewalsNext30Days,
        }),
      })
    }
    if (counts.peopleToContact > 0) {
      list.push({
        id: "people",
        question: messages["assistant.starter.people"],
        hint: fill(messages["assistant.starter.people.hint"], { count: counts.peopleToContact }),
      })
    }
    if (counts.activeGoals > 0) {
      list.push({
        id: "goals",
        question: messages["assistant.starter.goals"],
        hint: fill(messages["assistant.starter.goals.hint"], { count: counts.activeGoals }),
      })
    }
    list.push({
      id: "write",
      question: messages["assistant.starter.write"],
      hint: messages["assistant.starter.write.hint"],
    })
    return list
  })

  const bannerText = $derived.by(() => {
    if (!banner) return ""
    if (banner.code === "rate_limited" && banner.seconds) {
      return messages["assistant.error.rate_limitedIn"].replace("{seconds}", String(banner.seconds))
    }
    return catalogue[`assistant.error.${banner.code}`] ?? messages["assistant.error.failed"]
  })

  // ─── Loading ───────────────────────────────────────────────────────────────

  async function loadStatus() {
    statusState = "loading"
    const result = await assistantApi.status()
    if (result.ok) {
      status = result.status
      statusState = "ready"
    } else {
      statusState = "error"
    }
  }

  async function loadConversations() {
    listState = "loading"
    const result = await assistantApi.listConversations()
    if (result.ok) {
      conversations = result.conversations
      conversationTotal = result.total
      listState = "ready"
    } else {
      listState = "error"
    }
  }

  async function loadMoreConversations() {
    if (loadingMore) return
    loadingMore = true
    const result = await assistantApi.listConversations(conversations.length)
    loadingMore = false
    if (!result.ok) {
      onNotify(messages["assistant.conversations.loadFailed"], "error")
      return
    }
    const known = new Set(conversations.map((entry) => entry.id))
    conversations = [...conversations, ...result.conversations.filter((entry) => !known.has(entry.id))]
    conversationTotal = result.total
  }

  async function loadThread(id: string, force = false) {
    if (!id) {
      loadedId = ""
      threadRequest += 1
      turns = []
      threadState = "idle"
      return
    }
    if (id === loadedId && !force) return
    const request = ++threadRequest
    if (id !== loadedId) turns = []
    loadedId = id
    threadState = turns.length > 0 ? "ready" : "loading"
    const result = await assistantApi.getThread(id)
    if (request !== threadRequest) return
    if (result.ok) {
      turns = result.turns
      threadState = "ready"
      upsertConversation(result.conversation, false)
    } else if (result.status === 404) {
      // The conversation was deleted (here or in another tab): leave it.
      loadedId = ""
      turns = []
      threadState = "idle"
      onNotify(messages["assistant.conversation.notFound"], "info")
      onParamsChange({}, { replace: true })
    } else {
      threadState = "error"
    }
  }

  onMount(() => {
    void loadStatus()
    void loadConversations()
    void tick().then(() => composerEl?.focus())
    return () => abortController?.abort()
  })

  // The open conversation follows the address (first render, list clicks, back/forward).
  $effect(() => {
    const id = activeId
    untrack(() => {
      renaming = false
      confirmingDelete = false
      void loadThread(id)
    })
  })

  // A question handed over in the address (`m_q`) goes into the composer once and is then
  // removed from the address. It is never sent without the owner pressing Enter.
  $effect(() => {
    const question = params.q
    if (!question) return
    untrack(() => {
      if (!draft.trim()) draft = question.slice(0, ASSISTANT_LIMITS.maxUserMessageChars)
      const { q: _q, ...rest } = params
      onParamsChange(rest, { replace: true })
      void tick().then(() => {
        resizeComposer()
        composerEl?.focus()
      })
    })
  })

  // Keep the newest message in view.
  $effect(() => {
    void turns
    void pending
    const toEnd = () => {
      if (threadEl) threadEl.scrollTop = threadEl.scrollHeight
    }
    // Once when the DOM is updated, once more after layout (fonts, wrapped lines) settled.
    void tick().then(() => {
      toEnd()
      requestAnimationFrame(toEnd)
    })
  })

  // ─── Conversations ─────────────────────────────────────────────────────────

  function upsertConversation(conversation: ConversationDto, toTop = true) {
    const others = conversations.filter((entry) => entry.id !== conversation.id)
    if (others.length === conversations.length) conversationTotal += 1
    if (toTop || others.length === conversations.length) {
      conversations = [conversation, ...others]
    } else {
      conversations = conversations.map((entry) =>
        entry.id === conversation.id ? conversation : entry,
      )
    }
  }

  function selectConversation(id: string) {
    listOpen = false
    banner = null
    if (id !== activeId) onParamsChange({ c: id })
  }

  function newConversation() {
    listOpen = false
    banner = null
    if (activeId) onParamsChange({})
    void tick().then(() => composerEl?.focus())
  }

  async function startRename() {
    if (!activeConversation) return
    confirmingDelete = false
    renameValue = activeConversation.title
    renaming = true
    await tick()
    renameEl?.focus()
    renameEl?.select()
  }

  async function saveRename() {
    const title = renameValue.trim()
    if (!activeConversation || !title || headerBusy) {
      renaming = false
      return
    }
    if (title === activeConversation.title) {
      renaming = false
      return
    }
    headerBusy = true
    const result = await assistantApi.renameConversation(activeConversation.id, title)
    headerBusy = false
    if (result.ok) {
      upsertConversation(result.conversation, false)
      renaming = false
    } else {
      onNotify(messages["assistant.conversation.actionFailed"], "error")
    }
  }

  async function deleteActive() {
    if (!activeConversation || headerBusy) return
    headerBusy = true
    const id = activeConversation.id
    const result = await assistantApi.deleteConversation(id)
    headerBusy = false
    confirmingDelete = false
    if (result.ok || result.status === 404) {
      if (pending?.conversationId === id) abortController?.abort()
      conversations = conversations.filter((entry) => entry.id !== id)
      conversationTotal = Math.max(0, conversationTotal - 1)
      onNotify(messages["assistant.conversation.deleted"], "success")
      onParamsChange({})
    } else {
      onNotify(messages["assistant.conversation.actionFailed"], "error")
    }
  }

  async function deleteAll() {
    const result = await assistantApi.deleteAllConversations()
    if (result.ok) {
      abortController?.abort()
      conversations = []
      conversationTotal = 0
      listOpen = false
      onNotify(messages["assistant.conversations.deletedAll"], "success")
      if (activeId) onParamsChange({})
    } else {
      onNotify(messages["assistant.conversation.actionFailed"], "error")
    }
  }

  // ─── Sending ───────────────────────────────────────────────────────────────

  function appendTurn(turn: ThreadTurnDto) {
    turns = [...turns.filter((entry) => entry.id !== turn.id), turn]
  }

  async function send(text: string) {
    const question = text.trim()
    if (!question || pending || blocked) return
    if (question.length > ASSISTANT_LIMITS.maxUserMessageChars) return
    banner = null

    let id = activeId
    if (!id) {
      const created = await assistantApi.createConversation()
      if (!created.ok) {
        banner = { code: created.status === 429 ? "rate_limited" : "failed" }
        return
      }
      id = created.conversation.id
      upsertConversation(created.conversation)
      // The thread of a brand-new conversation is known to be empty: no fetch needed.
      loadedId = id
      threadRequest += 1
      turns = []
      threadState = "ready"
      onParamsChange({ c: id })
    }

    const restore = draft
    draft = ""
    resizeComposer()
    pending = { conversationId: id, question, tools: [] }
    const controller = new AbortController()
    abortController = controller

    const outcome = await sendAssistantMessage(id, question, locale, {
      signal: controller.signal,
      onEvent: (event) => {
        if (event.type === "tool" && pending?.conversationId === id) {
          pending = { ...pending, tools: [...pending.tools, event.tool] }
        }
      },
    })
    if (abortController === controller) abortController = null
    pending = null

    if (outcome.conversation) upsertConversation(outcome.conversation)
    // The owner moved to another conversation meanwhile: its thread is loaded when they return.
    if (loadedId !== id) return

    if (outcome.ok) {
      if (outcome.turn) appendTurn(outcome.turn)
      return
    }
    if (outcome.turn) {
      // The question was stored and the turn ended with an error: it is part of the thread.
      appendTurn(outcome.turn)
      return
    }
    if (outcome.code === "aborted" || outcome.code === "network") {
      // The stream ended early. Keep the question on screen, then show what the server
      // kept of this turn (it may have finished a lookup, or even the whole answer).
      appendTurn({
        id: `local-${Date.now()}`,
        question,
        createdAt: new Date().toISOString(),
        steps: [],
        proposals: [],
        actions: [],
        answer: null,
      })
      await new Promise((resolve) => setTimeout(resolve, 400))
      await loadThread(id, true)
      if (outcome.code === "network") banner = { code: "network" }
      return
    }
    // Refused before anything was stored: give the text back.
    banner = { code: outcome.code, seconds: outcome.retryAfterSeconds }
    if (!draft.trim()) draft = restore
    void tick().then(resizeComposer)
    if (outcome.code === "consent_required" || outcome.code === "not_configured") void loadStatus()
    if (outcome.code === "not_found") void loadThread(id, true)
  }

  function stop() {
    abortController?.abort()
  }

  function onComposerKeydown(event: KeyboardEvent) {
    // Enter sends; Shift+Enter is a new line; Enter while composing (IME) picks a candidate.
    if (event.key !== "Enter" || event.shiftKey || event.isComposing || event.keyCode === 229) return
    event.preventDefault()
    if (canSend) void send(draft)
  }

  function resizeComposer() {
    if (!composerEl) return
    composerEl.style.height = "auto"
    composerEl.style.height = `${Math.min(composerEl.scrollHeight, 200)}px`
  }

  // ─── Proposals and undo ────────────────────────────────────────────────────

  function patchProposal(proposal: ProposalDto, action: ThreadActionDto | null) {
    turns = turns.map((turn) => {
      if (!turn.proposals.some((entry) => entry.id === proposal.id)) return turn
      return {
        ...turn,
        proposals: turn.proposals.map((entry) => (entry.id === proposal.id ? proposal : entry)),
        actions: action
          ? [...turn.actions.filter((entry) => entry.id !== action.id), action]
          : turn.actions,
      }
    })
  }

  function patchAction(action: ThreadActionDto) {
    turns = turns.map((turn) =>
      turn.actions.some((entry) => entry.id === action.id)
        ? {
            ...turn,
            actions: turn.actions.map((entry) =>
              entry.id === action.id ? { ...entry, ...action } : entry,
            ),
          }
        : turn,
    )
  }

  async function resolveProposal(kind: "confirm" | "decline", id: string) {
    let result: Awaited<ReturnType<typeof assistantApi.declineProposal>>
    if (kind === "confirm") {
      const confirmed = await assistantApi.confirmProposal(id)
      if (confirmed.ok) {
        patchProposal(confirmed.proposal, confirmed.action)
        return
      }
      result = confirmed
    } else {
      result = await assistantApi.declineProposal(id)
      if (result.ok) {
        patchProposal(result.proposal, null)
        return
      }
    }
    // 409: it was already resolved, or the change could not be made. Show it as it is now.
    const current = (result as unknown as { proposal?: ProposalDto | null }).proposal
    if (current) {
      patchProposal(current, null)
      if (activeId) void loadThread(activeId, true)
    } else {
      onNotify(messages["assistant.conversation.actionFailed"], "error")
    }
  }

  async function undoAction(actionId: string) {
    const result = await assistantApi.undoAction(actionId)
    const action = (result as unknown as { action?: ThreadActionDto | null }).action
    if (action) {
      patchAction({
        id: action.id,
        tool: action.tool,
        summary: action.summary,
        status: action.status,
        undoError: action.undoError ?? null,
      })
    } else {
      onNotify(messages["assistant.undoFailed"], "error")
    }
  }

  function onWindowKeydown(event: KeyboardEvent) {
    if (event.key !== "Escape") return
    if (listOpen) listOpen = false
    else if (renaming) renaming = false
    else if (confirmingDelete) confirmingDelete = false
  }
</script>

<svelte:window onkeydown={onWindowKeydown} />

<section class="asst" aria-label={messages["notesView.assistant"]} data-list-open={listOpen}>
  <aside class="asst__list" aria-label={messages["assistant.conversations"]}>
    <ConversationList
      {conversations}
      {activeId}
      state={listState}
      {locale}
      {messages}
      {todayDateStr}
      onSelect={selectConversation}
      onNew={newConversation}
      total={conversationTotal}
      {loadingMore}
      onLoadMore={() => void loadMoreConversations()}
      onRetry={() => void loadConversations()}
      onDeleteAll={deleteAll}
    />
  </aside>
  <button
    type="button"
    class="asst__scrim"
    aria-label={messages["assistant.conversations.close"]}
    tabindex={listOpen ? 0 : -1}
    onclick={() => (listOpen = false)}
  ></button>

  <div class="asst__main">
    <header class="asst__head">
      <button
        type="button"
        class="asst__icon-btn asst__list-toggle"
        aria-label={messages["assistant.conversations.show"]}
        aria-expanded={listOpen}
        onclick={() => (listOpen = !listOpen)}
      >
        <AssistantIcon name="list" size={18} />
      </button>

      {#if renaming && activeConversation}
        <form
          class="asst__rename"
          onsubmit={(event) => {
            event.preventDefault()
            void saveRename()
          }}
        >
          <input
            bind:this={renameEl}
            bind:value={renameValue}
            class="asst__rename-input"
            type="text"
            maxlength={ASSISTANT_LIMITS.maxTitleChars}
            aria-label={messages["assistant.conversation.renameLabel"]}
          />
          <button type="submit" class="asst__btn asst__btn--primary" disabled={headerBusy}>
            {messages["assistant.save"]}
          </button>
          <button type="button" class="asst__btn" onclick={() => (renaming = false)}>
            {messages["assistant.cancel"]}
          </button>
        </form>
      {:else}
        <h2 class="asst__title">
          {activeConversation
            ? activeConversation.title || messages["assistant.conversations.untitled"]
            : messages["assistant.newConversation"]}
        </h2>
        <div class="asst__head-actions">
          {#if activeConversation}
            <button
              type="button"
              class="asst__icon-btn"
              data-action="rename"
              aria-label={messages["assistant.conversation.rename"]}
              title={messages["assistant.conversation.rename"]}
              onclick={() => void startRename()}
            >
              <AssistantIcon name="pencil" size={17} />
            </button>
            <button
              type="button"
              class="asst__icon-btn"
              data-action="delete"
              aria-label={messages["assistant.conversation.delete"]}
              title={messages["assistant.conversation.delete"]}
              aria-expanded={confirmingDelete}
              onclick={() => (confirmingDelete = !confirmingDelete)}
            >
              <AssistantIcon name="trash" size={17} />
            </button>
          {/if}
          <a
            class="asst__icon-btn"
            href={SETTINGS_HREF}
            aria-label={messages["assistant.settingsLink"]}
            title={messages["assistant.settingsLink"]}
          >
            <AssistantIcon name="sliders" size={17} />
          </a>
        </div>
      {/if}
    </header>

    {#if confirmingDelete && activeConversation}
      <div class="asst__confirm" role="alert">
        <p>{messages["assistant.conversation.deleteConfirm"]}</p>
        <div class="asst__confirm-actions">
          <button
            type="button"
            class="asst__btn asst__btn--danger"
            data-action="delete-yes"
            disabled={headerBusy}
            onclick={() => void deleteActive()}
          >
            {messages["assistant.conversation.deleteYes"]}
          </button>
          <button type="button" class="asst__btn" onclick={() => (confirmingDelete = false)}>
            {messages["assistant.cancel"]}
          </button>
        </div>
      </div>
    {/if}

    <div class="asst__thread" bind:this={threadEl} data-state={threadState}>
      <div class="asst__column">
        {#if threadState === "loading"}
          <p class="asst__quiet" role="status">{messages["assistant.thread.loading"]}</p>
        {:else if threadState === "error"}
          <div class="asst__state" role="alert">
            <p>{messages["assistant.thread.loadFailed"]}</p>
            <button type="button" class="asst__btn" onclick={() => void loadThread(activeId, true)}>
              {messages["assistant.retry"]}
            </button>
          </div>
        {:else if showEmpty}
          {#if blocked === "consent"}
            <div class="asst__state" data-state="consent">
              <span class="asst__state-icon"><AssistantIcon name="lock" size={22} /></span>
              <h3>{messages["assistant.consent.title"]}</h3>
              <p>{messages["assistant.consent.body"]}</p>
              <a class="asst__btn asst__btn--primary" href={SETTINGS_HREF}>
                {messages["assistant.consent.action"]}
              </a>
            </div>
          {:else if blocked === "not_configured"}
            <div class="asst__state" data-state="not-configured">
              <span class="asst__state-icon"><AssistantIcon name="alert" size={22} /></span>
              <h3>{messages["assistant.notConfigured.title"]}</h3>
              <p>{messages["assistant.notConfigured.body"]}</p>
            </div>
          {:else if statusState === "error"}
            <div class="asst__state" role="alert">
              <p>{messages["assistant.statusFailed"]}</p>
              <button type="button" class="asst__btn" onclick={() => void loadStatus()}>
                {messages["assistant.retry"]}
              </button>
            </div>
          {:else}
            <div class="asst__state" data-state="empty">
              <span class="asst__state-icon asst__state-icon--accent">
                <AssistantIcon name="spark" size={22} />
              </span>
              <h3>{messages["assistant.empty.title"]}</h3>
              <p>{messages["assistant.empty.body"]}</p>
            </div>
            {#if starters.length > 0}
              <div class="asst__starters">
                <h4>{messages["assistant.starters.title"]}</h4>
                <ul>
                  {#each starters as starter (starter.id)}
                    <li>
                      <button
                        type="button"
                        class="asst__starter"
                        data-starter={starter.id}
                        disabled={pending !== null}
                        onclick={() => void send(starter.question)}
                      >
                        <span class="asst__starter-q">{starter.question}</span>
                        <span class="asst__starter-hint">{starter.hint}</span>
                      </button>
                    </li>
                  {/each}
                </ul>
              </div>
            {/if}
          {/if}
        {:else}
          {#each turns as turn (turn.id)}
            <ThreadTurn
              {turn}
              {messages}
              onConfirm={(id) => resolveProposal("confirm", id)}
              onDecline={(id) => resolveProposal("decline", id)}
              onUndo={undoAction}
              onRetry={(question) => void send(question)}
              {onOpenNote}
            />
          {/each}
          {#if isPendingHere && pending}
            <ThreadTurn
              turn={{
                id: "pending",
                question: pending.question,
                createdAt: "",
                steps: [],
                proposals: [],
                actions: [],
                answer: null,
              }}
              pending
              liveTools={pending.tools}
              {messages}
              onConfirm={async () => {}}
              onDecline={async () => {}}
              onUndo={async () => {}}
              onRetry={() => {}}
              {onOpenNote}
            />
          {/if}
        {/if}
      </div>
    </div>

    <footer class="asst__composer">
      <div class="asst__column">
        {#if banner}
          <p class="asst__banner" role="alert">
            <AssistantIcon name="alert" size={15} />
            <span>{bannerText}</span>
            {#if banner.code === "consent_required"}
              <a href={SETTINGS_HREF}>{messages["assistant.consent.action"]}</a>
            {/if}
          </p>
        {/if}
        <form
          class="asst__form"
          data-disabled={blocked !== null}
          onsubmit={(event) => {
            event.preventDefault()
            if (canSend) void send(draft)
          }}
        >
          <textarea
            bind:this={composerEl}
            bind:value={draft}
            class="asst__input"
            rows="1"
            placeholder={messages["assistant.composer.placeholder"]}
            aria-label={messages["assistant.composer.label"]}
            disabled={blocked !== null}
            oninput={resizeComposer}
            onkeydown={onComposerKeydown}
          ></textarea>
          {#if pending}
            <button
              type="button"
              class="asst__send asst__send--stop"
              data-action="stop"
              aria-label={messages["assistant.composer.stop"]}
              title={messages["assistant.composer.stop"]}
              onclick={stop}
            >
              <AssistantIcon name="stop" size={18} />
            </button>
          {:else}
            <button
              type="submit"
              class="asst__send"
              data-action="send"
              aria-label={messages["assistant.composer.send"]}
              title={messages["assistant.composer.send"]}
              disabled={!canSend}
            >
              <AssistantIcon name="send" size={18} />
            </button>
          {/if}
        </form>
        <p class="asst__hint" data-error={tooLong}>
          {#if tooLong}
            {messages["assistant.composer.tooLong"].replace(
              "{max}",
              String(ASSISTANT_LIMITS.maxUserMessageChars),
            )}
          {:else}
            <span class="asst__hint-keys">{messages["assistant.composer.hint"]}</span>
            {#if status && blocked === null}
              <span class="asst__hint-mode">
                {status.confirmWrites
                  ? messages["assistant.mode.confirm"]
                  : messages["assistant.mode.direct"]}
                {#if status.memoryEnabled && status.memoryCount > 0}
                  · <a href={SETTINGS_HREF}
                    >{messages["assistant.memory.count"].replace(
                      "{count}",
                      String(status.memoryCount),
                    )}</a
                  >
                {/if}
              </span>
            {/if}
          {/if}
        </p>
      </div>
    </footer>
  </div>
</section>

<style>
  .asst {
    position: relative;
    flex: 1;
    min-height: 0;
    min-width: 0;
    display: flex;
    container-type: inline-size;
    container-name: asst;
    background: var(--color-neutral);
  }

  .asst__list {
    flex: 0 0 16.5rem;
    width: 16.5rem;
    min-width: 0;
    overflow: hidden;
    min-height: 0;
    border-right: 1px solid var(--color-border);
    background: var(--color-surface-subtle);
  }

  .asst__scrim {
    display: none;
  }

  .asst__main {
    flex: 1;
    min-width: 0;
    min-height: 0;
    display: flex;
    flex-direction: column;
  }

  .asst__column {
    width: 100%;
    max-width: 46rem;
    margin: 0 auto;
    box-sizing: border-box;
  }

  /* ── Header ── */
  .asst__head {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    min-height: 3.25rem;
    padding: 0.35rem 1rem;
    border-bottom: 1px solid var(--color-border);
    background: var(--color-surface);
    box-sizing: border-box;
  }

  .asst__title {
    flex: 1;
    min-width: 0;
    margin: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 0.98rem;
    font-weight: 700;
    color: var(--color-primary);
  }

  .asst__head-actions {
    display: flex;
    align-items: center;
    gap: 0.15rem;
    flex-shrink: 0;
  }

  .asst__icon-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 40px;
    height: 40px;
    flex-shrink: 0;
    padding: 0;
    border: 0;
    border-radius: var(--radius-md, 6px);
    background: transparent;
    color: var(--color-secondary);
    cursor: pointer;
  }

  .asst__icon-btn:hover,
  .asst__icon-btn[aria-expanded="true"] {
    background: var(--color-surface-hover);
    color: var(--color-primary);
  }

  .asst__list-toggle {
    display: none;
  }

  .asst__rename {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 0.4rem;
  }

  .asst__rename-input {
    flex: 1;
    min-width: 0;
    height: 40px;
    padding: 0 0.7rem;
    border: 1px solid var(--color-border-strong);
    border-radius: var(--radius-md, 6px);
    background: var(--color-surface);
    color: var(--color-primary);
    font: inherit;
    font-size: 0.92rem;
    box-sizing: border-box;
  }

  .asst__confirm {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 0.5rem 1rem;
    padding: 0.6rem 1rem;
    border-bottom: 1px solid var(--color-border);
    background: var(--color-accent-rose-soft);
  }

  .asst__confirm p {
    margin: 0;
    flex: 1 1 16rem;
    font-size: 0.88rem;
    line-height: 1.45;
    color: var(--color-primary);
  }

  .asst__confirm-actions {
    display: flex;
    gap: 0.4rem;
  }

  /* ── Buttons ── */
  .asst__btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.35rem;
    min-height: 40px;
    padding: 0 0.9rem;
    border: 1px solid var(--color-border-strong);
    border-radius: var(--radius-md, 6px);
    background: var(--color-surface);
    color: var(--color-primary);
    font: inherit;
    font-size: 0.86rem;
    font-weight: 600;
    text-decoration: none;
    white-space: nowrap;
    cursor: pointer;
  }

  .asst__btn:hover:not(:disabled) {
    background: var(--color-surface-hover);
  }

  .asst__btn:disabled {
    opacity: 0.6;
    cursor: default;
  }

  .asst__btn--primary {
    border-color: var(--color-tertiary);
    background: var(--color-tertiary);
    color: var(--color-on-primary);
  }

  .asst__btn--primary:hover:not(:disabled) {
    background: var(--color-tertiary-hover);
  }

  .asst__btn--danger {
    border-color: var(--color-accent-rose);
    background: var(--color-accent-rose);
    color: var(--color-on-primary);
  }

  .asst__btn--danger:hover:not(:disabled) {
    background: color-mix(in oklab, var(--color-accent-rose) 88%, black);
  }

  /* ── Thread ── */
  .asst__thread {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    overflow-x: hidden;
    scrollbar-width: thin;
    padding: 1.25rem 1rem 1.5rem;
  }

  .asst__thread .asst__column {
    display: flex;
    flex-direction: column;
    gap: 1.6rem;
    min-height: 100%;
  }

  .asst__quiet {
    margin: auto;
    font-size: 0.86rem;
    color: var(--color-secondary);
  }

  .asst__state {
    margin: auto 0 0;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 0.5rem;
    padding: 0.5rem 0;
  }

  .asst__state[data-state="consent"],
  .asst__state[data-state="not-configured"],
  .asst__state[role="alert"] {
    margin: auto 0;
    padding: 1.4rem;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg, 10px);
    background: var(--color-surface);
    box-shadow: var(--shadow-card);
  }

  .asst__state h3 {
    margin: 0;
    font-size: 1.2rem;
    font-weight: 700;
    letter-spacing: var(--letter-spacing-heading, -0.02em);
    color: var(--color-primary);
  }

  .asst__state p {
    margin: 0;
    max-width: 36rem;
    font-size: 0.92rem;
    line-height: 1.55;
    color: var(--color-secondary);
  }

  .asst__state .asst__btn {
    margin-top: 0.4rem;
  }

  .asst__state-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 2.6rem;
    height: 2.6rem;
    border-radius: var(--radius-md, 6px);
    background: var(--color-surface-hover);
    color: var(--color-secondary);
  }

  .asst__state-icon--accent {
    background: var(--color-accent-rose-soft);
    color: var(--color-accent-rose);
  }

  .asst__starters {
    margin-bottom: auto;
  }

  .asst__starters h4 {
    margin: 0 0 0.5rem;
    font-size: var(--font-size-label, 0.72rem);
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--color-secondary);
  }

  .asst__starters ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 17rem), 1fr));
    gap: 0.5rem;
  }

  .asst__starter {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 0.2rem;
    width: 100%;
    min-height: 3.6rem;
    padding: 0.65rem 0.8rem;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg, 10px);
    background: var(--color-surface);
    color: var(--color-primary);
    font: inherit;
    text-align: left;
    white-space: normal;
    overflow-wrap: anywhere;
    box-sizing: border-box;
    cursor: pointer;
    transition:
      background var(--duration-ui, 180ms) var(--ease-out),
      transform var(--duration-press, 140ms) var(--ease-out);
  }

  .asst__starter:hover:not(:disabled) {
    background: var(--color-surface-hover);
  }

  .asst__starter:active:not(:disabled) {
    transform: scale(0.985);
  }

  .asst__starter:disabled {
    opacity: 0.6;
    cursor: default;
  }

  .asst__starter-q {
    font-size: 0.9rem;
    font-weight: 600;
    line-height: 1.35;
  }

  .asst__starter-hint {
    font-size: 0.78rem;
    color: var(--color-secondary);
  }

  /* ── Composer ── */
  .asst__composer {
    padding: 0.6rem 1rem calc(0.6rem + env(safe-area-inset-bottom, 0px));
    border-top: 1px solid var(--color-border);
    background: var(--color-surface);
  }

  .asst__form {
    display: flex;
    align-items: flex-end;
    gap: 0.5rem;
    padding: 0.3rem 0.3rem 0.3rem 0.75rem;
    border: 1px solid var(--color-border-strong);
    border-radius: var(--radius-lg, 10px);
    background: var(--color-surface);
    transition: box-shadow var(--duration-ui, 180ms) var(--ease-out);
  }

  .asst__form:focus-within {
    border-color: var(--color-tertiary);
    box-shadow: 0 0 0 3px var(--ui-ring, color-mix(in oklab, var(--color-tertiary) 26%, transparent));
  }

  .asst__form[data-disabled="true"] {
    background: var(--color-surface-subtle);
  }

  .asst__input {
    flex: 1;
    min-width: 0;
    min-height: 40px;
    max-height: 200px;
    padding: 0.55rem 0;
    border: 0;
    outline: 0;
    resize: none;
    background: transparent;
    color: var(--color-primary);
    font: inherit;
    /* 16px keeps iOS from zooming the page when the field is focused. */
    font-size: 1rem;
    line-height: 1.45;
    box-sizing: border-box;
  }

  /* The form draws the focus ring; the field itself stays bare. */
  .asst__input:focus,
  .asst__input:focus-visible {
    outline: none;
    border: 0;
    box-shadow: none;
  }

  .asst__input::placeholder {
    color: color-mix(in oklab, var(--color-secondary) 75%, transparent);
  }

  .asst__send {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 40px;
    height: 40px;
    flex-shrink: 0;
    padding: 0;
    border: 0;
    border-radius: var(--radius-md, 6px);
    background: var(--color-tertiary);
    color: var(--color-on-primary);
    cursor: pointer;
    transition: transform var(--duration-press, 140ms) var(--ease-out);
  }

  .asst__send:hover:not(:disabled) {
    background: var(--color-tertiary-hover);
  }

  .asst__send:active:not(:disabled) {
    transform: scale(0.94);
  }

  .asst__send:disabled {
    background: var(--color-surface-active);
    color: var(--color-secondary);
    cursor: default;
  }

  .asst__send--stop {
    background: var(--color-primary);
  }

  .asst__send--stop:hover:not(:disabled) {
    background: color-mix(in oklab, var(--color-primary) 85%, var(--color-surface));
  }

  .asst__hint {
    margin: 0.35rem 0 0;
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 0.15rem 1rem;
    font-size: 0.74rem;
    color: var(--color-secondary);
  }

  .asst__hint[data-error="true"] {
    color: var(--color-accent-rose);
  }

  .asst__hint a,
  .asst__banner a {
    color: inherit;
    font-weight: 600;
    text-underline-offset: 2px;
  }

  .asst__banner {
    margin: 0 0 0.5rem;
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.4rem;
    padding: 0.5rem 0.7rem;
    border-radius: var(--radius-md, 6px);
    background: var(--color-accent-rose-soft);
    color: var(--color-accent-rose);
    font-size: 0.84rem;
    line-height: 1.4;
  }

  .asst__banner span {
    flex: 1;
    min-width: 12rem;
    color: var(--color-primary);
  }

  .asst__icon-btn:focus-visible,
  .asst__btn:focus-visible,
  .asst__starter:focus-visible,
  .asst__send:focus-visible,
  .asst__rename-input:focus-visible,
  .asst__hint a:focus-visible,
  .asst__banner a:focus-visible {
    outline: 2px solid var(--color-tertiary);
    outline-offset: 2px;
  }

  /* ── Narrow: the list becomes a panel over the thread ── */
  @container asst (max-width: 760px) {
    .asst__list {
      position: absolute;
      inset: 0 auto 0 0;
      z-index: 3;
      width: min(19rem, 86%);
      border-right: 1px solid var(--color-border-strong);
      transform: translateX(-102%);
      visibility: hidden;
      transition:
        transform var(--duration-drawer, 280ms) var(--ease-drawer),
        visibility 0s linear var(--duration-drawer, 280ms);
    }

    .asst[data-list-open="true"] .asst__list {
      box-shadow: var(--shadow-modal);
      transform: translateX(0);
      visibility: visible;
      transition:
        transform var(--duration-drawer, 280ms) var(--ease-drawer),
        visibility 0s;
    }

    .asst__scrim {
      display: block;
      position: absolute;
      inset: 0;
      z-index: 2;
      border: 0;
      padding: 0;
      background: var(--ui-overlay, rgb(0 0 0 / 0.4));
      opacity: 0;
      pointer-events: none;
      transition: opacity var(--duration-drawer, 280ms) var(--ease-out);
    }

    .asst[data-list-open="true"] .asst__scrim {
      opacity: 1;
      pointer-events: auto;
    }

    .asst__list-toggle {
      display: inline-flex;
    }

    .asst__head {
      padding: 0.35rem 0.5rem;
    }

    .asst__thread {
      padding: 1rem 0.75rem 1.25rem;
    }

    .asst__composer {
      padding-left: 0.75rem;
      padding-right: 0.75rem;
    }

    .asst__hint-keys {
      display: none;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .asst__list,
    .asst[data-list-open="true"] .asst__list,
    .asst__scrim,
    .asst__starter,
    .asst__send,
    .asst__form {
      transition: none;
    }
    .asst__starter:active:not(:disabled),
    .asst__send:active:not(:disabled) {
      transform: none;
    }
  }
</style>
