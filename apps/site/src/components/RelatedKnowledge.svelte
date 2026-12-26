<script lang="ts">
  import { getMemoMaturityInfo, type KnowledgeEntityType, type MemoMaturity } from "../lib/knowledge/refs"
  import SiteIcon from "./SiteIcon.svelte"

  export interface RelatedViewItem {
    entityType: KnowledgeEntityType
    entityId: string
    title: string
    description: string
    href: string
    contentType: string | null
    maturity: MemoMaturity | null
    score: number
  }

  interface Props {
    items: RelatedViewItem[]
    heading?: string
  }

  const { items, heading = "Related notes & articles" }: Props = $props()
</script>

{#if items.length > 0}
  <section class="kg-related" aria-label={heading}>
    <header class="kg-related__header">
      <h2 class="kg-related__title">{heading}</h2>
      <span class="kg-related__badge">Semantic</span>
    </header>

    <div class="kg-related__grid">
      {#each items as item (`${item.entityType}:${item.entityId}`)}
        {@const mat = item.entityType === "memo" ? getMemoMaturityInfo(item.maturity) : null}
        <article class="kg-related__card">
          <a
            href={item.href}
            class="kg-related__link"
            data-knowledge-ref="true"
            data-ref-type={item.entityType}
            data-ref-id={item.entityId}
            data-ref-status="active"
            data-ref-title={item.title}
            data-ref-desc={item.description}
            data-ref-maturity={item.maturity ?? undefined}
            data-ref-content-type={item.contentType ?? undefined}
          >
            <div class="kg-related__meta">
              {#if mat}
                <SiteIcon name="note" size={13} />
                <span>Note · {mat.label}</span>
              {:else}
                <SiteIcon name="article" size={13} />
                <span>{item.contentType ?? "Article"}</span>
              {/if}
            </div>
            <div class="kg-related__item-title">{item.title}</div>
            {#if item.description}
              <p class="kg-related__item-desc">{item.description}</p>
            {/if}
          </a>
          <a
            href={item.href}
            class="kg-related__direct"
            data-knowledge-direct-nav="true"
            title="Open full page"
            aria-label={`Open ${item.title} full page`}
          >
            <SiteIcon name="external" size={15} />
          </a>
        </article>
      {/each}
    </div>
  </section>
{/if}

<style>
  .kg-related {
    margin-top: 2rem;
    padding-top: 1.5rem;
    border-top: 1px solid var(--color-border, #e5e2dc);
  }

  .kg-related__header {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-bottom: 14px;
  }

  .kg-related__title {
    margin: 0;
    font-size: 0.78rem;
    font-weight: 700;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--color-secondary, #706a60);
  }

  .kg-related__badge {
    font-size: 0.68rem;
    font-weight: 600;
    color: var(--color-secondary, #706a60);
    background: var(--color-neutral, #f7f6f3);
    border: 1px solid var(--color-border, #e5e2dc);
    padding: 1px 7px;
    border-radius: 999px;
  }

  .kg-related__grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
    gap: 12px;
  }

  .kg-related__card {
    position: relative;
    background: var(--color-surface, #ffffff);
    border: 1px solid var(--color-border, #e5e2dc);
    border-radius: 10px;
    transition: border-color 140ms ease;
  }

  .kg-related__card:hover {
    border-color: var(--color-tertiary, #b55c4d);
  }

  .kg-related__link {
    display: flex;
    flex-direction: column;
    gap: 5px;
    padding: 12px 34px 12px 14px;
    text-decoration: none;
    color: inherit;
    height: 100%;
  }

  .kg-related__meta {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-size: 0.72rem;
    font-weight: 600;
    color: var(--color-secondary, #706a60);
    text-transform: capitalize;
  }

  .kg-related__item-title {
    font-size: 0.9rem;
    font-weight: 600;
    line-height: 1.35;
    color: var(--color-primary, #191918);
  }

  .kg-related__item-desc {
    margin: 0;
    font-size: 0.8rem;
    line-height: 1.45;
    color: var(--color-secondary, #706a60);
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }

  .kg-related__direct {
    position: absolute;
    top: 10px;
    right: 10px;
    width: 24px;
    height: 24px;
    border-radius: 6px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: 0.78rem;
    color: var(--color-secondary, #706a60);
    text-decoration: none;
  }

  .kg-related__direct:hover {
    background: var(--color-neutral, #f7f6f3);
    color: var(--color-tertiary, #b55c4d);
  }
</style>
