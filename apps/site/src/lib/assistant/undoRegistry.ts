/**
 * Every undo handler, by `undo.op`. A feature that logs its own kind of action
 * exports a handlers object from its own file and adds one import and one
 * spread here. Ops are namespaced ("memo.…", "schedule.…", "habit.…").
 */
import type { UndoHandler } from "./actionLog"
import { assistantUndoHandlers } from "./memory"
import { coreUndoHandlers } from "./operations"
import { habitUndoHandlers } from "./tools/habitCheckin"

export const UNDO_HANDLERS: Record<string, UndoHandler> = {
  ...coreUndoHandlers,
  ...assistantUndoHandlers,
  ...habitUndoHandlers,
}
