export interface ResolvedLightboxImage {
  src: string
  msrc: string
  alt: string
  width?: number
  height?: number
}

export const ZOOM_STEP_FACTOR = 1.35
export const MIN_ZOOM_FLOOR = 0.25
export const ZOOM_MATCH_EPSILON = 0.015

/** Check whether two zoom levels are effectively equal within tolerance. */
export function isZoomLevelNear(a: number, b: number, epsilon = ZOOM_MATCH_EPSILON): boolean {
  return Math.abs(a - b) <= epsilon
}

/** Format a PhotoSwipe zoom level (where 1 === 100% natural pixel size) as a percentage label. */
export function formatZoomPercent(zoomLevel: number): string {
  if (!Number.isFinite(zoomLevel) || zoomLevel <= 0) return "100%"
  return `${Math.max(1, Math.round(zoomLevel * 100))}%`
}

/**
 * Compute the next zoom level for a discrete zoom-in or zoom-out step,
 * snapping cleanly onto `1` (100%) and `fit` when stepping across them.
 */
export function computeStepZoomLevel(options: {
  current: number
  direction: "in" | "out"
  fit: number
  min: number
  max: number
}): number {
  const { current, direction, fit, min, max } = options
  const safeCurrent = Number.isFinite(current) && current > 0 ? current : fit || 1
  const raw = direction === "in" ? safeCurrent * ZOOM_STEP_FACTOR : safeCurrent / ZOOM_STEP_FACTOR

  const landmarks = [1, fit]
    .filter((target) => Number.isFinite(target) && target >= min && target <= max)
    .sort((a, b) => (direction === "in" ? a - b : b - a))

  for (const target of landmarks) {
    if (direction === "in" && safeCurrent < target - 0.02 && raw > target - 0.02) {
      return target
    }
    if (direction === "out" && safeCurrent > target + 0.02 && raw < target + 0.02) {
      return target
    }
  }

  return Math.min(max, Math.max(min, raw))
}

function getImageSource(el: HTMLImageElement): string {
  return el.currentSrc || el.getAttribute("src") || el.src || ""
}

/**
 * Resolve all viewable images inside a rendered note/content container when an `<img>` is clicked.
 * Returns `null` if the click target is not an image or is wrapped in a link to another URL.
 */
export function resolveClickedLightboxImages(
  target: EventTarget | null,
  containerSelector: string,
): { images: ResolvedLightboxImage[]; index: number } | null {
  const element = target as HTMLElement | null
  const imgEl = element?.closest?.("img") as HTMLImageElement | null
  if (!imgEl) return null

  const rawImgSrc = imgEl.getAttribute("src") || ""
  const imgSrc = getImageSource(imgEl)
  if (!imgSrc) return null

  const anchorEl = imgEl.closest("a[href]") as HTMLAnchorElement | null
  if (anchorEl) {
    const rawAnchorHref = anchorEl.getAttribute("href") || ""
    const isSameImageLink =
      rawAnchorHref === rawImgSrc || anchorEl.href === imgEl.src || anchorEl.href === imgSrc
    if (rawAnchorHref && !isSameImageLink) {
      return null
    }
  }

  const root = imgEl.closest(containerSelector) ?? imgEl.parentElement
  const allImgs = root
    ? Array.from(root.querySelectorAll("img")).filter((el): el is HTMLImageElement =>
        Boolean(getImageSource(el)),
      )
    : [imgEl]

  if (allImgs.length === 0) return null

  const index = Math.max(0, allImgs.indexOf(imgEl))
  const images: ResolvedLightboxImage[] = allImgs.map((el) => {
    const src = getImageSource(el)
    return {
      src,
      msrc: el.getAttribute("src") || src,
      alt: el.alt || "",
      width: el.naturalWidth > 0 ? el.naturalWidth : undefined,
      height: el.naturalHeight > 0 ? el.naturalHeight : undefined,
    }
  })

  return { images, index }
}
