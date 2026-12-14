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
  import {
    computeStepZoomLevel,
    formatZoomPercent,
    isZoomLevelNear,
    MIN_ZOOM_FLOOR,
  } from "../lib/ui/imageViewer"

  interface Props {
    images: LightboxImage[]
    openIndex?: number | null
  }

  let { images, openIndex = $bindable(null) }: Props = $props()

  let dialogHostEl = $state<HTMLDialogElement | null>(null)
  let lightbox: PhotoSwipeLightbox | null = null
  let opening = false
  let lastFocusedEl: HTMLElement | null = null

  function toSlideData(image: LightboxImage) {
    const hasKnownSize =
      typeof image.width === "number" &&
      image.width > 0 &&
      typeof image.height === "number" &&
      image.height > 0
    return {
      src: image.src,
      width: hasKnownSize ? image.width! : DEFAULT_WIDTH,
      height: hasKnownSize ? image.height! : DEFAULT_HEIGHT,
      alt: image.alt ?? "",
      msrc: image.msrc ?? image.src,
      _needsNaturalSize: !hasKnownSize,
    }
  }

  function buildDataSource() {
    return images.map(toSlideData)
  }

  function stepZoom(pswp: PhotoSwipe, direction: "in" | "out") {
    const slide = pswp.currSlide
    if (!slide || !slide.isZoomable()) return
    const dest = computeStepZoomLevel({
      current: slide.currZoomLevel,
      direction,
      fit: slide.zoomLevels.fit,
      min: slide.zoomLevels.min,
      max: slide.zoomLevels.max,
    })
    slide.zoomTo(dest, undefined, pswp.options.zoomAnimationDuration)
  }

  function zoomToActual(pswp: PhotoSwipe) {
    const slide = pswp.currSlide
    if (!slide || !slide.isZoomable()) return
    slide.zoomTo(1, undefined, pswp.options.zoomAnimationDuration)
  }

  function zoomToFit(pswp: PhotoSwipe) {
    const slide = pswp.currSlide
    if (!slide || !slide.isZoomable()) return
    slide.zoomTo(slide.zoomLevels.fit, undefined, pswp.options.zoomAnimationDuration)
  }

  function closeDialogHost() {
    if (dialogHostEl?.open) {
      dialogHostEl.close()
    }
    if (lastFocusedEl && lastFocusedEl.isConnected) {
      lastFocusedEl.focus({ preventScroll: true })
    }
    lastFocusedEl = null
  }

  function ensureLightbox() {
    if (lightbox) return lightbox

    lightbox = new PhotoSwipeLightbox({
      dataSource: buildDataSource(),
      pswpModule: () => import("photoswipe"),
      appendToEl: dialogHostEl ?? undefined,
      showHideAnimationType: "fade",
      wheelToZoom: true,
      pinchToClose: true,
      closeOnVerticalDrag: true,
      escKey: true,
      arrowKeys: true,
      loop: images.length > 2,
      bgOpacity: 0.92,
      paddingFn: () => ({
        top: 64,
        bottom: images.length > 1 ? 88 : 24,
        left: 16,
        right: 16,
      }),
      zoom: false,
      secondaryZoomLevel: (zl) => (zl.fit < 0.98 ? 1 : Math.min(2, zl.max)),
      maxZoomLevel: (zl) => Math.max(4, zl.fit * 6),
      imageClickAction: "zoom",
      tapAction: "toggle-controls",
      doubleTapAction: "zoom",
    })

    lightbox.on("zoomLevelsUpdate", ({ zoomLevels }) => {
      zoomLevels.min = Math.min(zoomLevels.fit, MIN_ZOOM_FLOOR)
    })

    lightbox.on("keydown", (event) => {
      const pswp = lightbox?.pswp
      const e = event.originalEvent
      if (!pswp || e.metaKey || e.ctrlKey || e.altKey) return

      if (e.key === "+" || e.key === "=") {
        e.preventDefault()
        event.preventDefault()
        stepZoom(pswp, "in")
      } else if (e.key === "-" || e.key === "_") {
        e.preventDefault()
        event.preventDefault()
        stepZoom(pswp, "out")
      } else if (e.key === "0") {
        e.preventDefault()
        event.preventDefault()
        zoomToFit(pswp)
      } else if (e.key === "1") {
        e.preventDefault()
        event.preventDefault()
        zoomToActual(pswp)
      }
    })

    lightbox.on("uiRegister", () => {
      const pswp = lightbox?.pswp
      if (!pswp) return

      pswp.ui?.registerElement({
        name: "zoomControls",
        className: "pswp__zoom-controls",
        appendTo: "bar",
        order: 12,
        onInit: (el, instance) => {
          el.setAttribute("role", "toolbar")
          el.setAttribute("aria-label", "Image zoom controls")

          const zoomOutBtn = document.createElement("button")
          zoomOutBtn.type = "button"
          zoomOutBtn.className = "pswp__zoom-btn"
          zoomOutBtn.textContent = "−"
          zoomOutBtn.title = "Zoom out (-)"
          zoomOutBtn.setAttribute("aria-label", "Zoom out")

          const pctLabel = document.createElement("span")
          pctLabel.className = "pswp__zoom-pct"
          pctLabel.setAttribute("aria-live", "polite")
          pctLabel.textContent = "100%"

          const zoomInBtn = document.createElement("button")
          zoomInBtn.type = "button"
          zoomInBtn.className = "pswp__zoom-btn"
          zoomInBtn.textContent = "+"
          zoomInBtn.title = "Zoom in (+)"
          zoomInBtn.setAttribute("aria-label", "Zoom in")

          const divider = document.createElement("span")
          divider.className = "pswp__zoom-sep"
          divider.setAttribute("aria-hidden", "true")

          const actualBtn = document.createElement("button")
          actualBtn.type = "button"
          actualBtn.className = "pswp__zoom-pill"
          actualBtn.textContent = "100%"
          actualBtn.title = "Actual size 100% (1)"
          actualBtn.setAttribute("aria-label", "Zoom to 100%")

          const fitBtn = document.createElement("button")
          fitBtn.type = "button"
          fitBtn.className = "pswp__zoom-pill"
          fitBtn.textContent = "Fit"
          fitBtn.title = "Fit to screen (0)"
          fitBtn.setAttribute("aria-label", "Fit image to screen")

          zoomOutBtn.addEventListener("click", (ev) => {
            ev.stopPropagation()
            stepZoom(instance, "out")
          })
          zoomInBtn.addEventListener("click", (ev) => {
            ev.stopPropagation()
            stepZoom(instance, "in")
          })
          actualBtn.addEventListener("click", (ev) => {
            ev.stopPropagation()
            zoomToActual(instance)
          })
          fitBtn.addEventListener("click", (ev) => {
            ev.stopPropagation()
            zoomToFit(instance)
          })

          el.append(zoomOutBtn, pctLabel, zoomInBtn, divider, actualBtn, fitBtn)

          const syncZoomUi = () => {
            const slide = instance.currSlide
            if (!slide) return
            const zoomable = slide.isZoomable()
            const curr = slide.currZoomLevel || slide.zoomLevels.initial
            const { fit, min, max } = slide.zoomLevels

            pctLabel.textContent = formatZoomPercent(curr)
            zoomOutBtn.disabled = !zoomable || curr <= min + 0.005
            zoomInBtn.disabled = !zoomable || curr >= max - 0.005
            actualBtn.disabled = !zoomable
            fitBtn.disabled = !zoomable

            const isActual = isZoomLevelNear(curr, 1)
            const isFit = isZoomLevelNear(curr, fit)
            actualBtn.classList.toggle("is-active", isActual)
            actualBtn.setAttribute("aria-pressed", String(isActual))
            fitBtn.classList.toggle("is-active", isFit)
            fitBtn.setAttribute("aria-pressed", String(isFit))
          }

          instance.on("zoomPanUpdate", syncZoomUi)
          instance.on("zoomLevelsUpdate", syncZoomUi)
          instance.on("change", syncZoomUi)
          instance.on("afterSetContent", syncZoomUi)
          syncZoomUi()
        },
      })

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

            if (items.length <= 1) {
              el.style.display = "none"
              return
            }
            el.style.display = "flex"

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
            const thumb = thumbs[current]
            if (thumb) {
              thumb.classList.add("pswp__thumbnail--active")
              thumb.setAttribute("aria-current", "true")
              if (el.scrollWidth > el.clientWidth) {
                const targetLeft = thumb.offsetLeft - (el.clientWidth - thumb.offsetWidth) / 2
                const maxScroll = el.scrollWidth - el.clientWidth
                el.scrollTo({
                  left: Math.max(0, Math.min(maxScroll, targetLeft)),
                  behavior: prevIndex >= 0 ? "smooth" : "auto",
                })
              }
            }
            prevIndex = current
          }

          render()
          instance.on("change", syncActive)
          syncActive()
        },
      })
    })

    function syncSlideNaturalDimensions(
      slide: PhotoSwipe["currSlide"] | undefined,
      content: NonNullable<PhotoSwipe["currSlide"]>["content"] | undefined,
    ) {
      if (!slide || !content || content.type !== "image") return
      const img = content.element as HTMLImageElement | undefined
      if (!img?.naturalWidth || !img.naturalHeight) return
      const data = content.data as ReturnType<typeof toSlideData>
      data._needsNaturalSize = false
      if (
        data.width !== img.naturalWidth ||
        data.height !== img.naturalHeight ||
        content.width !== img.naturalWidth ||
        content.height !== img.naturalHeight ||
        slide.width !== img.naturalWidth ||
        slide.height !== img.naturalHeight
      ) {
        data.width = img.naturalWidth
        data.height = img.naturalHeight
        content.width = img.naturalWidth
        content.height = img.naturalHeight
        slide.width = img.naturalWidth
        slide.height = img.naturalHeight
        if (!slide.heavyAppended || !slide.isActive || slide.currZoomLevel === slide.zoomLevels.initial) {
          slide.calculateSize()
          slide.currentResolution = 0
          slide.zoomAndPanToInitial()
          slide.applyCurrentZoomPan()
          slide.updateContentSize(true)
        } else {
          slide.calculateSize()
          slide.bounds.update(slide.currZoomLevel)
          slide.panTo(slide.pan.x, slide.pan.y)
          slide.updateContentSize(true)
        }
      }
    }

    // Always align slide/content geometry to the decoded natural dimensions
    // (covers preloaded/cached images where loadComplete fires before slide attachment,
    // fallback placeholders, un-decoded lazy images, and EXIF-rotated assets).
    lightbox.on("loadComplete", (e) => {
      if (e.isError) return
      syncSlideNaturalDimensions(e.slide, e.content)
    })

    lightbox.on("afterSetContent", (e) => {
      syncSlideNaturalDimensions(e.slide, e.slide.content)
    })

    lightbox.on("contentActivate", (e) => {
      if (e.content.slide) {
        syncSlideNaturalDimensions(e.content.slide, e.content)
      }
    })

    lightbox.on("close", () => {
      opening = false
      openIndex = null
    })

    lightbox.on("destroy", () => {
      if (openIndex === null) {
        closeDialogHost()
      }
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

      if (dialogHostEl && !dialogHostEl.open) {
        lastFocusedEl = document.activeElement as HTMLElement | null
        dialogHostEl.showModal()
      }

      const lb = ensureLightbox()
      lb.options.appendToEl = dialogHostEl ?? undefined
      lb.options.dataSource = buildDataSource()
      lb.options.loop = count > 2

      const pswp = lb.pswp as PhotoSwipe | undefined
      if (pswp) {
        if (pswp.currIndex !== index) pswp.goTo(index)
        opening = false
        return
      }

      const started = lb.loadAndOpen(index)
      if (!started) {
        closeDialogHost()
      }
      queueMicrotask(() => {
        opening = false
      })
    })
  })

  onDestroy(() => {
    lightbox?.destroy()
    lightbox = null
    closeDialogHost()
  })
