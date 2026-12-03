<script lang="ts">
  import ImageLightbox, { type LightboxImage } from "./ImageLightbox.svelte"

  interface Props {
    images: LightboxImage[]
    variant?: "detail" | "feed"
  }

  const { images, variant = "detail" }: Props = $props()

  let openIndex = $state<number | null>(null)

  const feedVisible = $derived(variant === "feed" ? images.slice(0, 3) : images)
  const overflowCount = $derived(
    variant === "feed" && images.length > 3 ? images.length - 3 : 0,
  )
  const feedLayout = $derived(
    images.length === 1 ? "one" : images.length === 2 ? "two" : "many",
  )

  function openAt(index: number) {
    openIndex = index
  }
</script>

{#if images.length > 0}
  <div
    class={[
      "image-gallery",
      variant === "feed" ? "image-gallery--feed" : "image-gallery--detail",
      variant === "feed" && `image-gallery--feed-${feedLayout}`,
    ]}
    data-variant={variant}
    data-count={images.length}
  >
    {#if variant === "feed"}
      {#each feedVisible as image, index (image.src + index)}
        <button
          type="button"
          class="image-gallery__cell"
          onclick={() => openAt(index)}
          aria-label={image.alt || `Open image ${index + 1}`}
        >
          <img
            src={image.msrc ?? image.src}
            alt={image.alt ?? ""}
            loading="lazy"
            decoding="async"
            width={image.width ?? undefined}
            height={image.height ?? undefined}
          />
          {#if overflowCount > 0 && index === feedVisible.length - 1}
            <span class="image-gallery__more" aria-hidden="true">+{overflowCount}</span>
          {/if}
        </button>
      {/each}
    {:else}
      {#each images as image, index (image.src + index)}
        <button
          type="button"
          class="image-gallery__cell"
          onclick={() => openAt(index)}
          aria-label={image.alt || `Open image ${index + 1}`}
        >
          <img
            src={image.msrc ?? image.src}
            alt={image.alt ?? ""}
            loading="lazy"
            decoding="async"
            width={image.width ?? undefined}
            height={image.height ?? undefined}
          />
        </button>
      {/each}
    {/if}
  </div>

  <ImageLightbox {images} bind:openIndex />
{/if}

<style>
  .image-gallery {
    display: grid;
    gap: var(--spacing-sm, 8px);
    width: 100%;
  }

  .image-gallery__cell {
    position: relative;
    display: block;
    width: 100%;
    padding: 0;
    margin: 0;
    border: 0;
    border-radius: var(--radius-md, 6px);
    overflow: hidden;
    cursor: zoom-in;
    background: color-mix(in srgb, var(--color-secondary) 12%, var(--color-neutral));
    text-align: left;
  }

  .image-gallery__cell:focus-visible {
    outline: 2px solid var(--color-tertiary);
    outline-offset: 2px;
  }

  .image-gallery__cell img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
    transition: transform 0.25s ease;
  }

  @media (hover: hover) and (pointer: fine) {
    .image-gallery__cell:hover img {
      transform: scale(1.02);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .image-gallery__cell img {
      transition: none;
    }
    .image-gallery__cell:hover img {
      transform: none;
    }
  }

  .image-gallery__more {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    background: color-mix(in srgb, #191918 48%, transparent);
    color: #f7f6f3;
    font-family: var(--font-family-sans);
    font-size: 1.35rem;
    font-weight: 650;
    letter-spacing: 0.02em;
  }

  /* ── Feed: compact mosaic ── */
  .image-gallery--feed {
    gap: 4px;
    border-radius: var(--radius-md, 6px);
    overflow: hidden;
  }

  .image-gallery--feed .image-gallery__cell {
    border-radius: 0;
    aspect-ratio: 1;
    min-height: 0;
  }

  .image-gallery--feed-one {
    grid-template-columns: 1fr;
  }

  .image-gallery--feed-one .image-gallery__cell {
    aspect-ratio: 16 / 10;
    max-height: 420px;
  }

  .image-gallery--feed-two {
    grid-template-columns: 1fr 1fr;
  }

  .image-gallery--feed-many {
    grid-template-columns: 1.2fr 1fr;
    grid-template-rows: 1fr 1fr;
    min-height: 220px;
    max-height: 360px;
  }

  .image-gallery--feed-many .image-gallery__cell:first-child {
    grid-row: 1 / span 2;
    aspect-ratio: auto;
    height: 100%;
  }

  .image-gallery--feed-many .image-gallery__cell:not(:first-child) {
    aspect-ratio: auto;
    min-height: 0;
  }

  /* When only 3 items in many layout but the third sits alone — still fine */
  .image-gallery--feed-many:has(.image-gallery__cell:nth-child(2):last-child) {
    grid-template-columns: 1fr 1fr;
    grid-template-rows: 1fr;
  }

  .image-gallery--feed-many:has(.image-gallery__cell:nth-child(2):last-child)
    .image-gallery__cell:first-child {
    grid-row: auto;
  }

  /* ── Detail: larger grid, all images ── */
  .image-gallery--detail {
    gap: var(--spacing-md, 16px);
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 220px), 1fr));
  }

  .image-gallery--detail .image-gallery__cell {
    aspect-ratio: 4 / 3;
  }

  .image-gallery--detail:has(.image-gallery__cell:only-child) {
    grid-template-columns: 1fr;
  }

  .image-gallery--detail:has(.image-gallery__cell:only-child) .image-gallery__cell {
    aspect-ratio: 16 / 10;
    max-height: 640px;
  }

  .image-gallery--detail:has(.image-gallery__cell:nth-child(2):last-child) {
    grid-template-columns: 1fr 1fr;
  }

  @media (max-width: 560px) {
    .image-gallery--detail {
      grid-template-columns: 1fr 1fr;
      gap: var(--spacing-sm, 8px);
    }

    .image-gallery--feed-many {
      min-height: 180px;
      max-height: 280px;
    }
  }
</style>
