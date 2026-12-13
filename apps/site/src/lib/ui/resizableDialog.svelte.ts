export interface ResizableDialogOptions {
  storageKey: string
  defaultW: number
  defaultH?: number
  minW?: number
  minH?: number
}

interface PersistedDialogSize {
  w: number
  h: number
  full: boolean
}

export function createResizableDialog(options: ResizableDialogOptions) {
  const defaultW = options.defaultW
  const defaultH = options.defaultH ?? 0
  const minW = options.minW ?? 440
  const minH = options.minH ?? 320

  function load(): PersistedDialogSize {
    const fallback: PersistedDialogSize = { w: defaultW, h: defaultH, full: false }
    if (typeof localStorage === "undefined") return fallback
    try {
      const raw = localStorage.getItem(options.storageKey)
      if (!raw) return fallback
      const parsed = JSON.parse(raw) as Partial<PersistedDialogSize> | null
      if (!parsed) return fallback
      return {
        w: Number(parsed.w) >= minW ? Number(parsed.w) : fallback.w,
        h: Number(parsed.h) >= minH ? Number(parsed.h) : fallback.h,
        full: Boolean(parsed.full),
      }
    } catch {
      return fallback
    }
  }

  const initial = load()
  let w = $state(initial.w)
  let h = $state(initial.h)
  let full = $state(initial.full)
  let resizing = $state(false)

  function persist() {
    if (typeof localStorage === "undefined") return
    try {
      localStorage.setItem(options.storageKey, JSON.stringify({ w, h, full }))
    } catch {}
  }

  function toggleFull() {
    full = !full
    persist()
  }

  function resetSize() {
    w = defaultW
    h = defaultH
    full = false
    persist()
  }

  function handleHeaderDblClick(e: MouseEvent) {
    if ((e.target as HTMLElement | null)?.closest("button, select, input, a")) return
    toggleFull()
  }

  function startResize(e: PointerEvent, axis: "x" | "y" | "xy") {
    if (e.button !== 0) return
    e.preventDefault()
    const handle = e.currentTarget as HTMLElement
    const dialog = handle.closest<HTMLElement>('[role="dialog"]')
    if (!dialog) return

    const startX = e.clientX
    const startY = e.clientY
    const rect = dialog.getBoundingClientRect()
    const startW = rect.width
    const startH = rect.height
    const maxW = window.innerWidth - 16
    const maxH = window.innerHeight - 16

    handle.setPointerCapture(e.pointerId)
    resizing = true

    // Dialog is centered, so each pixel dragged grows the box by 2px.
    const onMove = (ev: PointerEvent) => {
      if (axis !== "y") {
        w = Math.round(Math.min(maxW, Math.max(minW, startW + (ev.clientX - startX) * 2)))
      }
      if (axis !== "x") {
        h = Math.round(Math.min(maxH, Math.max(minH, startH + (ev.clientY - startY) * 2)))
      }
    }

    const onUp = () => {
      handle.removeEventListener("pointermove", onMove)
      handle.removeEventListener("pointerup", onUp)
      handle.removeEventListener("pointercancel", onUp)
      resizing = false
      persist()
    }

    handle.addEventListener("pointermove", onMove)
    handle.addEventListener("pointerup", onUp)
    handle.addEventListener("pointercancel", onUp)
  }

  return {
    get w() {
      return w
    },
    get h() {
      return h
    },
    get hCss() {
      return h ? `${h}px` : "auto"
    },
    get full() {
      return full
    },
    get resizing() {
      return resizing
    },
    toggleFull,
    resetSize,
    handleHeaderDblClick,
    startResize,
  }
}
