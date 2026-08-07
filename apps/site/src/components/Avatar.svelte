<script lang="ts">
  interface Props {
    src: string
    alt: string
    size?: number
    class?: string
  }

  const { src, alt, size = 32, class: className = "" }: Props = $props()
</script>

<img
  src={src}
  alt={alt}
  width={size}
  height={size}
  class="avatar {className}"
  loading="lazy"
  decoding="async"
/>

<style>
  .avatar {
    border-radius: 50%;
    object-fit: cover;
    flex-shrink: 0;
    display: block;
  }
</style>