</script>

<dialog
  bind:this={dialogHostEl}
  class="pswp-dialog-host"
  aria-label="Image viewer"
  oncancel={(e) => {
    e.preventDefault()
    lightbox?.pswp?.close()
  }}
></dialog>

<style>
  .pswp-dialog-host {
    margin: 0;
    padding: 0;
    border: 0;
    inset: 0;
    width: 100%;
    height: 100%;
    max-width: none;
    max-height: none;
    background: transparent;
    overflow: hidden;
    overflow: clip;
  }

  .pswp-dialog-host::backdrop {
    background: transparent;
  }

  :global(.pswp),
  :global(.pswp__scroll-wrap) {
    overflow: hidden;
    overflow: clip;
  }

  :global(.pswp__img) {
    object-fit: contain;
  }

  :global(.pswp__zoom-controls) {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    height: 36px;
    margin: 12px 6px 0 0;
    padding: 3px 5px;
    border-radius: 9999px;
    background: color-mix(in srgb, #191918 74%, transparent);
    border: 1px solid rgba(255, 255, 255, 0.14);
    backdrop-filter: blur(8px);
    -webkit-backdrop-filter: blur(8px);
    color: #f7f6f3;
    touch-action: manipulation;
  }

  :global(.pswp__zoom-btn),
  :global(.pswp__zoom-pill) {
    appearance: none;
    border: 0;
    background: transparent;
    color: rgba(247, 246, 243, 0.9);
    font-family: var(--font-family-sans, system-ui, sans-serif);
    font-weight: 600;
    line-height: 1;
    height: 28px;
    border-radius: 9999px;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    transition:
      background-color 0.15s ease,
      color 0.15s ease,
      opacity 0.15s ease;
    touch-action: manipulation;
  }

  :global(.pswp__zoom-btn) {
    width: 28px;
    font-size: 16px;
    padding: 0;
  }

  :global(.pswp__zoom-pill) {
    font-size: 12px;
    padding: 0 9px;
  }

  :global(.pswp__zoom-btn:hover:not(:disabled)),
  :global(.pswp__zoom-pill:hover:not(:disabled)) {
    background: rgba(255, 255, 255, 0.14);
    color: #ffffff;
  }

  :global(.pswp__zoom-btn:focus-visible),
  :global(.pswp__zoom-pill:focus-visible) {
    outline: 2px solid #38bdf8;
    outline-offset: 1px;
  }

  :global(.pswp__zoom-btn:disabled),
  :global(.pswp__zoom-pill:disabled) {
    opacity: 0.35;
    cursor: default;
  }

  :global(.pswp__zoom-pill.is-active) {
    background: rgba(255, 255, 255, 0.24);
    color: #ffffff;
  }

  :global(.pswp__zoom-pct) {
    min-width: 44px;
    text-align: center;
    font-family: var(--font-family-sans, system-ui, sans-serif);
    font-size: 12px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    color: rgba(247, 246, 243, 0.92);
    user-select: none;
    padding: 0 2px;
  }

  :global(.pswp__zoom-sep) {
    width: 1px;
    height: 16px;
    background: rgba(255, 255, 255, 0.18);
    margin: 0 2px;
    flex-shrink: 0;
  }

  @media (max-width: 560px) {
    :global(.pswp__zoom-controls) {
      height: 34px;
      margin: 13px 2px 0 0;
      padding: 2px 4px;
      gap: 1px;
    }

    :global(.pswp__zoom-btn) {
      width: 26px;
      height: 26px;
      font-size: 15px;
    }

    :global(.pswp__zoom-pill) {
      height: 26px;
      font-size: 11px;
      padding: 0 7px;
    }

    :global(.pswp__zoom-pct) {
      min-width: 38px;
      font-size: 11px;
    }
  }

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
