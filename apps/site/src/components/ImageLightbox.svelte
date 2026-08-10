<script lang="ts" module>
  export type LightboxImage = {
    src: string
    width?: number | null
    height?: number | null
    alt?: string
    msrc?: string
  }

  export const DEFAULT_WIDTH = 1920
  export const DEFAULT_HEIGHT = 1280
</script>

<script lang="ts">
  import { onDestroy, untrack } from "svelte"
  import PhotoSwipeLightbox from "photoswipe/lightbox"
  import type PhotoSwipe from "photoswipe"
  import "photoswipe/style.css"

  interface Props {
    images: LightboxImage[]
    openIndex?: number | null
  }

  let { images, openIndex = $bindable(null) }: Props = $props()

  let lightbox: PhotoSwipeLightbox | null = null
  let opening = false

  function toSlideData(image: LightboxImage) {
    return {
      src: image.src,
      width: image.width && image.width > 0 ? image.width : DEFAULT_WIDTH,
      height: image.height && image.height > 0 ? image.height : DEFAULT_HEIGHT,
      alt: image.alt ?? "",
      msrc: image.msrc ?? image.src,
    }
  }

  function buildDataSource() {
    return images.map(toSlideData)
  }

  function ensureLightbox() {
    if (lightbox) return lightbox

    lightbox = new PhotoSwipeLightbox({
      dataSource: buildDataSource(),
      pswpModule: () => import("photoswipe"),
      showHideAnimationType: "fade",
      wheelToZoom: true,
      pinchToClose: true,
      closeOnVerticalDrag: true,
      escKey: true,
      arrowKeys: true,
      loop: images.length > 2,
      bgOpacity: 0.92,
      padding: { top: 24, bottom: 88, left: 16, right: 16 },
      // Default UI already includes zoom, close, counter, arrows
      imageClickAction: "zoom",
      tapAction: "toggle-controls",
      doubleTapAction: "zoom",
    })

    lightbox.on("uiRegister", () => {
      const pswp = lightbox?.pswp
      if (!pswp) return

      pswp.ui?.registerElement({
        name: "thumbnails",
        className: "pswp__thumbnails",
        appendTo: "wrapper",
        order: 9,
        onInit: (el, instance) => {
          el.setAttribute("role", "list")
          el.setAttribute("aria-label", "Image thumbnails")

          const thumbs: HTMLButtonElement[] = []
          let prevIndex = -1

          const render = () => {
            el.replaceChildren()
            thumbs.length = 0
            const items = buildDataSource()

            for (let i = 0; i < items.length; i++) {
              const item = items[i]!
              const btn = document.createElement("button")
              btn.type = "button"
              btn.className = "pswp__thumbnail"
              btn.setAttribute("role", "listitem")
              btn.setAttribute("aria-label", `Go to image ${i + 1}`)
              btn.title = item.alt || `Image ${i + 1}`

              const img = document.createElement("img")
              img.src = item.msrc || item.src
              img.alt = ""
              img.decoding = "async"
              btn.appendChild(img)

              btn.addEventListener("click", (event) => {
                event.preventDefault()
                event.stopPropagation()
                instance.goTo(i)
              })

              el.appendChild(btn)
              thumbs.push(btn)
            }
          }

          const syncActive = () => {
            if (prevIndex >= 0 && thumbs[prevIndex]) {
              thumbs[prevIndex]!.classList.remove("pswp__thumbnail--active")
              thumbs[prevIndex]!.removeAttribute("aria-current")
            }
            const current = instance.currIndex
            if (thumbs[current]) {
              thumbs[current]!.classList.add("pswp__thumbnail--active")
              thumbs[current]!.setAttribute("aria-current", "true")
              thumbs[current]!.scrollIntoView({
                behavior: "smooth",
                inline: "center",
                block: "nearest",
              })
            }
            prevIndex = current
          }

          render()
          instance.on("change", syncActive)
          syncActive()
        },
      })
    })

    // If we used fallback dimensions, refine once the image reports natural size
    lightbox.on("loadComplete", (e) => {
      const { content, slide, isError } = e
      if (isError || content.type !== "image") return
      const img = content.element as HTMLImageElement | undefined
      if (!img?.naturalWidth || !img.naturalHeight) return
      const data = content.data
      const usedDefault =
        data.width === DEFAULT_WIDTH && data.height === DEFAULT_HEIGHT
      if (!usedDefault) return
      data.width = img.naturalWidth
      data.height = img.naturalHeight
      slide.updateContentSize(true)
    })

    lightbox.on("close", () => {
      opening = false
      openIndex = null
    })

    lightbox.init()
    return lightbox
  }

  /** Open lightbox at index — callable from parent via component instance. */
  export function open(index: number) {
    if (!Number.isFinite(index) || index < 0 || index >= images.length) return
    openIndex = index
  }

  /** Close lightbox and clear bindable index. */
  export function close() {
    lightbox?.pswp?.close()
    openIndex = null
  }

  // Sync bindable openIndex ↔ PhotoSwipe (third-party imperative API)
  $effect(() => {
    const index = openIndex
    const count = images.length

    untrack(() => {
      if (index === null || index === undefined) {
        lightbox?.pswp?.close()
        return
      }

      if (!Number.isFinite(index) || index < 0 || index >= count) {
        openIndex = null
        return
      }

      if (opening) return
      opening = true

      const lb = ensureLightbox()
      lb.options.dataSource = buildDataSource()
      lb.options.loop = count > 2

      const pswp = lb.pswp as PhotoSwipe | undefined
      if (pswp) {
        if (pswp.currIndex !== index) pswp.goTo(index)
        opening = false
        return
      }

      lb.loadAndOpen(index)
      queueMicrotask(() => {
        opening = false
      })
    })
  })

  onDestroy(() => {
    lightbox?.destroy()
    lightbox = null
  })
</script>

<style>
  :global(.pswp__thumbnails) {
    position: absolute;
    left: 50%;
    bottom: 16px;
    transform: translateX(-50%);
    display: flex;
    gap: 8px;
    max-width: min(92vw, 720px);
    padding: 8px 10px;
    overflow-x: auto;
    overflow-y: hidden;
    scrollbar-width: thin;
    border-radius: var(--radius-lg, 10px);
    background: color-mix(in srgb, #191918 72%, transparent);
    backdrop-filter: blur(8px);
    -webkit-backdrop-filter: blur(8px);
    z-index: 10;
    pointer-events: auto;
  }

  :global(.pswp__thumbnail) {
    flex: 0 0 auto;
    width: 56px;
    height: 56px;
    padding: 0;
    margin: 0;
    border: 2px solid transparent;
    border-radius: var(--radius-sm, 4px);
    overflow: hidden;
    cursor: pointer;
    background: color-mix(in srgb, #706a60 35%, transparent);
    opacity: 0.72;
    transition:
      opacity 0.15s ease,
      border-color 0.15s ease,
      transform 0.15s ease;
  }

  :global(.pswp__thumbnail:hover),
  :global(.pswp__thumbnail:focus-visible) {
    opacity: 1;
    outline: none;
  }

  :global(.pswp__thumbnail--active) {
    opacity: 1;
    border-color: #f7f6f3;
    transform: translateY(-1px);
  }

  :global(.pswp__thumbnail img) {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
</style>
