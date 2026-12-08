<script lang="ts">
  import type { KnowledgeEntityType } from "../lib/knowledge/refs"

  interface AskCitation {
    index: number
    entityType: KnowledgeEntityType
    entityId: string
    title: string
    href: string
    snippet: string
  }

  interface AnswerSegment {
    kind: "text" | "citation"
    value: string
    citation?: AskCitation
  }

  interface Props {
    placeholder?: string
  }

  const { placeholder = "Ask anything from Brian's published articles & public notes…" }: Props =
    $props()

  let question = $state("")
  let loading = $state(false)
  let error = $state<string | null>(null)
  let answer = $state<string | null>(null)
  let citations = $state.raw<AskCitation[]>([])
  let retrievalMode = $state<"semantic" | "keyword" | null>(null)

  const citationsByIndex = $derived.by(() => {
    const map = new Map<number, AskCitation>()
    for (const c of citations) map.set(c.index, c)
    return map
  })

  const parsedSegments = $derived.by((): AnswerSegment[] => {
    if (!answer) return []
    const segments: AnswerSegment[] = []
    const regex = /\[(\d+)\]/g
    let cursor = 0

    for (const match of answer.matchAll(regex)) {
      const start = match.index ?? 0
      if (start > cursor) {
        segments.push({ kind: "text", value: answer.slice(cursor, start) })
      }
      const num = Number(match[1])
      const cit = citationsByIndex.get(num)
      if (cit) {
        segments.push({ kind: "citation", value: `[${num}]`, citation: cit })
      } else {
        segments.push({ kind: "text", value: match[0] })
      }
      cursor = start + match[0].length
    }

    if (cursor < answer.length) {
      segments.push({ kind: "text", value: answer.slice(cursor) })
    }
    return segments
  })

  function openCitationInDrawer(citation: AskCitation) {
    if (typeof window === "undefined") return
    window.dispatchEvent(
      new CustomEvent("anh:open-knowledge-drawer", {
        detail: { type: citation.entityType, id: citation.entityId },
      }),
    )
  }

  async function handleSubmit(e: SubmitEvent) {
    e.preventDefault()
    const trimmed = question.trim()
    if (trimmed.length < 3 || loading) return

    loading = true
    error = null
    answer = null
    citations = []
    retrievalMode = null

    try {
      const res = await fetch("/api/ai/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: trimmed }),
      })
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean
        error?: string
        answer?: string
        citations?: AskCitation[]
        retrievalMode?: "semantic" | "keyword"
      } | null
      if (!res.ok || !data?.ok) {
        error = data?.error ?? `Could not answer that question (${res.status}).`
        return
      }
      answer = data.answer ?? ""
      citations = Array.isArray(data.citations) ? data.citations : []
      retrievalMode = data.retrievalMode ?? null
    } catch {
      error = "Network error while asking anh.pw."
    } finally {
      loading = false
    }
  }
</script>

