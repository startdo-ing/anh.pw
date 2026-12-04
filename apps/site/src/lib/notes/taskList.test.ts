import { describe, expect, test } from "bun:test"
import {
  analyzeTaskContent,
  extractTaskAriaLabel,
  reorderMemoTaskContent,
  resolveTaskCheckboxTarget,
} from "./taskList"

class MockElement {
  tagName: string
  classes: Set<string>
  parent: MockElement | null = null
  children: MockElement[] = []
  disabled = false
  checked = false

  constructor(tagName: string, classes: string[] = []) {
    this.tagName = tagName.toLowerCase()
    this.classes = new Set(classes)
  }

  append(...nodes: MockElement[]): this {
    for (const n of nodes) {
      n.parent = this
      this.children.push(n)
    }
    return this
  }

  contains(node: unknown): boolean {
    let cur = node as MockElement | null
    while (cur) {
      if (cur === this) return true
      cur = cur.parent
    }
    return false
  }

  matches(selector: string): boolean {
    return selector
      .split(",")
      .map((s) => s.trim())
      .some((part) => this.matchesSingle(part))
  }

  private matchesSingle(selector: string): boolean {
    if (selector === "input.task-checkbox") {
      return this.tagName === "input" && this.classes.has("task-checkbox")
    }
    if (selector === ".memo-html-content") return this.classes.has("memo-html-content")
    if (selector === ".copy-code-btn") return this.classes.has("copy-code-btn")
    if (selector === ".inline-tag-pill") return this.classes.has("inline-tag-pill")
    return this.tagName === selector
  }

  closest(selector: string): MockElement | null {
    let cur: MockElement | null = this
    while (cur) {
      if (cur.matches(selector)) return cur
      cur = cur.parent
    }
    return null
  }

  querySelectorAll(selector: string): MockElement[] {
    const out: MockElement[] = []
    const walk = (node: MockElement) => {
      for (const child of node.children) {
        if (child.matches(selector)) out.push(child)
        walk(child)
      }
    }
    walk(this)
    return out
  }

  querySelector(selector: string): MockElement | null {
    if (selector.includes(":scope")) {
      const candidates = [
        ...this.children.filter((c) => c.matches("input.task-checkbox")),
        ...this.children
          .filter((c) => c.tagName === "p")
          .flatMap((p) => p.children.filter((c) => c.matches("input.task-checkbox"))),
      ]
      return candidates[0] ?? null
    }
    return this.querySelectorAll(selector)[0] ?? null
  }
}

function buildMemoDom() {
  const container = new MockElement("div", ["memo-html-content"])
  const rootUl = new MockElement("ul")

  const li0 = new MockElement("li")
  const cb0 = new MockElement("input", ["task-checkbox"])
  const strong0 = new MockElement("strong")
  const link0 = new MockElement("a")
  const tag0 = new MockElement("button", ["inline-tag-pill"])
  li0.append(cb0, strong0, link0, tag0)

  const li1 = new MockElement("li")
  const p1 = new MockElement("p")
  const cb1 = new MockElement("input", ["task-checkbox"])
  const p1Extra = new MockElement("p")
  p1.append(cb1)
  const nestedUl = new MockElement("ul")
  const li2 = new MockElement("li")
  const cb2 = new MockElement("input", ["task-checkbox"])
  li2.append(cb2)
  const liPlain = new MockElement("li")
  nestedUl.append(li2, liPlain)
  li1.append(p1, p1Extra, nestedUl)

  const outsideP = new MockElement("p")

  rootUl.append(li0, li1)
  container.append(rootUl, outsideP)

  return {
    container,
    rootUl,
    li0,
    cb0,
    strong0,
    link0,
    tag0,
    li1,
    p1,
    cb1,
    p1Extra,
    nestedUl,
    li2,
    cb2,
    liPlain,
    outsideP,
  }
}

