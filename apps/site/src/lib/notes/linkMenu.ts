export interface LinkMenuRect {
  top: number
  bottom: number
  left: number
  right: number
}

export interface LinkContextTarget {
  url: string
  label: string
  anchorRect: LinkMenuRect
  tapX?: number
  tapY?: number
}

export interface LinkMenuPosition {
  left: number
  top: number | null
  bottom: number | null
  maxHeight: number
  width: number
}

export const MOBILE_LINK_MENU_MEDIA_QUERY =
  "(max-width: 679px), (hover: none) and (pointer: coarse)"

const VIEWPORT_MARGIN = 12
const MENU_MAX_WIDTH = 300
const APPROX_MENU_HEIGHT = 256
const MIN_MENU_HEIGHT = 180
const ANCHOR_GAP = 8

/**
 * Compute viewport-clamped fixed coordinates for the mobile link context menu
 * so it opens near the tapped link without clipping off any screen edge.
 */
export function computeLinkMenuPosition(
  target: LinkContextTarget,
  viewport: { width: number; height: number },
): LinkMenuPosition {
  const vw = Math.max(240, viewport.width)
  const vh = Math.max(240, viewport.height)
  const width = Math.min(MENU_MAX_WIDTH, Math.max(200, vw - VIEWPORT_MARGIN * 2))

  const hasTapCoords =
    typeof target.tapX === "number" &&
    typeof target.tapY === "number" &&
    (target.tapX > 0 || target.tapY > 0)

  const anchorX = hasTapCoords
    ? (target.tapX as number)
    : (target.anchorRect.left + target.anchorRect.right) / 2
  const anchorTop = hasTapCoords
    ? Math.min(target.anchorRect.top, (target.tapY as number) - 10)
    : target.anchorRect.top
  const anchorBottom = hasTapCoords
    ? Math.max(anchorTop + 20, Math.min(target.anchorRect.bottom, (target.tapY as number) + 10))
    : target.anchorRect.bottom

  const maxLeft = Math.max(VIEWPORT_MARGIN, vw - width - VIEWPORT_MARGIN)
  const left = Math.round(Math.min(Math.max(VIEWPORT_MARGIN, anchorX - width / 2), maxLeft))

  const spaceBelow = vh - anchorBottom - VIEWPORT_MARGIN
  const spaceAbove = anchorTop - VIEWPORT_MARGIN
  const openAbove = spaceBelow < APPROX_MENU_HEIGHT && spaceAbove > spaceBelow

  if (openAbove) {
    const rawBottom = Math.round(vh - anchorTop + ANCHOR_GAP)
    const bottom = Math.min(Math.max(VIEWPORT_MARGIN, rawBottom), vh - MIN_MENU_HEIGHT)
    const maxHeight = Math.max(MIN_MENU_HEIGHT, Math.round(vh - bottom - VIEWPORT_MARGIN))
    return { left, top: null, bottom, maxHeight, width }
  }

  const rawTop = Math.round(anchorBottom + ANCHOR_GAP)
  const maxTop = Math.max(VIEWPORT_MARGIN, vh - MIN_MENU_HEIGHT - VIEWPORT_MARGIN)
  const top = Math.min(Math.max(VIEWPORT_MARGIN, rawTop), maxTop)
  const maxHeight = Math.max(MIN_MENU_HEIGHT, Math.round(vh - top - VIEWPORT_MARGIN))
  return { left, top, bottom: null, maxHeight, width }
}

/**
 * Determine whether a click/tap event should trigger the mobile link context menu.
 */
export function isPrimaryUnmodifiedClick(
  event: Pick<MouseEvent, "button" | "metaKey" | "ctrlKey" | "shiftKey" | "altKey">,
): boolean {
  return event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey
}
