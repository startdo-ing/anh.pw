import type { Attachment } from "svelte/attachments"
import type { TaskDropPosition } from "./taskList"

export interface TaskReorderOptions {
  enabled?: () => boolean
  onReorder: (
    fromIndex: number,
    targetIndex: number,
    position: TaskDropPosition,
    container: HTMLElement,
  ) => Promise<void> | void
}

const TASK_CHECKBOX_SCOPE_SELECTOR =
  ":scope > input.task-checkbox, :scope > p > input.task-checkbox"
const LONG_PRESS_EXCLUDED_SELECTOR =
  "a[href], button, input:not(.task-checkbox), textarea, select, summary, pre, .code-block-wrapper, .copy-code-btn, .inline-tag-pill"

const DRAG_THRESHOLD_PX = 4
const AUTOSCROLL_MAX_STEP = 14
export const HOVER_REVEAL_DELAY_MS = 180
export const HOVER_HIDE_DELAY_MS = 120
export const LONG_PRESS_MS = 420
const TOUCH_MOVE_SLOP_PX = 12

interface DropTarget {
  insertIdx: number
  targetGlobalIndex: number
  position: TaskDropPosition
}

interface ActivePointerDrag {
  pointerId: number
  pointerType: string
  handle: HTMLButtonElement
  li: HTMLElement
  listEl: HTMLElement
  siblings: HTMLElement[]
  initialTops: number[]
  initialHeights: number[]
  marginGap: number
  fromSiblingIdx: number
  fromGlobalIndex: number
  startX: number
  startY: number
  lastClientY: number
  scrollParent: HTMLElement | null
  startScrollTop: number
  hasMoved: boolean
  dropTarget: DropTarget | null
}

interface PendingLongPress {
  pointerId: number
  li: HTMLElement
  listIndex: number
  startX: number
  startY: number
  triggered: boolean
  timer: ReturnType<typeof setTimeout> | undefined
}

interface KeyboardGrabState {
  listIndex: number
  siblingIndex: number
  initialSiblingIndex: number
  globalIndex: number
  suppressBlur: boolean
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  )
}

function getVisibleTaskSiblings(listEl: HTMLElement): HTMLElement[] {
  const siblings: HTMLElement[] = []
  for (const child of Array.from(listEl.children)) {
    if (!(child instanceof HTMLElement) || child.tagName !== "LI") continue
    if (!child.querySelector(TASK_CHECKBOX_SCOPE_SELECTOR)) continue
    if (getComputedStyle(child).display === "none") continue
    siblings.push(child)
  }
  return siblings
}

function findTaskIndexFromLi(container: HTMLElement, li: HTMLElement): number {
  const checkbox = li.querySelector<HTMLInputElement>(TASK_CHECKBOX_SCOPE_SELECTOR)
  if (!checkbox) return -1
  const allCheckboxes = Array.from(container.querySelectorAll("input.task-checkbox"))
  return allCheckboxes.indexOf(checkbox)
}

function findReorderableListFromTarget(
  container: HTMLElement,
  target: EventTarget | null,
): { listEl: HTMLElement; listIndex: number } | null {
  if (!(target instanceof Element) || !container.contains(target)) return null
  const lists = Array.from(container.querySelectorAll<HTMLElement>("ul, ol"))
  let listEl = target.closest<HTMLElement>("ul, ol")
  while (listEl && container.contains(listEl)) {
    if (getVisibleTaskSiblings(listEl).length >= 2) {
      const listIndex = lists.indexOf(listEl)
      if (listIndex !== -1) {
        return { listEl, listIndex }
      }
    }
    listEl = listEl.parentElement?.closest<HTMLElement>("ul, ol") ?? null
  }
  return null
}

function findReorderableTaskForLongPress(
  container: HTMLElement,
  target: EventTarget | null,
): { li: HTMLElement; listEl: HTMLElement; listIndex: number } | null {
  if (!(target instanceof Element) || !container.contains(target)) return null
  if (target.closest(LONG_PRESS_EXCLUDED_SELECTOR)) return null

  const li = target.closest<HTMLElement>("li")
  if (!li || !container.contains(li)) return null

  // Do not trigger parent task reorder when touching inside a plain nested sub-list
  if (target.closest("ul, ol") !== li.closest("ul, ol")) return null

  const listEl = li.parentElement
  if (!(listEl instanceof HTMLElement)) return null
  if (listEl.tagName !== "UL" && listEl.tagName !== "OL") return null

  const siblings = getVisibleTaskSiblings(listEl)
  if (siblings.length < 2 || !siblings.includes(li)) return null

  const lists = Array.from(container.querySelectorAll<HTMLElement>("ul, ol"))
  const listIndex = lists.indexOf(listEl)
  if (listIndex === -1) return null

  return { li, listEl, listIndex }
}

function findScrollableAncestor(el: HTMLElement): HTMLElement | null {
  let cur: HTMLElement | null = el.parentElement
  while (cur && cur !== document.body && cur !== document.documentElement) {
    const style = getComputedStyle(cur)
    const overflowY = style.overflowY
    if (
      (overflowY === "auto" || overflowY === "scroll") &&
      cur.scrollHeight > cur.clientHeight + 2
    ) {
      return cur
    }
    cur = cur.parentElement
  }
  const scrolling = document.scrollingElement
  return scrolling instanceof HTMLElement ? scrolling : null
}

