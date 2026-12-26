<script lang="ts">
  import type { KnowledgeEntityType } from "../lib/knowledge/refs"
  import type { ShelfKind, ShelfStatus } from "../lib/models/shelf"
  import { sanitizeHttpUrl } from "../lib/notes/linkDetails"
  import SiteIcon, { type IconName } from "./SiteIcon.svelte"
  import VirtualWindow from "./VirtualWindow.svelte"

  export interface ResolvedShelfLink {
    type: KnowledgeEntityType
    id: string
    title: string
    description: string
    href: string
    maturity: string | null
    contentType: string | null
  }

  export interface PublicShelfItem {
    id: string
    kind: ShelfKind
    status: ShelfStatus
    title: string
    creator: string | null
    url: string | null
    rating: number | null
    takeaway: string
    updatedAt: string
    links: ResolvedShelfLink[]
  }

  interface Props {
    items: PublicShelfItem[]
  }

  const { items }: Props = $props()

  const KIND_LABELS: Record<ShelfKind, { icon: IconName; label: string }> = {
    book: { icon: "book", label: "Book" },
    paper: { icon: "article", label: "Paper" },
    video: { icon: "video", label: "Video" },
    podcast: { icon: "headphones", label: "Podcast" },
    course: { icon: "cap", label: "Course" },
  }

  const STATUS_TABS: Array<{ value: "all" | ShelfStatus; label: string }> = [
    { value: "all", label: "All" },
    { value: "consuming", label: "In Progress" },
    { value: "finished", label: "Finished" },
    { value: "queued", label: "Up Next" },
    { value: "dropped", label: "Shelved" },
  ]

  let activeStatus = $state<"all" | ShelfStatus>("all")
  let activeKind = $state<"all" | ShelfKind>("all")

  const filtered = $derived.by(() => {
    return items.filter((item) => {
      if (activeStatus !== "all" && item.status !== activeStatus) return false
      if (activeKind !== "all" && item.kind !== activeKind) return false
      return true
    })
  })
</script>