describe("extractTaskAriaLabel", () => {
  test("strips markdown syntax and keeps first non-empty line", () => {
    expect(
      extractTaskAriaLabel("Review [**PR #42**](https://example.com) with `git`\n- [ ] child"),
    ).toBe("Review PR #42 with git")
  })

  test("falls back to Task item when blank", () => {
    expect(extractTaskAriaLabel("   \n  ")).toBe("Task item")
  })
})

describe("resolveTaskCheckboxTarget", () => {
  test("resolves direct checkbox click", () => {
    const { cb1 } = buildMemoDom()
    const res = resolveTaskCheckboxTarget(cb1 as unknown as EventTarget)
    expect(res?.checkbox).toBe(cb1 as unknown as HTMLInputElement)
    expect(res?.taskIndex).toBe(1)
    expect(res?.isCheckboxInput).toBe(true)
  })

  test("resolves clicking tight task text or formatted inline element", () => {
    const { li0, cb0, strong0 } = buildMemoDom()
    const fromLi = resolveTaskCheckboxTarget(li0 as unknown as EventTarget)
    expect(fromLi?.checkbox).toBe(cb0 as unknown as HTMLInputElement)
    expect(fromLi?.taskIndex).toBe(0)
    expect(fromLi?.isCheckboxInput).toBe(false)

    const fromStrong = resolveTaskCheckboxTarget(strong0 as unknown as EventTarget)
    expect(fromStrong?.checkbox).toBe(cb0 as unknown as HTMLInputElement)
    expect(fromStrong?.taskIndex).toBe(0)
    expect(fromStrong?.isCheckboxInput).toBe(false)
  })

  test("resolves clicking loose task paragraph text", () => {
    const { p1, p1Extra, cb1 } = buildMemoDom()
    expect(resolveTaskCheckboxTarget(p1 as unknown as EventTarget)?.taskIndex).toBe(1)
    const res = resolveTaskCheckboxTarget(p1Extra as unknown as EventTarget)
    expect(res?.checkbox).toBe(cb1 as unknown as HTMLInputElement)
    expect(res?.taskIndex).toBe(1)
    expect(res?.isCheckboxInput).toBe(false)
  })

  test("ignores links and inline tag pills inside a task item", () => {
    const { link0, tag0 } = buildMemoDom()
    expect(resolveTaskCheckboxTarget(link0 as unknown as EventTarget)).toBeNull()
    expect(resolveTaskCheckboxTarget(tag0 as unknown as EventTarget)).toBeNull()
  })

  test("handles nested tasks, plain sub-bullets, and nested list container", () => {
    const { li2, cb2, liPlain, nestedUl } = buildMemoDom()
    const childRes = resolveTaskCheckboxTarget(li2 as unknown as EventTarget)
    expect(childRes?.checkbox).toBe(cb2 as unknown as HTMLInputElement)
    expect(childRes?.taskIndex).toBe(2)

    expect(resolveTaskCheckboxTarget(liPlain as unknown as EventTarget)).toBeNull()
    expect(resolveTaskCheckboxTarget(nestedUl as unknown as EventTarget)).toBeNull()
  })

  test("skips toggle when user dragged a selection inside the task item, but allows unrelated selection", () => {
    const { li0, outsideP } = buildMemoDom()
    const selectionInside = {
      isCollapsed: false,
      anchorNode: li0 as unknown as Node,
      focusNode: li0 as unknown as Node,
      toString: () => "selected text",
    } as Selection
    expect(resolveTaskCheckboxTarget(li0 as unknown as EventTarget, selectionInside)).toBeNull()

    const selectionOutside = {
      isCollapsed: false,
      anchorNode: outsideP as unknown as Node,
      focusNode: outsideP as unknown as Node,
      toString: () => "other note",
    } as Selection
    expect(
      resolveTaskCheckboxTarget(li0 as unknown as EventTarget, selectionOutside)?.taskIndex,
    ).toBe(0)
  })
})

