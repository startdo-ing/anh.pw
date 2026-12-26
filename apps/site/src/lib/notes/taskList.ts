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

export type TaskDropPosition = "before" | "after"

interface TaskLineBlock {
  taskIndex: number
  startLine: number
  endLine: number
  indent: number
}

function measureIndentWidth(line: string): number {
  let width = 0
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (ch === " ") {
      width += 1
    } else if (ch === "\t") {
      width += 2
    } else {
      break
    }
  }
  return width
}

function parseTaskLineBlocks(lines: string[]): TaskLineBlock[] {
  const blocks: TaskLineBlock[] = []
  let inCodeFence = false
  let fenceChar = ""
  let inLinkDetails = false

  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim()
    if (!inCodeFence && /^:::\s*link-details\b/.test(trimmed)) {
      inLinkDetails = true
      continue
    }
    if (inLinkDetails) {
      if (/^:::\s*$/.test(trimmed)) inLinkDetails = false
      continue
    }
    const fenceMatch = /^(```|~~~)/.exec(trimmed)
    if (fenceMatch) {
      const marker = fenceMatch[1][0]
      if (!inCodeFence) {
        inCodeFence = true
        fenceChar = marker
      } else if (marker === fenceChar) {
        inCodeFence = false
        fenceChar = ""
      }
      continue
    }
    if (inCodeFence) continue

    const match = MEMO_TASK_LINE_RE.exec(lines[i])
    if (!match) continue

    const indent = measureIndentWidth(lines[i])
    let endLine = i
    let innerCodeFence = false
    let innerFenceChar = ""

    for (let j = i + 1; j < lines.length; j++) {
      const nextLine = lines[j]
      const nextTrimmed = nextLine.trim()
      if (!innerCodeFence && nextTrimmed === "") {
        // Blank line belongs to this block only if followed by a more-indented line
        let k = j + 1
        while (k < lines.length && lines[k].trim() === "") k++
        if (k < lines.length && measureIndentWidth(lines[k]) > indent) {
          endLine = j
          continue
        }
        break
      }

      const nextIndent = measureIndentWidth(nextLine)
      if (!innerCodeFence && nextIndent <= indent) {
        break
      }

      const innerFence = /^(```|~~~)/.exec(nextTrimmed)
      if (innerFence) {
        const marker = innerFence[1][0]
        if (!innerCodeFence) {
          innerCodeFence = true
          innerFenceChar = marker
        } else if (marker === innerFenceChar) {
          innerCodeFence = false
          innerFenceChar = ""
        }
      }

      endLine = j
    }

    blocks.push({
      taskIndex: blocks.length,
      startLine: i,
      endLine,
      indent,
    })
  }

  return blocks
}

function isSameIndentTaskOrSibling(lines: string[], lineIdx: number, indent: number): boolean {
  if (lineIdx < 0 || lineIdx >= lines.length) return false
  const trimmed = lines[lineIdx].trim()
  if (!trimmed) return false
  if (measureIndentWidth(lines[lineIdx]) !== indent) return false
  return /^[-*+]\s+/.test(trimmed)
}

/**
 * Reorder an inline GFM checklist item block (including any nested/indented lines)
 * relative to another checklist item block in `content`.
 * Returns the updated markdown string, or `null` if the move is a no-op or invalid.
 */