function getScrollTop(scrollEl: HTMLElement | null): number {
  if (!scrollEl) return 0
  if (scrollEl === document.scrollingElement) return window.scrollY
  return scrollEl.scrollTop
}

function scrollByDelta(scrollEl: HTMLElement | null, deltaY: number): boolean {
  if (!scrollEl || deltaY === 0) return false
  if (scrollEl === document.scrollingElement) {
    const before = window.scrollY
    window.scrollBy(0, deltaY)
    return window.scrollY !== before
  }
  const before = scrollEl.scrollTop
  scrollEl.scrollTop += deltaY
  return scrollEl.scrollTop !== before
}

function getLiveRegion(): HTMLElement | null {
  if (typeof document === "undefined") return null
  const existing = document.getElementById("task-reorder-live-region")
  if (existing) return existing
  const el = document.createElement("div")
  el.id = "task-reorder-live-region"
  el.setAttribute("role", "status")
  el.setAttribute("aria-live", "polite")
  el.setAttribute("aria-atomic", "true")
  el.style.position = "fixed"
  el.style.width = "1px"
  el.style.height = "1px"
  el.style.overflow = "hidden"
  el.style.clipPath = "inset(50%)"
  el.style.whiteSpace = "nowrap"
  document.body.appendChild(el)
  return el
}

let announceTimer: ReturnType<typeof setTimeout> | undefined
function announce(message: string, delayMs = 0) {
  const region = getLiveRegion()
  if (!region) return
  if (announceTimer) {
    clearTimeout(announceTimer)
    announceTimer = undefined
  }
  region.textContent = ""
  if (delayMs > 0) {
    announceTimer = setTimeout(() => {
      announceTimer = undefined
      region.textContent = message
    }, delayMs)
  } else {
    queueMicrotask(() => {
      region.textContent = message
    })
  }
}

/**
 * Svelte attachment adding accessible pointer + keyboard drag-and-drop reordering
 * for inline GFM checklist rows inside a `.memo-html-content` container.
 *
 * Handle reveal behavior:
 * - PC (hover-capable pointers): hovering a todo list group briefly reveals
 *   the drag handle on each item in that group; leaving hides them.
 * - Mobile (touch): long-pressing a todo item reveals the drag handles for that
 *   todo group (without toggling the checkbox), then dragging any handle reorders.
 */
