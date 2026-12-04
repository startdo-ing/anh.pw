import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import {
  attachTaskReorder,
  HOVER_HIDE_DELAY_MS,
  HOVER_REVEAL_DELAY_MS,
  LONG_PRESS_MS,
} from "./taskReorder"

type Listener = { fn: (e: unknown) => void; capture: boolean }

class FakeNode {
  parentElement: FakeElement | null = null
  listeners = new Map<string, Listener[]>()

  get parentNode(): FakeElement | null {
    return this.parentElement
  }

  addEventListener(
    type: string,
    fn: (e: unknown) => void,
    options?: boolean | { capture?: boolean },
  ) {
    const capture = typeof options === "boolean" ? options : Boolean(options?.capture)
    const list = this.listeners.get(type) ?? []
    list.push({ fn, capture })
    this.listeners.set(type, list)
  }

  removeEventListener(
    type: string,
    fn: (e: unknown) => void,
    options?: boolean | { capture?: boolean },
  ) {
    const capture = typeof options === "boolean" ? options : Boolean(options?.capture)
    const list = this.listeners.get(type)
    if (!list) return
    this.listeners.set(
      type,
      list.filter((item) => item.fn !== fn || item.capture !== capture),
    )
  }

  contains(node: unknown): boolean {
    let cur = node as FakeNode | null
    while (cur) {
      if (cur === this) return true
      cur = cur.parentElement
    }
    return false
  }
}

class FakeClassList {
  private set = new Set<string>()
  add(name: string) {
    this.set.add(name)
  }
  remove(name: string) {
    this.set.delete(name)
  }
  contains(name: string) {
    return this.set.has(name)
  }
}

class FakeElement extends FakeNode {
  tagName: string
  id = ""
  textContent: string | null = ""
  children: FakeElement[] = []
  classList = new FakeClassList()
  style: Record<string, string> & {
    translate: string
    setProperty: (k: string, v: string) => void
    removeProperty: (k: string) => void
  }
  dataset: Record<string, string> = {}
  attributes = new Map<string, string>()
  offsetTop = 0
  offsetHeight = 40
  scrollTop = 0
  scrollHeight = 100
  clientHeight = 100
  disabled = false
  checked = false
  href?: string
  private capturedPointers = new Set<number>()

  constructor(tagName: string, classes: string[] = []) {
    super()
    this.tagName = tagName.toUpperCase()
    for (const c of classes) this.classList.add(c)
    const styleMap: Record<string, string> = { translate: "" }
    this.style = Object.assign(styleMap, {
      translate: "",
      setProperty: (k: string, v: string) => {
        styleMap[k] = v
      },
      removeProperty: (k: string) => {
        delete styleMap[k]
      },
    })
  }

  get offsetParent(): FakeElement | null {
    let cur = this.parentElement
    while (cur) {
      if (cur.dataset.dropContainer === "true") return cur
      cur = cur.parentElement
    }
    return null
  }

  append(...nodes: FakeElement[]): this {
    for (const n of nodes) {
      n.parentElement = this
      this.children.push(n)
    }
    return this
  }

  appendChild(node: FakeElement): FakeElement {
    node.parentElement = this
    this.children.push(node)
    return node
  }

  setAttribute(name: string, value: string) {
    this.attributes.set(name, value)
  }

  getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null
  }

  getBoundingClientRect(): DOMRect {
    const top = this.offsetTop
    const height = this.offsetHeight
    return {
      top,
      bottom: top + height,
      left: 0,
      right: 300,
      width: 300,
      height,
      x: 0,
      y: top,
      toJSON: () => ({}),
    }
  }

  setPointerCapture(pointerId: number) {
    this.capturedPointers.add(pointerId)
  }

  hasPointerCapture(pointerId: number) {
    return this.capturedPointers.has(pointerId)
  }

  releasePointerCapture(pointerId: number) {
    this.capturedPointers.delete(pointerId)
  }

  focus() {}
  scrollIntoView() {}

  matches(selector: string): boolean {
    return selector
      .split(",")
      .map((s) => s.trim())
      .some((part) => this.matchesSingle(part))
  }

  private matchesSingle(sel: string): boolean {
    if (sel === "input.task-checkbox") {
      return this.tagName === "INPUT" && this.classList.contains("task-checkbox")
    }
    if (sel === "button.task-drag-handle") {
      return this.tagName === "BUTTON" && this.classList.contains("task-drag-handle")
    }
    if (sel === 'button.task-drag-handle[aria-pressed="true"]') {
      return (
        this.tagName === "BUTTON" &&
        this.classList.contains("task-drag-handle") &&
        this.getAttribute("aria-pressed") === "true"
      )
    }
    if (sel === 'li[data-grabbed="true"]') {
      return this.tagName === "LI" && this.dataset.grabbed === "true"
    }
    if (sel === 'li[data-long-press-activated="true"]') {
      return this.tagName === "LI" && this.dataset.longPressActivated === "true"
    }
    if (sel === "a[href]")
      return this.tagName === "A" && Boolean(this.href || this.attributes.has("href"))
    if (sel === "input:not(.task-checkbox)") {
      return this.tagName === "INPUT" && !this.classList.contains("task-checkbox")
    }
    if (sel.startsWith(".")) return this.classList.contains(sel.slice(1))
    return this.tagName === sel.toUpperCase()
  }

  closest(selector: string): FakeElement | null {
    let cur: FakeElement | null = this
    while (cur) {
      if (cur.matches(selector)) return cur
      cur = cur.parentElement
    }
    return null
  }

  querySelectorAll(selector: string): FakeElement[] {
    const out: FakeElement[] = []
    const walk = (node: FakeElement) => {
      for (const child of node.children) {
        if (child.matches(selector)) out.push(child)
        walk(child)
      }
    }
    walk(this)
    return out
  }

  querySelector(selector: string): FakeElement | null {
    if (selector.includes(":scope > button.task-drag-handle")) {
      return this.children.find((c) => c.matches("button.task-drag-handle")) ?? null
    }
    if (selector.includes(":scope > input.task-checkbox")) {
      const direct = this.children.find((c) => c.matches("input.task-checkbox"))
      if (direct) return direct
      for (const p of this.children.filter((c) => c.tagName === "P")) {
        const cb = p.children.find((c) => c.matches("input.task-checkbox"))
        if (cb) return cb
      }
      return null
    }
    return this.querySelectorAll(selector)[0] ?? null
  }
}

class FakeButtonElement extends FakeElement {
  constructor(classes: string[] = []) {
    super("button", classes)
  }
}

class FakeDocument extends FakeNode {
  documentElement = new FakeElement("html")
  body = new FakeElement("body")
  activeElement: FakeElement | null = null
  scrollingElement: FakeElement | null = this.documentElement

  createElement(tag: string): FakeElement {
    return tag.toLowerCase() === "button" ? new FakeButtonElement() : new FakeElement(tag)
  }

  getElementById(id: string): FakeElement | null {
    return this.body.querySelectorAll("*").find((el) => el.id === id) ?? null
  }

  elementFromPoint(): FakeElement | null {
    return null
  }
}

class FakeWindow extends FakeNode {
  innerHeight = 800
  scrollY = 0
  scrollBy(_x: number, y: number) {
    this.scrollY += y
  }
  getSelection() {
    return {
      removeAllRanges() {},
    }
  }
  matchMedia() {
    return { matches: false }
  }
}

function dispatchEvent(
  target: FakeNode,
  win: FakeWindow,
  doc: FakeDocument,
  type: string,
  props: Record<string, unknown> = {},
) {
  let defaultPrevented = false
  let stopped = false
  const event = {
    type,
    target,
    currentTarget: target,
    pointerId: 1,
    pointerType: "mouse",
    button: 0,
    clientX: 10,
    clientY: 10,
    ...props,
    get defaultPrevented() {
      return defaultPrevented
    },
    preventDefault() {
      defaultPrevented = true
    },
    stopPropagation() {
      stopped = true
    },
  }

  const chain: FakeNode[] = []
  let cur: FakeNode | null = target
  while (cur) {
    chain.push(cur)
    cur = cur.parentElement
  }
  chain.push(doc, win)

  // Capture phase: outer -> inner
  for (let i = chain.length - 1; i >= 0; i--) {
    if (stopped) break
    const node = chain[i]
    event.currentTarget = node
    for (const l of [...(node.listeners.get(type) ?? [])]) {
      if (l.capture) l.fn(event)
    }
  }

  // Bubble phase: inner -> outer
  for (let i = 0; i < chain.length; i++) {
    if (stopped) break
    const node = chain[i]
    event.currentTarget = node
    for (const l of [...(node.listeners.get(type) ?? [])]) {
      if (!l.capture) l.fn(event)
    }
  }

  return event
}

