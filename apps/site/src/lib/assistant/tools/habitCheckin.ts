/**
 * A habit check-in as a logged operation: the change goes through the action
 * log with an inverse, like the operations in `../operations.ts`. Used by the
 * assistant's `habit_checkin` tool.
 *
 * The inverse puts back the count the day had before. It refuses when the day
 * was changed again since, so an undo never overwrites a newer check-in.
 */
import { type HabitSummary, sanitizeCheckinInput } from "../../habits/habits"
import { getHabitCheckinCount, getHabitSummary, setHabitCheckin } from "../../habits/model"
import { todayKeyInNotesZone } from "../../notes/pulse"
import { recordAction, type UndoHandler } from "../actionLog"
import type { ActionContext, OperationResult } from "../operations"

export const HABIT_CHECKIN_UNDO_OP = "habit.checkin.restore"

function failure(
  code: "not_found" | "invalid" | "unchanged" | "log_failed" | "failed",
  error: string,
) {
  return { ok: false as const, code, error }
}

function label(name: string): string {
  return `“${name.length > 80 ? `${name.slice(0, 79)}…` : name}”`
}

/**
 * Sets the check-in count of one day (0 removes the check-in) and logs it.
 * Only today and the seven days before it can be changed. A change that cannot
 * be logged is rolled back.
 */
export async function setHabitCheckinLogged(
  ctx: ActionContext,
  input: { habitId: string; dateKey: string; count: number; todayKey?: string },
): Promise<OperationResult<{ habit: HabitSummary; previousCount: number }>> {
  try {
    const todayKey = input.todayKey ?? todayKeyInNotesZone()
    const checked = sanitizeCheckinInput({ dateKey: input.dateKey, count: input.count }, todayKey)
    if (!checked.ok) {
      return failure(
        "invalid",
        checked.code === "out_of_range"
          ? "A check-in can only be changed for today and the 7 days before it."
          : "That is not a valid date or count for a check-in.",
      )
    }
    const { dateKey, count } = checked

    const habit = await getHabitSummary(input.habitId, todayKey)
    if (!habit) return failure("not_found", "That habit does not exist.")
    if (habit.archived) {
      return failure("invalid", "That habit is archived. Restore it before changing a check-in.")
    }

    const previousCount = await getHabitCheckinCount(habit.id, dateKey)
    if (previousCount === count) {
      return failure("unchanged", "That day's check-in already looks like that.")
    }

    const written = await setHabitCheckin(habit.id, dateKey, count, todayKey)
    if (!written.ok) return failure("not_found", "That habit does not exist.")

    try {
      const action = await recordAction({
        source: ctx.source,
        conversationId: ctx.conversationId ?? null,
        tool: "habit_checkin",
        summary:
          ctx.summary?.trim() ||
          (count === 0
            ? `Removed the check-in of habit ${label(habit.name)} on ${dateKey}`
            : `Checked in habit ${label(habit.name)} for ${dateKey}`),
        entityType: "habit",
        entityId: habit.id,
        before: { dateKey, count: previousCount },
        after: { dateKey, count },
        undo: {
          op: HABIT_CHECKIN_UNDO_OP,
          habitId: habit.id,
          dateKey,
          count: previousCount,
          expectCount: count,
        },
      })
      return { ok: true, actionId: action.id, habit: written.habit, previousCount }
    } catch (error) {
      console.error("[Assistant] could not log a habit check-in; rolling back:", error)
      await setHabitCheckin(habit.id, dateKey, previousCount, todayKey).catch(() => {})
      return failure("log_failed", "The change could not be recorded, so it was not kept.")
    }
  } catch (error) {
    return failure("failed", error instanceof Error ? error.message : String(error))
  }
}

export const habitUndoHandlers: Record<string, UndoHandler> = {
  /** Undo a check-in: put back the count the day had before. */
  async [HABIT_CHECKIN_UNDO_OP](undo) {
    const habitId = typeof undo.habitId === "string" ? undo.habitId : ""
    const dateKey = typeof undo.dateKey === "string" ? undo.dateKey : ""
    const previous = undo.count
    const expected = undo.expectCount
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(dateKey) ||
      typeof previous !== "number" ||
      !Number.isInteger(previous) ||
      previous < 0 ||
      previous > 99 ||
      typeof expected !== "number"
    ) {
      return { ok: false, error: "The earlier check-in was not recorded." }
    }

    const habit = await getHabitSummary(habitId)
    if (!habit) return { ok: false, error: "That habit no longer exists." }
    if (habit.archived) {
      return {
        ok: false,
        error: "That habit is archived, so its check-ins are frozen. Restore the habit first.",
      }
    }
    const current = await getHabitCheckinCount(habit.id, dateKey)
    if (current === previous) return { ok: true }
    if (current !== expected) {
      return {
        ok: false,
        error: "The check-in for that day was changed again afterwards, so it was left alone.",
      }
    }
    const restored = await setHabitCheckin(habit.id, dateKey, previous)
    return restored.ok ? { ok: true } : { ok: false, error: "That habit no longer exists." }
  },
}
