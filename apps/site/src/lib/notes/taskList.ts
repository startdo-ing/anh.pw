export interface MemoTaskItem {
  index: number
  text: string
  completed: boolean
}

export interface TaskContentAnalysis {
  hasCheckboxes: boolean
  hasNonCheckboxContent: boolean
}

export const MEMO_TASK_LINE_RE = /^(\s*[-*+]\s+)\[([ xX])\](\s+.*)$/
const LINK_DETAILS_FENCE_RE = /^:::\s*link-details\b[\s\S]*?^:::\s*$/gm

/**
 * Inspect markdown content to determine if it contains GFM checkbox rows outside
 * code fences and whether any non-checkbox prose/blocks exist.
 */
export function analyzeTaskContent(content: string): TaskContentAnalysis {
  const cleaned = content.replace(LINK_DETAILS_FENCE_RE, "")
  let hasCheckboxes = false
  let hasNonCheckboxContent = false
  let inCodeFence = false

  for (const line of cleaned.split("\n")) {
    const trimmed = line.trim()
    if (!trimmed) continue
    if (/^(```|~~~)/.test(trimmed)) {
      inCodeFence = !inCodeFence
      hasNonCheckboxContent = true
      continue
    }
    if (inCodeFence) {
      hasNonCheckboxContent = true
      continue
    }
    if (MEMO_TASK_LINE_RE.test(line)) {
      hasCheckboxes = true
    } else {
      hasNonCheckboxContent = true
    }
  }

  return { hasCheckboxes, hasNonCheckboxContent }
}

/** Parse inline GFM task list items in the exact order used by `toggleMemoTask`. */
export function extractMemoTasks(content: string): MemoTaskItem[] {
  const tasks: MemoTaskItem[] = []
  let index = 0
  for (const line of content.split("\n")) {
    const match = MEMO_TASK_LINE_RE.exec(line)
    if (match) {
      tasks.push({
        index,
        text: match[3].trim(),
        completed: match[2].toLowerCase() === "x",
      })
      index++
    }
  }
  return tasks
}

const INTERACTIVE_OR_IGNORED_SELECTOR =
  "a, button, input, textarea, select, summary, pre, .copy-code-btn, .inline-tag-pill"

const TASK_CHECKBOX_SELECTOR = ":scope > input.task-checkbox, :scope > p > input.task-checkbox"

export interface TaskToggleTarget {
  checkbox: HTMLInputElement
  taskIndex: number
  isCheckboxInput: boolean
}

/**
 * Extract a clean single-line accessible label from a Marked task list item's markdown text.
 */
export function extractTaskAriaLabel(rawText: string): string {
  const firstLine =
    rawText
      .split("\n")
      .map((line) => line.trim())
      .find((line) => line.length > 0) ?? ""

  if (!firstLine) return "Task item"

  const plain = firstLine
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/(\*\*|__|~~|\*|_)/g, "")
    .replace(/\s+/g, " ")
    .trim()

  if (!plain) return "Task item"
  return plain.length > 120 ? `${plain.slice(0, 117)}...` : plain
}

function hasSelectionInside(taskLi: Element, selection: Selection | null): boolean {
  if (!selection || selection.isCollapsed) return false
  if (selection.toString().trim().length === 0) return false
  const anchorInLi = Boolean(selection.anchorNode && taskLi.contains(selection.anchorNode))
  const focusInLi = Boolean(selection.focusNode && taskLi.contains(selection.focusNode))
  return anchorInLi || focusInLi
}

function findTaskIndex(checkbox: HTMLInputElement): number {
  const container = checkbox.closest(".memo-html-content")
  if (!container) return -1
  const allCheckboxes = Array.from(container.querySelectorAll("input.task-checkbox"))
  return allCheckboxes.indexOf(checkbox)
}

/**
 * Resolve whether a click inside `.memo-html-content` targeted a task checkbox
 * directly or the text belonging to that task checkbox item.
 */
export function resolveTaskCheckboxTarget(
  target: EventTarget | null,
  selection: Selection | null = null,
): TaskToggleTarget | null {
  if (!target || typeof (target as HTMLElement).closest !== "function") return null
  const el = target as HTMLElement

  if (el.matches("input.task-checkbox")) {
    const checkbox = el as HTMLInputElement
    if (checkbox.disabled) return null
    const taskIndex = findTaskIndex(checkbox)
    if (taskIndex === -1) return null
    return { checkbox, taskIndex, isCheckboxInput: true }
  }

  if (el.closest(INTERACTIVE_OR_IGNORED_SELECTOR)) return null

  const taskLi = el.closest("li")
  if (!taskLi) return null

  // Do not toggle a parent task when clicking padding inside a nested list
  if (el.closest("ul, ol") !== taskLi.closest("ul, ol")) return null

  const checkbox = taskLi.querySelector<HTMLInputElement>(TASK_CHECKBOX_SELECTOR)
  if (!checkbox || checkbox.disabled) return null

  if (hasSelectionInside(taskLi, selection)) return null

  const taskIndex = findTaskIndex(checkbox)
  if (taskIndex === -1) return null

  return { checkbox, taskIndex, isCheckboxInput: false }
}