<div class="shelf-gallery">
  <div class="shelf-filters">
    <div class="shelf-pills" role="group" aria-label="Filter by status">
      {#each STATUS_TABS as tab (tab.value)}
        <button
          type="button"
          aria-pressed={activeStatus === tab.value}
          class={["shelf-pill", activeStatus === tab.value && "is-active"]}
          onclick={() => (activeStatus = tab.value)}
        >
          {tab.label}
        </button>
      {/each}
    </div>

    <div class="shelf-pills" role="group" aria-label="Filter by kind">
      <button
        type="button"
        aria-pressed={activeKind === "all"}
        class={["shelf-pill", activeKind === "all" && "is-active"]}
        onclick={() => (activeKind = "all")}
      >
        All kinds
      </button>
      {#each Object.entries(KIND_LABELS) as [k, meta] (k)}
        <button
          type="button"
          aria-pressed={activeKind === k}
          class={["shelf-pill", activeKind === k && "is-active"]}
          onclick={() => (activeKind = k as ShelfKind)}
        >
          <SiteIcon name={meta.icon} size={14} />
          {meta.label}
        </button>
      {/each}
    </div>
  </div>

  {#if filtered.length === 0}
    <div class="shelf-empty">No items match this filter yet.</div>
  {:else}
    <VirtualWindow
      items={filtered}
      getKey={(item) => item.id}
      layout="grid"
      minColumnWidth={280}
      estimateSize={180}
      gap={14}
      class="shelf-grid"
    >
      {#snippet item(item)}
        {@const kindMeta = KIND_LABELS[item.kind]}
        {@const safeUrl = sanitizeHttpUrl(item.url)}
        <article class="shelf-card">
          <div class="shelf-card__top">
            <span class="shelf-card__kind">
              <SiteIcon name={kindMeta.icon} size={14} />
              {kindMeta.label}
            </span>
            <span class="shelf-card__status" data-status={item.status}>
              {STATUS_TABS.find((t) => t.value === item.status)?.label ?? item.status}
            </span>
          </div>

          <h2 class="shelf-card__title">
            {#if safeUrl}
              <a href={safeUrl} target="_blank" rel="noopener noreferrer">
                {item.title}
                <SiteIcon name="external" size={14} class="shelf-card__external" />
              </a>
            {:else}
              {item.title}
            {/if}
          </h2>

          {#if item.creator || item.rating}
            <div class="shelf-card__sub">
              {#if item.creator}
                <span>{item.creator}</span>
              {/if}
              {#if item.rating}
                <span class="shelf-card__rating" role="img" aria-label={`Rated ${item.rating} out of 5`}>
                  {#each [1, 2, 3, 4, 5] as star (star)}
                    <SiteIcon
                      name="star"
                      size={13}
                      class={star <= item.rating ? "shelf-card__star is-on" : "shelf-card__star"}
                    />
                  {/each}
                </span>
              {/if}
            </div>
          {/if}

          {#if item.takeaway}
            <p class="shelf-card__takeaway">{item.takeaway}</p>
          {/if}

          {#if item.links.length > 0}
            <div class="shelf-card__links">
              {#each item.links as ref (`${ref.type}:${ref.id}`)}
                <a
                  href={ref.href}
                  class="knowledge-ref"
                  data-knowledge-ref="true"
                  data-ref-type={ref.type}
                  data-ref-id={ref.id}
                  data-ref-status="active"
                  data-ref-title={ref.title}
                  data-ref-desc={ref.description}
                  data-ref-maturity={ref.maturity ?? undefined}
                  data-ref-content-type={ref.contentType ?? undefined}
                >
                  <SiteIcon name={ref.type === "memo" ? "note" : "article"} size={13} />
                  <span class="knowledge-ref__title">{ref.title}</span>
                </a>
              {/each}
            </div>
          {/if}
        </article>
      {/snippet}
    </VirtualWindow>
  {/if}
</div>

<style>
  .shelf-gallery {
    display: flex;
    flex-direction: column;
    gap: 22px;
  }

  .shelf-filters {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .shelf-pills {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  /* Same pills as the home feed filter: the chosen one is filled and heavier. */
  .shelf-pill {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 34px;
    padding: 0 12px;
    border: none;
    border-radius: 999px;
    background: transparent;
    color: var(--color-secondary);
    font-size: 0.84rem;
    font-weight: 500;
    cursor: pointer;
    transition:
      background-color 150ms ease,
      color 150ms ease;
  }

  @media (hover: hover) and (pointer: fine) {
    .shelf-pill:hover {
      opacity: 1;
      background: var(--color-surface-active);
      color: var(--color-primary);
    }
  }

  .shelf-pill.is-active,
  .shelf-pill.is-active:hover {
    background: var(--color-primary);
    color: var(--color-on-primary);
    font-weight: 600;
  }

  @media (pointer: coarse) {
    .shelf-pill {
      min-height: 40px;
    }
  }

  .shelf-card__kind {
    display: inline-flex;
    align-items: center;
    gap: 5px;
  }

  .shelf-card__title :global(.shelf-card__external) {
    display: inline-block;
    margin-left: 2px;
    vertical-align: -1px;
    color: var(--color-secondary);
  }

  .shelf-empty {
    padding: 40px 20px;
    text-align: center;
    color: var(--color-secondary, #706a60);
    border: 1px dashed var(--color-border, #e5e2dc);
    border-radius: 10px;
  }

  :global(.shelf-grid) {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
    gap: 14px;
  }

  .shelf-card {
    background: var(--color-surface, #ffffff);
    border: 1px solid var(--color-border, #e5e2dc);
    border-radius: 10px;
    padding: 16px 18px;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .shelf-card__top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    font-size: 0.74rem;
    color: var(--color-secondary, #706a60);
  }

  .shelf-card__status {
    padding: 2px 8px;
    border-radius: 999px;
    background: var(--color-neutral, #f7f6f3);
    border: 1px solid var(--color-border, #e5e2dc);
    font-weight: 600;
  }

  .shelf-card__status[data-status="consuming"] {
    color: var(--color-tertiary, #b55c4d);
  }

  .shelf-card__title {
    margin: 0;
    font-size: 1rem;
    line-height: 1.35;
    color: var(--color-primary, #191918);
  }

  .shelf-card__title a {
    color: inherit;
    text-decoration: none;
  }

  .shelf-card__title a:hover {
    color: var(--color-tertiary, #b55c4d);
  }

  .shelf-card__sub {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    font-size: 0.8rem;
    color: var(--color-secondary, #706a60);
  }

  .shelf-card__rating {
    display: inline-flex;
    gap: 1px;
    color: var(--color-border-strong);
  }

  .shelf-card__rating :global(.shelf-card__star.is-on) {
    color: var(--color-accent-amber);
    fill: currentColor;
  }

  .shelf-card__takeaway {
    margin: 0;
    font-size: 0.85rem;
    line-height: 1.5;
    color: var(--color-secondary, #706a60);
  }

  .shelf-card__links {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: 4px;
    padding-top: 10px;
    border-top: 1px solid var(--color-border, #e5e2dc);
  }
</style>