describe("analyzeTaskContent", () => {
  test("identifies pure checklist notes without extra content", () => {
    expect(analyzeTaskContent("- [ ] Buy milk\n- [x] Walk dog\n\n  - [ ] Nested check")).toEqual({
      hasCheckboxes: true,
      hasNonCheckboxContent: false,
    })
  })

  test("flags mixed notes containing headings, prose, or plain bullets alongside checkboxes", () => {
    expect(
      analyzeTaskContent(
        "# Sprint Plan\nContext paragraph\n\n- [ ] Ship feature\n- [x] Write tests\n\n- Regular bullet",
      ),
    ).toEqual({
      hasCheckboxes: true,
      hasNonCheckboxContent: true,
    })
  })

  test("ignores link-details metadata blocks when checking for non-checkbox content", () => {
    expect(
      analyzeTaskContent(
        "- [ ] Read [Docs](https://example.com)\n:::link-details\nurl: https://example.com\ntitle: Docs\n:::",
      ),
    ).toEqual({
      hasCheckboxes: true,
      hasNonCheckboxContent: false,
    })
  })

  test("does not treat checkboxes inside fenced code blocks as real task rows", () => {
    expect(analyzeTaskContent("Example markdown:\n```md\n- [ ] Fake task\n```")).toEqual({
      hasCheckboxes: false,
      hasNonCheckboxContent: true,
    })
  })
})

describe("reorderMemoTaskContent", () => {
  test("reorders tight checklist items forward and backward", () => {
    const md = "- [ ] First\n- [ ] Second\n- [x] Third"
    expect(reorderMemoTaskContent(md, 0, 2, "after")).toBe("- [ ] Second\n- [x] Third\n- [ ] First")
    expect(reorderMemoTaskContent(md, 2, 0, "before")).toBe(
      "- [x] Third\n- [ ] First\n- [ ] Second",
    )
    expect(reorderMemoTaskContent(md, 0, 1, "before")).toBeNull()
    expect(reorderMemoTaskContent(md, 1, 0, "after")).toBeNull()
  })

  test("preserves surrounding prose, headings, and loose-list spacing", () => {
    const md = "# Tasks\n\n- [ ] Alpha\n\n- [ ] Beta\n\n- [ ] Gamma\n\nNotes below"
    expect(reorderMemoTaskContent(md, 0, 2, "after")).toBe(
      "# Tasks\n\n- [ ] Beta\n\n- [ ] Gamma\n\n- [ ] Alpha\n\nNotes below",
    )
    expect(reorderMemoTaskContent(md, 2, 0, "before")).toBe(
      "# Tasks\n\n- [ ] Gamma\n\n- [ ] Alpha\n\n- [ ] Beta\n\nNotes below",
    )
  })

  test("moves parent task block together with nested child items", () => {
    const md = "- [ ] Parent A\n  - [ ] Child A1\n  - [ ] Child A2\n- [ ] Parent B"
    expect(reorderMemoTaskContent(md, 0, 3, "after")).toBe(
      "- [ ] Parent B\n- [ ] Parent A\n  - [ ] Child A1\n  - [ ] Child A2",
    )
    // Rejects dropping parent into its own child
    expect(reorderMemoTaskContent(md, 0, 1, "after")).toBeNull()
    // Reorders nested children inside the same parent
    expect(reorderMemoTaskContent(md, 2, 1, "before")).toBe(
      "- [ ] Parent A\n  - [ ] Child A2\n  - [ ] Child A1\n- [ ] Parent B",
    )
  })

  test("skips checkboxes inside fenced code blocks when indexing", () => {
    const md = "```md\n- [ ] Fake\n```\n- [ ] Real A\n- [ ] Real B"
    expect(reorderMemoTaskContent(md, 1, 0, "before")).toBe(
      "```md\n- [ ] Fake\n```\n- [ ] Real B\n- [ ] Real A",
    )
  })
})