<div class="ask-brain">
  <form class="ask-brain__form" onsubmit={handleSubmit}>
    <input
      type="text"
      class="ask-brain__input"
      bind:value={question}
      {placeholder}
      maxlength={500}
      disabled={loading}
      aria-label="Ask anh.pw"
    />
    <button
      type="submit"
      class="ask-brain__submit"
      disabled={loading || question.trim().length < 3}
    >
      {loading ? "Thinking…" : "Ask"}
    </button>
  </form>

  {#if error}
    <div class="ask-brain__error" role="alert">{error}</div>
  {/if}

  {#if answer !== null}
    <div class="ask-brain__card">
      <div class="ask-brain__card-header">
        <span class="ask-brain__label">Grounded Answer</span>
        {#if retrievalMode}
          <span class="ask-brain__mode">
            {retrievalMode === "semantic" ? "Semantic RAG" : "Keyword RAG"}
          </span>
        {/if}
      </div>

      <div class="ask-brain__answer">
        {#each parsedSegments as seg, idx (idx)}
          {#if seg.kind === "citation" && seg.citation}
            {@const cit = seg.citation}
            <a
              href={cit.href}
              class="ask-brain__cite-chip"
              data-knowledge-ref="true"
              data-ref-type={cit.entityType}
              data-ref-id={cit.entityId}
              data-ref-status="active"
              data-ref-title={cit.title}
              data-ref-desc={cit.snippet}
              title={`Open "${cit.title}" in drawer`}
              onclick={(e) => {
                if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                  e.preventDefault()
                  openCitationInDrawer(cit)
                }
              }}
            >
              {seg.value}
            </a>
          {:else}
            {seg.value}
          {/if}
        {/each}
      </div>

      {#if citations.length > 0}
        <div class="ask-brain__sources">
          <div class="ask-brain__sources-heading">Sources ({citations.length})</div>
          <div class="ask-brain__sources-list">
            {#each citations as cit (cit.index)}
              <a
                href={cit.href}
                class="ask-brain__source-btn"
                data-knowledge-ref="true"
                data-ref-type={cit.entityType}
                data-ref-id={cit.entityId}
                data-ref-status="active"
                data-ref-title={cit.title}
                data-ref-desc={cit.snippet}
                onclick={(e) => {
                  if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                    e.preventDefault()
                    openCitationInDrawer(cit)
                  }
                }}
              >
                <span class="ask-brain__source-num">[{cit.index}]</span>
                <span class="ask-brain__source-kind">
                  {cit.entityType === "memo" ? "🌱 Note" : "📰 Article"}
                </span>
                <span class="ask-brain__source-title">{cit.title}</span>
              </a>
            {/each}
          </div>
        </div>
      {/if}
    </div>
  {/if}
</div>

<style>
  .ask-brain {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }

  .ask-brain__form {
    display: flex;
    gap: 10px;
    background: var(--color-surface, #ffffff);
    border: 1px solid var(--color-border, #e5e2dc);
    border-radius: 10px;
    padding: 6px 6px 6px 14px;
  }

  .ask-brain__form:focus-within {
    border-color: var(--color-tertiary, #b55c4d);
  }

  .ask-brain__input {
    flex: 1;
    border: none;
    outline: none;
    padding: 4px 0;
    background: transparent;
    font-size: 0.96rem;
    color: var(--color-primary);
  }

  .ask-brain__submit {
    border: none;
    border-radius: 7px;
    padding: 9px 18px;
    background: var(--color-tertiary, #b55c4d);
    color: var(--color-on-primary, #ffffff);
    font-size: 0.88rem;
    font-weight: 600;
    cursor: pointer;
    transition: opacity 120ms ease;
  }

  .ask-brain__submit:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  .ask-brain__error {
    padding: 12px 14px;
    border-radius: 8px;
    background: var(--color-surface, #ffffff);
    border: 1px solid var(--color-tertiary, #b55c4d);
    color: var(--color-tertiary, #b55c4d);
    font-size: 0.88rem;
  }

  .ask-brain__card {
    background: var(--color-surface, #ffffff);
    border: 1px solid var(--color-border, #e5e2dc);
    border-radius: 10px;
    padding: 20px 22px;
    display: flex;
    flex-direction: column;
    gap: 16px;
  }

  .ask-brain__card-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .ask-brain__label {
    font-size: 0.74rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--color-secondary, #706a60);
  }

  .ask-brain__mode {
    font-size: 0.7rem;
    font-weight: 600;
    color: var(--color-secondary, #706a60);
    background: var(--color-neutral, #f7f6f3);
    border: 1px solid var(--color-border, #e5e2dc);
    padding: 2px 8px;
    border-radius: 999px;
  }

  .ask-brain__answer {
    font-size: 0.96rem;
    line-height: 1.7;
    color: var(--color-primary, #191918);
    white-space: pre-wrap;
  }

  .ask-brain__cite-chip {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border: 1px solid var(--color-border);
    background: var(--color-neutral);
    color: var(--color-tertiary);
    text-decoration: none;
    border-radius: 5px;
    padding: 0 5px;
    margin: 0 2px;
    font-size: 0.78rem;
    font-weight: 700;
    cursor: pointer;
    vertical-align: baseline;
  }

  .ask-brain__cite-chip:hover {
    border-color: var(--color-tertiary, #b55c4d);
  }

  .ask-brain__sources {
    padding-top: 14px;
    border-top: 1px solid var(--color-border, #e5e2dc);
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .ask-brain__sources-heading {
    font-size: 0.74rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--color-secondary, #706a60);
  }

  .ask-brain__sources-list {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .ask-brain__source-btn {
    display: flex;
    align-items: center;
    gap: 8px;
    text-align: left;
    text-decoration: none;
    padding: 8px 10px;
    border-radius: 8px;
    border: 1px solid var(--color-border);
    background: var(--color-neutral);
    color: var(--color-primary);
    cursor: pointer;
    font-size: 0.84rem;
  }

  .ask-brain__source-btn:hover {
    border-color: var(--color-tertiary, #b55c4d);
  }

  .ask-brain__source-num {
    font-weight: 700;
    color: var(--color-tertiary, #b55c4d);
  }

  .ask-brain__source-kind {
    font-size: 0.74rem;
    color: var(--color-secondary, #706a60);
    white-space: nowrap;
  }

  .ask-brain__source-title {
    font-weight: 600;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