function buildTodoFixture(doc: FakeDocument, itemCount = 3) {
  const container = new FakeElement("div", ["memo-html-content"])
  const ul = new FakeElement("ul")
  ul.offsetTop = 0
  ul.offsetHeight = itemCount * 44

  const items: Array<{
    li: FakeElement
    p: FakeElement
    cb: FakeElement
    handle: FakeButtonElement
  }> = []
  for (let i = 0; i < itemCount; i++) {
    const li = new FakeElement("li")
    li.offsetTop = i * 44
    li.offsetHeight = 40
    const p = new FakeElement("p")
    p.textContent = `Task ${i + 1}`
    const cb = new FakeElement("input", ["task-checkbox"])
    p.append(cb)
    const handle = new FakeButtonElement(["task-drag-handle"])
    li.append(p, handle)
    ul.append(li)
    items.push({ li, p, cb, handle })
  }

  const outside = new FakeElement("p")
  container.append(ul, outside)
  doc.body.append(container)
  return { container, ul, items, outside }
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

describe("attachTaskReorder", () => {
  const origDoc = globalThis.document
  const origWin = globalThis.window
  const origNode = globalThis.Node
  const origElement = globalThis.Element
  const origHTMLElement = globalThis.HTMLElement
  const origHTMLButtonElement = globalThis.HTMLButtonElement
  const origGetComputedStyle = globalThis.getComputedStyle
  const origRAF = globalThis.requestAnimationFrame
  const origCAF = globalThis.cancelAnimationFrame

  let fakeDoc: FakeDocument
  let fakeWin: FakeWindow

  beforeEach(() => {
    fakeDoc = new FakeDocument()
    fakeWin = new FakeWindow()
    Object.defineProperty(globalThis, "document", { configurable: true, value: fakeDoc })
    Object.defineProperty(globalThis, "window", { configurable: true, value: fakeWin })
    Object.defineProperty(globalThis, "Node", { configurable: true, value: FakeNode })
    Object.defineProperty(globalThis, "Element", { configurable: true, value: FakeElement })
    Object.defineProperty(globalThis, "HTMLElement", { configurable: true, value: FakeElement })
    Object.defineProperty(globalThis, "HTMLButtonElement", {
      configurable: true,
      value: FakeButtonElement,
    })
    Object.defineProperty(globalThis, "getComputedStyle", {
      configurable: true,
      value: () => ({ display: "block", overflowY: "visible" }),
    })
    Object.defineProperty(globalThis, "requestAnimationFrame", {
      configurable: true,
      value: (cb: FrameRequestCallback) => setTimeout(() => cb(performance.now()), 0),
    })
    Object.defineProperty(globalThis, "cancelAnimationFrame", {
      configurable: true,
      value: (id: number) => clearTimeout(id),
    })
  })

  afterEach(() => {
    Object.defineProperty(globalThis, "document", { configurable: true, value: origDoc })
    Object.defineProperty(globalThis, "window", { configurable: true, value: origWin })
    Object.defineProperty(globalThis, "Node", { configurable: true, value: origNode })
    Object.defineProperty(globalThis, "Element", { configurable: true, value: origElement })
    Object.defineProperty(globalThis, "HTMLElement", { configurable: true, value: origHTMLElement })
    Object.defineProperty(globalThis, "HTMLButtonElement", {
      configurable: true,
      value: origHTMLButtonElement,
    })
    Object.defineProperty(globalThis, "getComputedStyle", {
      configurable: true,
      value: origGetComputedStyle,
    })
    Object.defineProperty(globalThis, "requestAnimationFrame", {
      configurable: true,
      value: origRAF,
    })
    Object.defineProperty(globalThis, "cancelAnimationFrame", {
      configurable: true,
      value: origCAF,
    })
  })

  test("PC hover reveals drag handles after short intent delay and hides on leave", async () => {
    const { container, ul, items, outside } = buildTodoFixture(fakeDoc, 3)
    const cleanup = attachTaskReorder({ onReorder: () => {} })(container as unknown as HTMLElement)

    try {
      expect(ul.dataset.taskHandles).toBeUndefined()

      // Moving mouse onto item 0 starts hover intent timer (not instant)
      dispatchEvent(items[0].p, fakeWin, fakeDoc, "pointerover", { pointerType: "mouse" })
      expect(ul.dataset.taskHandles).toBeUndefined()

      // Moving across another item in the same group preserves the timer
      await wait(Math.floor(HOVER_REVEAL_DELAY_MS / 2))
      dispatchEvent(items[1].p, fakeWin, fakeDoc, "pointermove", { pointerType: "mouse" })
      expect(ul.dataset.taskHandles).toBeUndefined()

      await wait(HOVER_REVEAL_DELAY_MS + 30)
      expect(ul.dataset.taskHandles).toBe("true")
      expect(ul.dataset.taskHandlesSource).toBe("hover")

      // Leaving the todo group hides handles after grace delay
      dispatchEvent(outside, fakeWin, fakeDoc, "pointermove", { pointerType: "mouse" })
      expect(ul.dataset.taskHandles).toBe("true")
      await wait(HOVER_HIDE_DELAY_MS + 40)
      expect(ul.dataset.taskHandles).toBeUndefined()
    } finally {
      cleanup?.()
    }
  })

  test("PC drag on revealed handle reorders items, even if handle is not yet pressed until revealed", async () => {
    const calls: Array<{ from: number; target: number; pos: string }> = []
    const { container, ul, items } = buildTodoFixture(fakeDoc, 3)
    const cleanup = attachTaskReorder({
      onReorder: (from, target, pos) => {
        calls.push({ from, target, pos })
      },
    })(container as unknown as HTMLElement)

    try {
      // Cannot drag hidden handle before hover reveal
      dispatchEvent(items[0].handle, fakeWin, fakeDoc, "pointerdown", {
        pointerType: "mouse",
        button: 0,
        clientX: 280,
        clientY: 20,
      })
      dispatchEvent(fakeWin, fakeWin, fakeDoc, "pointermove", {
        pointerType: "mouse",
        clientX: 280,
        clientY: 120,
      })
      dispatchEvent(fakeWin, fakeWin, fakeDoc, "pointerup", {
        pointerType: "mouse",
        clientX: 280,
        clientY: 120,
      })
      expect(calls).toHaveLength(0)

      // Hover group to reveal handles
      dispatchEvent(items[0].p, fakeWin, fakeDoc, "pointerover", { pointerType: "mouse" })
      await wait(HOVER_REVEAL_DELAY_MS + 30)
      expect(ul.dataset.taskHandles).toBe("true")

      // Click and drag item 0 down past item 2
      dispatchEvent(items[0].handle, fakeWin, fakeDoc, "pointerdown", {
        pointerType: "mouse",
        button: 0,
        clientX: 280,
        clientY: 20,
      })
      dispatchEvent(fakeWin, fakeWin, fakeDoc, "pointermove", {
        pointerType: "mouse",
        clientX: 280,
        clientY: 120,
      })
      expect(items[0].li.dataset.dragging).toBe("true")
      expect(ul.dataset.drop).toBe("true")

      dispatchEvent(fakeWin, fakeWin, fakeDoc, "pointerup", {
        pointerType: "mouse",
        clientX: 280,
        clientY: 120,
      })

      expect(calls).toEqual([{ from: 0, target: 2, pos: "after" }])
      expect(items[0].li.dataset.dragging).toBeUndefined()

      // Immediate trailing click after drag is suppressed
      const trailingClick = dispatchEvent(items[0].li, fakeWin, fakeDoc, "click")
      expect(trailingClick.defaultPrevented).toBe(true)
    } finally {
      cleanup?.()
    }
  })

  test("Mobile quick tap and scroll do not trigger handle reveal", async () => {
    const { container, ul, items } = buildTodoFixture(fakeDoc, 3)
    const cleanup = attachTaskReorder({ onReorder: () => {} })(container as unknown as HTMLElement)

    try {
      // Quick tap (< LONG_PRESS_MS)
      dispatchEvent(items[0].p, fakeWin, fakeDoc, "pointerdown", {
        pointerType: "touch",
        pointerId: 5,
        clientX: 50,
        clientY: 20,
      })
      expect(items[0].li.dataset.longPressPending).toBe("true")
      await wait(50)
      dispatchEvent(fakeWin, fakeWin, fakeDoc, "pointerup", {
        pointerType: "touch",
        pointerId: 5,
        clientX: 50,
        clientY: 20,
      })
      expect(items[0].li.dataset.longPressPending).toBeUndefined()
      expect(ul.dataset.taskHandles).toBeUndefined()
      const tapClick = dispatchEvent(items[0].p, fakeWin, fakeDoc, "click")
      expect(tapClick.defaultPrevented).toBe(false)

      // Scroll move > 8px cancels pending long press
      dispatchEvent(items[1].p, fakeWin, fakeDoc, "pointerdown", {
        pointerType: "touch",
        pointerId: 6,
        clientX: 50,
        clientY: 60,
      })
      dispatchEvent(fakeWin, fakeWin, fakeDoc, "pointermove", {
        pointerType: "touch",
        pointerId: 6,
        clientX: 50,
        clientY: 75,
      })
      expect(items[1].li.dataset.longPressPending).toBeUndefined()
      await wait(LONG_PRESS_MS + 40)
      expect(ul.dataset.taskHandles).toBeUndefined()
    } finally {
      cleanup?.()
    }
  })

  test("Mobile long press reveals handles, suppresses tap toggle, allows touch drag, and dismisses on tap outside", async () => {
    const calls: Array<{ from: number; target: number; pos: string }> = []
    const { container, ul, items, outside } = buildTodoFixture(fakeDoc, 3)
    const cleanup = attachTaskReorder({
      onReorder: (from, target, pos) => {
        calls.push({ from, target, pos })
      },
    })(container as unknown as HTMLElement)

    try {
      // Long press item 2
      dispatchEvent(items[2].p, fakeWin, fakeDoc, "pointerdown", {
        pointerType: "touch",
        pointerId: 7,
        clientX: 60,
        clientY: 105,
      })
      await wait(LONG_PRESS_MS + 40)

      expect(ul.dataset.taskHandles).toBe("true")
      expect(ul.dataset.taskHandlesSource).toBe("touch")
      expect(items[2].li.dataset.longPressPending).toBeUndefined()
      expect(items[2].li.dataset.longPressActivated).toBe("true")

      // Lifting finger fires click + contextmenu -> both suppressed
      dispatchEvent(fakeWin, fakeWin, fakeDoc, "pointerup", {
        pointerType: "touch",
        pointerId: 7,
        clientX: 60,
        clientY: 105,
      })
      const ctx = dispatchEvent(items[2].p, fakeWin, fakeDoc, "contextmenu")
      expect(ctx.defaultPrevented).toBe(true)
      const clickAfterHold = dispatchEvent(items[2].p, fakeWin, fakeDoc, "click")
      expect(clickAfterHold.defaultPrevented).toBe(true)

      // Now drag handle of item 2 up before item 0
      dispatchEvent(items[2].handle, fakeWin, fakeDoc, "pointerdown", {
        pointerType: "touch",
        pointerId: 8,
        clientX: 280,
        clientY: 105,
      })
      dispatchEvent(fakeWin, fakeWin, fakeDoc, "pointermove", {
        pointerType: "touch",
        pointerId: 8,
        clientX: 280,
        clientY: 10,
      })
      dispatchEvent(fakeWin, fakeWin, fakeDoc, "pointerup", {
        pointerType: "touch",
        pointerId: 8,
        clientX: 280,
        clientY: 10,
      })
      expect(calls).toEqual([{ from: 2, target: 0, pos: "before" }])
      // Handles stay visible on mobile for consecutive reorders until tap outside
      expect(ul.dataset.taskHandles).toBe("true")

      // Tapping outside the todo list dismisses handles
      dispatchEvent(outside, fakeWin, fakeDoc, "pointerdown", {
        pointerType: "touch",
        pointerId: 9,
        clientX: 20,
        clientY: 200,
      })
      expect(ul.dataset.taskHandles).toBeUndefined()
    } finally {
      cleanup?.()
    }
  })

  test("Single-item todo list never reveals handles", async () => {
    const { container, ul, items } = buildTodoFixture(fakeDoc, 1)
    const cleanup = attachTaskReorder({ onReorder: () => {} })(container as unknown as HTMLElement)

    try {
      dispatchEvent(items[0].p, fakeWin, fakeDoc, "pointerover", { pointerType: "mouse" })
      await wait(HOVER_REVEAL_DELAY_MS + 30)
      expect(ul.dataset.taskHandles).toBeUndefined()

      dispatchEvent(items[0].p, fakeWin, fakeDoc, "pointerdown", {
        pointerType: "touch",
        pointerId: 10,
        clientX: 40,
        clientY: 20,
      })
      await wait(LONG_PRESS_MS + 30)
      expect(ul.dataset.taskHandles).toBeUndefined()
    } finally {
      cleanup?.()
    }
  })
})