export function reorderMemoTaskContent(
  content: string,
  fromIndex: number,
  targetIndex: number,
  position: TaskDropPosition,
): string | null {
  if (!Number.isInteger(fromIndex) || !Number.isInteger(targetIndex)) return null
  if (fromIndex === targetIndex || fromIndex < 0 || targetIndex < 0) return null

  const lines = content.split("\n")
  const blocks = parseTaskLineBlocks(lines)
  const fromBlock = blocks[fromIndex]
  const targetBlock = blocks[targetIndex]
  if (!fromBlock || !targetBlock) return null

  // Cannot drop a parent block inside its own nested subtree
  if (targetBlock.startLine >= fromBlock.startLine && targetBlock.startLine <= fromBlock.endLine) {
    return null
  }

  // Detect no-op when `fromBlock` is already immediately adjacent to `targetBlock` on the requested side
  if (position === "before") {
    let gapCursor = fromBlock.endLine + 1
    while (gapCursor < targetBlock.startLine && lines[gapCursor].trim() === "") {
      gapCursor++
    }
    if (gapCursor === targetBlock.startLine && fromBlock.endLine < targetBlock.startLine) {
      return null
    }
  } else {
    let gapCursor = targetBlock.endLine + 1
    while (gapCursor < fromBlock.startLine && lines[gapCursor].trim() === "") {
      gapCursor++
    }
    if (gapCursor === fromBlock.startLine && targetBlock.endLine < fromBlock.startLine) {
      return null
    }
  }

  const fromLines = lines.slice(fromBlock.startLine, fromBlock.endLine + 1)

  const hasTrailingInterItemBlank =
    fromBlock.endLine + 1 < lines.length &&
    lines[fromBlock.endLine + 1].trim() === "" &&
    isSameIndentTaskOrSibling(lines, fromBlock.endLine + 2, fromBlock.indent)

  const hasPrecedingInterItemBlank =
    fromBlock.startLine - 1 >= 0 &&
    lines[fromBlock.startLine - 1].trim() === "" &&
    (() => {
      let prev = fromBlock.startLine - 2
      while (prev >= 0 && measureIndentWidth(lines[prev]) > fromBlock.indent) {
        prev--
      }
      return isSameIndentTaskOrSibling(lines, prev, fromBlock.indent)
    })()

  let removeStart = fromBlock.startLine
  let removeCount = fromLines.length
  let wasLooseList = false

  if (hasTrailingInterItemBlank) {
    removeCount += 1
    wasLooseList = true
  } else if (hasPrecedingInterItemBlank) {
    removeStart -= 1
    removeCount += 1
    wasLooseList = true
  }

  const targetHasTrailingInterItemBlank =
    targetBlock.endLine + 1 < lines.length &&
    lines[targetBlock.endLine + 1].trim() === "" &&
    isSameIndentTaskOrSibling(lines, targetBlock.endLine + 2, targetBlock.indent)

  const targetHasPrecedingInterItemBlank =
    targetBlock.startLine - 1 >= 0 &&
    lines[targetBlock.startLine - 1].trim() === "" &&
    (() => {
      let prev = targetBlock.startLine - 2
      while (prev >= 0 && measureIndentWidth(lines[prev]) > targetBlock.indent) {
        prev--
      }
      return isSameIndentTaskOrSibling(lines, prev, targetBlock.indent)
    })()

  const isLooseInsert =
    wasLooseList || targetHasTrailingInterItemBlank || targetHasPrecedingInterItemBlank

  const nextLines = [...lines]
  nextLines.splice(removeStart, removeCount)

  const shift = removeStart < targetBlock.startLine ? -removeCount : 0
  const adjTargetStart = targetBlock.startLine + shift
  const adjTargetEnd = targetBlock.endLine + shift

  if (position === "before") {
    const insertLines = isLooseInsert ? [...fromLines, ""] : fromLines
    nextLines.splice(adjTargetStart, 0, ...insertLines)
  } else {
    const insertLines = isLooseInsert ? ["", ...fromLines] : fromLines
    nextLines.splice(adjTargetEnd + 1, 0, ...insertLines)
  }

  const result = nextLines.join("\n")
  return result === content ? null : result
}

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

/**
 * Where a task is now: at `index` when its text still matches, otherwise the one
 * other line with the same text. `null` when it is gone or ambiguous.
 */
export function locateTask(content: string, index: number, text: string): number | null {
  const tasks = extractMemoTasks(content)
  const wanted = text.trim()
  if (tasks[index]?.text === wanted) return index
  const matches = tasks.filter((task) => task.text === wanted)
  return matches.length === 1 ? matches[0].index : null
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