export function attachTaskReorder(options: TaskReorderOptions): Attachment<HTMLElement> {
  return (container) => {
    const isEnabled = () => (options.enabled ? options.enabled() : true)

    let activeDrag: ActivePointerDrag | null = null
    let keyboardGrab: KeyboardGrabState | null = null
    let pendingLongPress: PendingLongPress | null = null
    let suppressClickUntil = 0
    let suppressContextMenuUntil = 0
    let autoScrollRaf = 0

    let revealedListIndex: number | null = null
    let revealedSource: "hover" | "touch" | null = null
    let hoverTargetListIndex: number | null = null
    let hoverShowTimer: ReturnType<typeof setTimeout> | undefined
    let hoverHideTimer: ReturnType<typeof setTimeout> | undefined
    let lastPointerX = 0
    let lastPointerY = 0
    let activatedFlashTimer: ReturnType<typeof setTimeout> | undefined

    const syncEnabledAttr = () => {
      if (isEnabled()) {
        container.dataset.taskReorder = "true"
      } else {
        delete container.dataset.taskReorder
      }
    }
    function clearHoverTimers() {
      if (hoverShowTimer !== undefined) {
        clearTimeout(hoverShowTimer)
        hoverShowTimer = undefined
      }
      if (hoverHideTimer !== undefined) {
        clearTimeout(hoverHideTimer)
        hoverHideTimer = undefined
      }
    }

    function syncRevealedHandlesDom() {
      const enabled = isEnabled()
      if (!enabled) {
        revealedListIndex = null
        revealedSource = null
      }
      const lists = Array.from(container.querySelectorAll<HTMLElement>("ul, ol"))
      lists.forEach((listEl, idx) => {
        const isReorderable = enabled && getVisibleTaskSiblings(listEl).length >= 2
        if (isReorderable) {
          listEl.dataset.taskReorderList = "true"
        } else {
          delete listEl.dataset.taskReorderList
        }
        if (isReorderable && idx === revealedListIndex) {
          listEl.dataset.taskHandles = "true"
          if (revealedSource) {
            listEl.dataset.taskHandlesSource = revealedSource
          } else {
            delete listEl.dataset.taskHandlesSource
          }
        } else {
          delete listEl.dataset.taskHandles
          delete listEl.dataset.taskHandlesSource
        }
      })
    }

    syncEnabledAttr()
    syncRevealedHandlesDom()

    function revealHandles(listIndex: number, source: "hover" | "touch") {
      clearHoverTimers()
      hoverTargetListIndex = source === "hover" ? listIndex : null
      revealedListIndex = listIndex
      revealedSource = source
      syncRevealedHandlesDom()
    }

    function hideRevealedHandles() {
      clearHoverTimers()
      hoverTargetListIndex = null
      revealedListIndex = null
      revealedSource = null
      syncRevealedHandlesDom()
    }

    function clearActivatedFlash() {
      if (activatedFlashTimer !== undefined) {
        clearTimeout(activatedFlashTimer)
        activatedFlashTimer = undefined
      }
      for (const el of Array.from(
        container.querySelectorAll<HTMLElement>('li[data-long-press-activated="true"]'),
      )) {
        delete el.dataset.longPressActivated
      }
    }

    function cancelPendingLongPress(clearActivated = false) {
      if (pendingLongPress) {
        const lp = pendingLongPress
        pendingLongPress = null
        if (lp.timer !== undefined) {
          clearTimeout(lp.timer)
        }
        delete lp.li.dataset.longPressPending
        window.removeEventListener("pointermove", onLongPressPointerMove)
        window.removeEventListener("pointerup", onLongPressPointerEnd)
        window.removeEventListener("pointercancel", onLongPressPointerEnd)
        window.removeEventListener("scroll", onLongPressScroll, true)
      }
      if (clearActivated) {
        clearActivatedFlash()
      }
    }

    function onLongPressPointerMove(e: PointerEvent) {
      const lp = pendingLongPress
      if (!lp || e.pointerId !== lp.pointerId || lp.triggered) return
      const dist = Math.hypot(e.clientX - lp.startX, e.clientY - lp.startY)
      if (dist > TOUCH_MOVE_SLOP_PX) {
        cancelPendingLongPress(true)
      }
    }

    function onLongPressScroll() {
      if (!pendingLongPress || pendingLongPress.triggered) return
      cancelPendingLongPress(true)
    }

    function onLongPressPointerEnd(e: PointerEvent) {
      const lp = pendingLongPress
      if (!lp || e.pointerId !== lp.pointerId) return
      if (lp.triggered) {
        suppressClickUntil = performance.now() + 380
        suppressContextMenuUntil = performance.now() + 380
        cancelPendingLongPress(false)
      } else {
        cancelPendingLongPress(true)
      }
    }

    function stopAutoScroll() {
      if (autoScrollRaf) {
        cancelAnimationFrame(autoScrollRaf)
        autoScrollRaf = 0
      }
    }

    function clearDropIndicator(listEl: HTMLElement) {
      delete listEl.dataset.drop
      delete listEl.dataset.dropContainer
      listEl.style.removeProperty("--drop-top")
      listEl.style.removeProperty("--drop-height")
      listEl.style.removeProperty("--drop-left")
    }

    function computeAutoScrollDelta(scrollEl: HTMLElement | null, clientY: number): number {
      if (!scrollEl) return 0
      const rect =
        scrollEl === document.scrollingElement
          ? { top: 0, bottom: window.innerHeight, height: window.innerHeight }
          : scrollEl.getBoundingClientRect()
      const edgeZone = Math.min(52, rect.height / 3)
      if (edgeZone <= 0) return 0

      if (clientY < rect.top + edgeZone) {
        const ratio = Math.min(1.5, (rect.top + edgeZone - clientY) / edgeZone)
        return -Math.max(2, Math.round(ratio * AUTOSCROLL_MAX_STEP))
      }
      if (clientY > rect.bottom - edgeZone) {
        const ratio = Math.min(1.5, (clientY - (rect.bottom - edgeZone)) / edgeZone)
        return Math.max(2, Math.round(ratio * AUTOSCROLL_MAX_STEP))
      }
      return 0
    }

    function updateDragPosition() {
      if (!activeDrag?.hasMoved) return

      const {
        li,
        listEl,
        siblings,
        initialTops,
        initialHeights,
        marginGap,
        fromSiblingIdx,
        startY,
        lastClientY,
        scrollParent,
        startScrollTop,
      } = activeDrag
      const scrollDelta = getScrollTop(scrollParent) - startScrollTop
      const dy = lastClientY - startY + scrollDelta
      li.style.translate = `0px ${dy}px`

      const listRect = listEl.getBoundingClientRect()
      const clampedViewportY = Math.max(
        listRect.top - 12,
        Math.min(listRect.bottom + 12, lastClientY),
      )
      const pointerYInList = clampedViewportY - listRect.top + listEl.scrollTop

      let insertIdx = siblings.length
      for (let i = 0; i < siblings.length; i++) {
        const midpoint = initialTops[i] + initialHeights[i] / 2
        if (pointerYInList < midpoint) {
          insertIdx = i
          break
        }
      }

      const isOriginalSlot = insertIdx === fromSiblingIdx || insertIdx === fromSiblingIdx + 1
      const targetSlotIdx = isOriginalSlot
        ? fromSiblingIdx
        : insertIdx < fromSiblingIdx
          ? insertIdx
          : insertIdx - 1

      const dragHeight = initialHeights[fromSiblingIdx] ?? li.offsetHeight
      const dragStep = dragHeight + marginGap

      for (let i = 0; i < siblings.length; i++) {
        if (i === fromSiblingIdx) continue
        const sib = siblings[i]
        if (targetSlotIdx < fromSiblingIdx && i >= targetSlotIdx && i < fromSiblingIdx) {
          sib.style.translate = `0px ${dragStep}px`
        } else if (targetSlotIdx > fromSiblingIdx && i > fromSiblingIdx && i <= targetSlotIdx) {
          sib.style.translate = `0px ${-dragStep}px`
        } else {
          sib.style.translate = ""
        }
      }

      const dropTop =
        targetSlotIdx === fromSiblingIdx
          ? initialTops[fromSiblingIdx]
          : targetSlotIdx < fromSiblingIdx
            ? initialTops[targetSlotIdx]
            : initialTops[targetSlotIdx] + initialHeights[targetSlotIdx] - dragHeight
      const dropLeft = li.offsetParent === listEl ? li.offsetLeft : 0

      listEl.dataset.drop = "true"
      listEl.style.setProperty("--drop-top", `${dropTop}px`)
      listEl.style.setProperty("--drop-height", `${dragHeight}px`)
      listEl.style.setProperty("--drop-left", `${dropLeft}px`)

      if (isOriginalSlot) {
        activeDrag.dropTarget = null
        return
      }

      if (insertIdx < siblings.length) {
        const refLi = siblings[insertIdx]
        const targetGlobalIndex = findTaskIndexFromLi(container, refLi)
        if (targetGlobalIndex === -1) return

        activeDrag.dropTarget = { insertIdx, targetGlobalIndex, position: "before" }
      } else {
        const lastLi = siblings[siblings.length - 1]
        const targetGlobalIndex = findTaskIndexFromLi(container, lastLi)
        if (targetGlobalIndex === -1) return

        activeDrag.dropTarget = { insertIdx, targetGlobalIndex, position: "after" }
      }
    }

    function startAutoScrollLoop() {
      stopAutoScroll()
      const step = () => {
        if (!activeDrag?.hasMoved) {
          autoScrollRaf = 0
          return
        }
        const delta = computeAutoScrollDelta(activeDrag.scrollParent, activeDrag.lastClientY)
        if (delta !== 0 && scrollByDelta(activeDrag.scrollParent, delta)) {
          updateDragPosition()
        }
        autoScrollRaf = requestAnimationFrame(step)
      }
      autoScrollRaf = requestAnimationFrame(step)
    }

    function cleanupPointerDrag(animateSnapBack: boolean) {
      if (!activeDrag) return
      const drag = activeDrag
      activeDrag = null
      stopAutoScroll()

      window.removeEventListener("pointermove", onWindowPointerMove)
      window.removeEventListener("pointerup", onWindowPointerUp)
      window.removeEventListener("pointercancel", onWindowPointerCancel)
      window.removeEventListener("blur", onWindowBlur)
      window.removeEventListener("keydown", onWindowKeyDown, true)

      if (
        typeof drag.handle.hasPointerCapture === "function" &&
        drag.handle.hasPointerCapture(drag.pointerId)
      ) {
        try {
          drag.handle.releasePointerCapture(drag.pointerId)
        } catch {
          // Ignore if already released
        }
      }

      document.documentElement.classList.remove("task-reordering-active")
      clearDropIndicator(drag.listEl)

      if (drag.hasMoved) {
        suppressClickUntil = performance.now() + 250
      }

      const previousTranslate = drag.li.style.translate
      delete drag.li.dataset.dragging
      drag.li.style.translate = ""
      for (const sib of drag.siblings) {
        if (sib !== drag.li) {
          sib.style.translate = ""
        }
      }

      if (
        animateSnapBack &&
        drag.hasMoved &&
        previousTranslate &&
        !prefersReducedMotion() &&
        typeof drag.li.animate === "function"
      ) {
        drag.li.animate([{ translate: previousTranslate }, { translate: "0px 0px" }], {
          duration: 180,
          easing: "cubic-bezier(0.2, 0, 0, 1)",
        })
      }

      if (drag.pointerType !== "touch" && revealedSource === "hover") {
        requestAnimationFrame(() => {
          if (activeDrag || revealedSource !== "hover" || revealedListIndex === null) return
          if (typeof document.elementFromPoint !== "function") return
          const underPointer = document.elementFromPoint(lastPointerX, lastPointerY)
          const match = findReorderableListFromTarget(container, underPointer)
          if (!match || match.listIndex !== revealedListIndex) {
            hideRevealedHandles()
          }
        })
      }
    }

    function runFlipAfterReorder(
      listIndex: number,
      beforeRectsBySiblingIdx: Map<number, DOMRect>,
      fromSiblingIdx: number,
      insertIdx: number,
      releasedRectTop: number | null,
    ) {
      if (prefersReducedMotion()) return
      requestAnimationFrame(() => {
        const lists = Array.from(container.querySelectorAll<HTMLElement>("ul, ol"))
        const newList = lists[listIndex]
        if (!newList) return
        const newSiblings = getVisibleTaskSiblings(newList)
        const targetSiblingIdx = insertIdx > fromSiblingIdx ? insertIdx - 1 : insertIdx

        newSiblings.forEach((el, newIdx) => {
          let oldIdx = newIdx
          if (newIdx === targetSiblingIdx) {
            oldIdx = fromSiblingIdx
          } else if (
            fromSiblingIdx < targetSiblingIdx &&
            newIdx >= fromSiblingIdx &&
            newIdx < targetSiblingIdx
          ) {
            oldIdx = newIdx + 1
          } else if (
            targetSiblingIdx < fromSiblingIdx &&
            newIdx > targetSiblingIdx &&
            newIdx <= fromSiblingIdx
          ) {
            oldIdx = newIdx - 1
          }

          const newRect = el.getBoundingClientRect()
          let deltaY = 0
          if (newIdx === targetSiblingIdx && releasedRectTop !== null) {
            deltaY = releasedRectTop - newRect.top
          } else {
            const oldRect = beforeRectsBySiblingIdx.get(oldIdx)
            if (oldRect) deltaY = oldRect.top - newRect.top
          }

          if (Math.abs(deltaY) >= 1 && typeof el.animate === "function") {
            el.animate([{ translate: `0px ${deltaY}px` }, { translate: "0px 0px" }], {
              duration: 200,
              easing: "cubic-bezier(0.2, 0, 0, 1)",
            })
          }
        })
      })
    }

    function commitPointerDrop(drag: ActivePointerDrag) {
      const dropTarget = drag.dropTarget
      if (!drag.hasMoved || !dropTarget) {
        cleanupPointerDrag(true)
        return
      }

      const lists = Array.from(container.querySelectorAll<HTMLElement>("ul, ol"))
      const listIndex = lists.indexOf(drag.listEl)
      const releasedRectTop = drag.li.getBoundingClientRect().top
      const beforeRects = new Map<number, DOMRect>()
      drag.siblings.forEach((sib, idx) => {
        beforeRects.set(idx, sib.getBoundingClientRect())
      })

      cleanupPointerDrag(false)

      const newPos =
        dropTarget.insertIdx > drag.fromSiblingIdx ? dropTarget.insertIdx : dropTarget.insertIdx + 1
      announce(`Moved item to position ${newPos} of ${drag.siblings.length}`)

      void options.onReorder(
        drag.fromGlobalIndex,
        dropTarget.targetGlobalIndex,
        dropTarget.position,
        container,
      )
      syncRevealedHandlesDom()
      if (listIndex !== -1) {
        runFlipAfterReorder(
          listIndex,
          beforeRects,
          drag.fromSiblingIdx,
          dropTarget.insertIdx,
          releasedRectTop,
        )
      }
    }

    function onWindowPointerMove(e: PointerEvent) {
      if (!activeDrag || e.pointerId !== activeDrag.pointerId) return
      lastPointerX = e.clientX
      lastPointerY = e.clientY
      activeDrag.lastClientY = e.clientY

      if (!activeDrag.hasMoved) {
        const dist = Math.hypot(e.clientX - activeDrag.startX, e.clientY - activeDrag.startY)
        if (dist < DRAG_THRESHOLD_PX) return

        activeDrag.hasMoved = true
        document.documentElement.classList.add("task-reordering-active")
        activeDrag.li.dataset.dragging = "true"
        activeDrag.listEl.dataset.dropContainer = "true"
        startAutoScrollLoop()
      }

      updateDragPosition()
    }

    function onWindowPointerUp(e: PointerEvent) {
      if (!activeDrag || e.pointerId !== activeDrag.pointerId) return
      lastPointerX = e.clientX
      lastPointerY = e.clientY
      commitPointerDrop(activeDrag)
    }

    function onWindowPointerCancel(e: PointerEvent) {
      if (!activeDrag || e.pointerId !== activeDrag.pointerId) return
      cleanupPointerDrag(true)
    }

    function onWindowBlur() {
      if (activeDrag) {
        cleanupPointerDrag(true)
      }
      cancelPendingLongPress(true)
    }

    function onWindowKeyDown(e: KeyboardEvent) {
      if (!activeDrag) return
      if (e.key === "Escape") {
        e.preventDefault()
        e.stopPropagation()
        cleanupPointerDrag(true)
        announce("Reorder cancelled")
      }
    }

    function handleHoverMove(e: PointerEvent) {
      if (!isEnabled() || e.pointerType === "touch") return
      lastPointerX = e.clientX
      lastPointerY = e.clientY
      if (activeDrag) return

      const match = findReorderableListFromTarget(container, e.target)
      if (match) {
        if (hoverHideTimer !== undefined) {
          clearTimeout(hoverHideTimer)
          hoverHideTimer = undefined
        }
        if (revealedListIndex === match.listIndex) {
          if (revealedSource !== "hover") {
            revealHandles(match.listIndex, "hover")
          }
          return
        }
        if (hoverTargetListIndex === match.listIndex) {
          return
        }
        if (hoverShowTimer !== undefined) {
          clearTimeout(hoverShowTimer)
          hoverShowTimer = undefined
        }
        if (revealedListIndex !== null && revealedListIndex !== match.listIndex) {
          revealedListIndex = null
          revealedSource = null
          syncRevealedHandlesDom()
        }
        const targetIdx = match.listIndex
        hoverTargetListIndex = targetIdx
        hoverShowTimer = setTimeout(() => {
          hoverShowTimer = undefined
          if (hoverTargetListIndex === targetIdx && !activeDrag && isEnabled()) {
            revealHandles(targetIdx, "hover")
          }
        }, HOVER_REVEAL_DELAY_MS)
        return
      }

      if (hoverShowTimer !== undefined) {
        clearTimeout(hoverShowTimer)
        hoverShowTimer = undefined
      }
      hoverTargetListIndex = null
      if (
        revealedListIndex !== null &&
        revealedSource === "hover" &&
        hoverHideTimer === undefined
      ) {
        hoverHideTimer = setTimeout(() => {
          hoverHideTimer = undefined
          if (!activeDrag && revealedSource === "hover") {
            hideRevealedHandles()
          }
        }, HOVER_HIDE_DELAY_MS)
      }
    }

    function onContainerPointerLeave(e: PointerEvent) {
      if (e.pointerType === "touch" || activeDrag) return
      if (hoverShowTimer !== undefined) {
        clearTimeout(hoverShowTimer)
        hoverShowTimer = undefined
      }
      hoverTargetListIndex = null
      if (
        revealedListIndex !== null &&
        revealedSource === "hover" &&
        hoverHideTimer === undefined
      ) {
        hoverHideTimer = setTimeout(() => {
          hoverHideTimer = undefined
          if (!activeDrag && revealedSource === "hover") {
            hideRevealedHandles()
          }
        }, HOVER_HIDE_DELAY_MS)
      }
    }

    function onContainerPointerDown(e: PointerEvent) {
      syncEnabledAttr()
      if (!isEnabled()) return
      if (activeDrag) return
      if (e.pointerType === "mouse" && e.button !== 0) return

      const target = e.target
      if (!(target instanceof Element)) return

      const handle = target.closest<HTMLButtonElement>("button.task-drag-handle")
      if (handle && container.contains(handle)) {
        const li = handle.closest<HTMLElement>("li")
        const listEl = li?.parentElement
        if (!li || !(listEl instanceof HTMLElement)) return
        if (listEl.tagName !== "UL" && listEl.tagName !== "OL") return

        const siblings = getVisibleTaskSiblings(listEl)
        const fromSiblingIdx = siblings.indexOf(li)
        if (siblings.length < 2 || fromSiblingIdx === -1) return

        const fromGlobalIndex = findTaskIndexFromLi(container, li)
        if (fromGlobalIndex === -1) return

        if (keyboardGrab) clearKeyboardGrab()
        cancelPendingLongPress(true)

        const lists = Array.from(container.querySelectorAll<HTMLElement>("ul, ol"))
        const listIndex = lists.indexOf(listEl)
        if (listIndex !== -1) {
          revealHandles(listIndex, e.pointerType === "touch" ? "touch" : "hover")
        }

        e.preventDefault()
        e.stopPropagation()

        lastPointerX = e.clientX
        lastPointerY = e.clientY
        const scrollParent = findScrollableAncestor(listEl)
        const listRect = listEl.getBoundingClientRect()
        const initialTops = siblings.map((sib) =>
          sib.offsetParent === listEl
            ? sib.offsetTop
            : sib.getBoundingClientRect().top - listRect.top + listEl.scrollTop,
        )
        const initialHeights = siblings.map((sib) => sib.offsetHeight)
        let marginGap = 0
        if (typeof getComputedStyle === "function") {
          const cs = getComputedStyle(li)
          marginGap = Math.max(parseFloat(cs.marginTop) || 0, parseFloat(cs.marginBottom) || 0)
        }
        if (marginGap <= 0 && siblings.length >= 2) {
          marginGap = Math.max(0, initialTops[1] - (initialTops[0] + initialHeights[0]))
        }

        activeDrag = {
          pointerId: e.pointerId,
          pointerType: e.pointerType,
          handle,
          li,
          listEl,
          siblings,
          initialTops,
          initialHeights,
          marginGap,
          fromSiblingIdx,
          fromGlobalIndex,
          startX: e.clientX,
          startY: e.clientY,
          lastClientY: e.clientY,
          scrollParent,
          startScrollTop: getScrollTop(scrollParent),
          hasMoved: false,
          dropTarget: null,
        }

        if (typeof handle.setPointerCapture === "function") {
          try {
            handle.setPointerCapture(e.pointerId)
          } catch {
            // Ignore if pointer capture is unsupported
          }
        }

        window.addEventListener("pointermove", onWindowPointerMove)
        window.addEventListener("pointerup", onWindowPointerUp)
        window.addEventListener("pointercancel", onWindowPointerCancel)
        window.addEventListener("blur", onWindowBlur)
        window.addEventListener("keydown", onWindowKeyDown, true)
        return
      }

      if (e.pointerType === "touch") {
        const match = findReorderableTaskForLongPress(container, target)
        if (!match) return

        cancelPendingLongPress(true)
        match.li.dataset.longPressPending = "true"

        const pointerId = e.pointerId
        const startX = e.clientX
        const startY = e.clientY
        const { li, listIndex } = match

        const timer = setTimeout(() => {
          const lp = pendingLongPress
          if (!lp || lp.pointerId !== pointerId) return
          lp.timer = undefined
          lp.triggered = true
          delete lp.li.dataset.longPressPending
          lp.li.dataset.longPressActivated = "true"
          window.getSelection()?.removeAllRanges()
          revealHandles(listIndex, "touch")
          try {
            if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
              navigator.vibrate(12)
            }
          } catch {
            // Ignore vibration failures
          }
          suppressClickUntil = performance.now() + 1200
          suppressContextMenuUntil = performance.now() + 1200
          announce("Task reorder handles shown. Drag a handle to move.")
          if (activatedFlashTimer !== undefined) clearTimeout(activatedFlashTimer)
          activatedFlashTimer = setTimeout(() => {
            activatedFlashTimer = undefined
            delete li.dataset.longPressActivated
          }, 500)
        }, LONG_PRESS_MS)

        pendingLongPress = {
          pointerId,
          li,
          listIndex,
          startX,
          startY,
          triggered: false,
          timer,
        }

        window.addEventListener("pointermove", onLongPressPointerMove)
        window.addEventListener("pointerup", onLongPressPointerEnd)
        window.addEventListener("pointercancel", onLongPressPointerEnd)
        window.addEventListener("scroll", onLongPressScroll, true)
      }
    }

    function clearKeyboardGrab() {
      if (!keyboardGrab) return
      keyboardGrab = null
      for (const el of Array.from(
        container.querySelectorAll<HTMLElement>('li[data-grabbed="true"]'),
      )) {
        delete el.dataset.grabbed
      }
      for (const btn of Array.from(
        container.querySelectorAll<HTMLButtonElement>(
          'button.task-drag-handle[aria-pressed="true"]',
        ),
      )) {
        btn.setAttribute("aria-pressed", "false")
      }
    }

    function applyKeyboardGrabVisual(
      listIndex: number,
      siblingIndex: number,
      focusHandle: boolean,
    ) {
      const lists = Array.from(container.querySelectorAll<HTMLElement>("ul, ol"))
      const listEl = lists[listIndex]
      if (!listEl) return
      const siblings = getVisibleTaskSiblings(listEl)
      const li = siblings[siblingIndex]
      if (!li) return
      const handle = li.querySelector<HTMLButtonElement>(":scope > button.task-drag-handle")
      if (!handle) return

      li.dataset.grabbed = "true"
      handle.setAttribute("aria-pressed", "true")
      if (keyboardGrab) {
        keyboardGrab.globalIndex = findTaskIndexFromLi(container, li)
      }
      if (focusHandle) {
        li.scrollIntoView({ block: "nearest", inline: "nearest" })
        handle.focus({ preventScroll: true })
      }
    }

    function performKeyboardStep(
      grab: KeyboardGrabState,
      direction: -1 | 1,
      announceText?: string,
    ) {
      const lists = Array.from(container.querySelectorAll<HTMLElement>("ul, ol"))
      const listEl = lists[grab.listIndex]
      if (!listEl) return
      const siblings = getVisibleTaskSiblings(listEl)
      const nextSiblingIdx = grab.siblingIndex + direction
      if (nextSiblingIdx < 0 || nextSiblingIdx >= siblings.length) return

      const currentLi = siblings[grab.siblingIndex]
      const targetLi = siblings[nextSiblingIdx]
      const fromGlobalIndex = findTaskIndexFromLi(container, currentLi)
      const targetGlobalIndex = findTaskIndexFromLi(container, targetLi)
      if (fromGlobalIndex === -1 || targetGlobalIndex === -1) return

      const beforeRects = new Map<number, DOMRect>()
      siblings.forEach((sib, idx) => {
        beforeRects.set(idx, sib.getBoundingClientRect())
      })

      const prevSiblingIdx = grab.siblingIndex
      grab.suppressBlur = true
      grab.siblingIndex = nextSiblingIdx
      const insertIdx = direction < 0 ? nextSiblingIdx : nextSiblingIdx + 1

      void options.onReorder(
        fromGlobalIndex,
        targetGlobalIndex,
        direction < 0 ? "before" : "after",
        container,
      )
      syncRevealedHandlesDom()
      runFlipAfterReorder(grab.listIndex, beforeRects, prevSiblingIdx, insertIdx, null)

      requestAnimationFrame(() => {
        if (!keyboardGrab) return
        applyKeyboardGrabVisual(keyboardGrab.listIndex, keyboardGrab.siblingIndex, true)
        keyboardGrab.suppressBlur = false
        announce(
          announceText ?? `Moved to position ${nextSiblingIdx + 1} of ${siblings.length}`,
          120,
        )
      })
    }

    function onContainerKeyDown(e: KeyboardEvent) {
      if (!isEnabled()) return
      const target = e.target
      if (!(target instanceof Element)) return
      const handle = target.closest<HTMLButtonElement>("button.task-drag-handle")
      if (!handle || !container.contains(handle)) return

      const li = handle.closest<HTMLElement>("li")
      const listEl = li?.parentElement
      if (!li || !(listEl instanceof HTMLElement)) return
      const lists = Array.from(container.querySelectorAll<HTMLElement>("ul, ol"))
      const listIndex = lists.indexOf(listEl)
      const siblings = getVisibleTaskSiblings(listEl)
      const siblingIndex = siblings.indexOf(li)
      if (listIndex === -1 || siblingIndex === -1 || siblings.length < 2) return

      if (e.key === " " || e.key === "Enter") {
        e.preventDefault()
        e.stopPropagation()
        if (keyboardGrab) {
          const finalPos = keyboardGrab.siblingIndex + 1
          clearKeyboardGrab()
          announce(`Dropped at position ${finalPos} of ${siblings.length}`)
        } else {
          keyboardGrab = {
            listIndex,
            siblingIndex,
            initialSiblingIndex: siblingIndex,
            globalIndex: findTaskIndexFromLi(container, li),
            suppressBlur: false,
          }
          applyKeyboardGrabVisual(listIndex, siblingIndex, false)
          announce(
            `Grabbed item ${siblingIndex + 1} of ${siblings.length}. Use Up and Down arrows to move, Space to drop, Escape to cancel.`,
          )
        }
        return
      }

      if (!keyboardGrab) return

      if (e.key === "ArrowUp") {
        e.preventDefault()
        e.stopPropagation()
        performKeyboardStep(keyboardGrab, -1)
      } else if (e.key === "ArrowDown") {
        e.preventDefault()
        e.stopPropagation()
        performKeyboardStep(keyboardGrab, 1)
      } else if (e.key === "Escape") {
        e.preventDefault()
        e.stopPropagation()
        const grab = keyboardGrab
        if (grab.siblingIndex !== grab.initialSiblingIndex) {
          const currentLi = siblings[grab.siblingIndex]
          const initialLi = siblings[grab.initialSiblingIndex]
          const fromIdx = findTaskIndexFromLi(container, currentLi)
          const targetIdx = findTaskIndexFromLi(container, initialLi)
          const pos: TaskDropPosition =
            grab.siblingIndex > grab.initialSiblingIndex ? "before" : "after"
          grab.suppressBlur = true
          if (fromIdx !== -1 && targetIdx !== -1 && fromIdx !== targetIdx) {
            void options.onReorder(fromIdx, targetIdx, pos, container)
          }
          requestAnimationFrame(() => {
            const updatedLists = Array.from(container.querySelectorAll<HTMLElement>("ul, ol"))
            const updatedList = updatedLists[grab.listIndex]
            const updatedSiblings = updatedList ? getVisibleTaskSiblings(updatedList) : []
            const restoredLi = updatedSiblings[grab.initialSiblingIndex]
            const restoredHandle = restoredLi?.querySelector<HTMLButtonElement>(
              ":scope > button.task-drag-handle",
            )
            clearKeyboardGrab()
            restoredLi?.scrollIntoView({ block: "nearest", inline: "nearest" })
            restoredHandle?.focus({ preventScroll: true })
            announce("Reorder cancelled", 120)
          })
        } else {
          clearKeyboardGrab()
          announce("Reorder cancelled")
        }
      }
    }

    function onContainerFocusOut(e: FocusEvent) {
      if (!keyboardGrab || keyboardGrab.suppressBlur) return
      const target = e.target
      if (target instanceof HTMLButtonElement && target.classList.contains("task-drag-handle")) {
        clearKeyboardGrab()
      }
    }

    function onContainerContextMenu(e: MouseEvent) {
      if (pendingLongPress?.triggered || performance.now() < suppressContextMenuUntil) {
        e.preventDefault()
        e.stopPropagation()
      }
    }

    function onDocumentPointerDownCapture(e: PointerEvent) {
      if (activeDrag) return
      if (revealedListIndex === null || revealedSource !== "touch") return
      const lists = Array.from(container.querySelectorAll<HTMLElement>("ul, ol"))
      const activeList = lists[revealedListIndex]
      if (!activeList) {
        hideRevealedHandles()
        return
      }
      const target = e.target
      if (target instanceof Node && activeList.contains(target)) {
        return
      }
      hideRevealedHandles()
    }

    function onDocumentClickCapture(e: MouseEvent) {
      if (performance.now() < suppressClickUntil) {
        e.preventDefault()
        e.stopPropagation()
      }
    }

    const observer =
      typeof MutationObserver !== "undefined"
        ? new MutationObserver(() => {
            syncEnabledAttr()
            syncRevealedHandlesDom()
          })
        : null
    observer?.observe(container, { childList: true, subtree: true })

    container.addEventListener("pointerover", handleHoverMove)
    container.addEventListener("pointermove", handleHoverMove)
    container.addEventListener("pointerleave", onContainerPointerLeave)
    container.addEventListener("pointerdown", onContainerPointerDown)
    container.addEventListener("keydown", onContainerKeyDown)
    container.addEventListener("focusout", onContainerFocusOut)
    container.addEventListener("contextmenu", onContainerContextMenu)
    document.addEventListener("pointerdown", onDocumentPointerDownCapture, true)
    document.addEventListener("click", onDocumentClickCapture, true)

    return () => {
      observer?.disconnect()
      cancelPendingLongPress(true)
      cleanupPointerDrag(false)
      clearKeyboardGrab()
      hideRevealedHandles()
      for (const listEl of Array.from(container.querySelectorAll<HTMLElement>("ul, ol"))) {
        delete listEl.dataset.taskReorderList
      }
      delete container.dataset.taskReorder
      container.removeEventListener("pointerover", handleHoverMove)
      container.removeEventListener("pointermove", handleHoverMove)
      container.removeEventListener("pointerleave", onContainerPointerLeave)
      container.removeEventListener("pointerdown", onContainerPointerDown)
      container.removeEventListener("keydown", onContainerKeyDown)
      container.removeEventListener("focusout", onContainerFocusOut)
      container.removeEventListener("contextmenu", onContainerContextMenu)
      document.removeEventListener("pointerdown", onDocumentPointerDownCapture, true)
      document.removeEventListener("click", onDocumentClickCapture, true)
    }
  }
}
