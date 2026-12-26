/**
 * Confirming or declining a write the assistant proposed.
 *
 * This is the only place besides the agent loop that executes a write tool,
 * and it runs only from the owner's own click on a confirm card. A proposal
 * resolves exactly once: the row is locked while the write runs.
 */
import { getAction } from "./actionLog"
import {
  type ProposalRecord,
  type ProposalResolution,
  resolveProposal,
  toProposalDto,
  updateToolResult,
} from "./store"
import { ASSISTANT_TOOLS } from "./tools"
import type { ToolRegistry, WriteExecuteResult } from "./tools/shared"
import type { ProposalDto, ThreadActionDto } from "./types"

export type ProposalOutcome =
  | { ok: true; proposal: ProposalDto; action: ThreadActionDto | null }
  | {
      ok: false
      code: "not_found" | "already_resolved" | "failed"
      error: string
      proposal?: ProposalDto
    }

async function actionDto(actionId: string | null): Promise<ThreadActionDto | null> {
  if (!actionId) return null
  const action = await getAction(actionId)
  return action
    ? {
        id: action.id,
        tool: action.tool,
        summary: action.summary,
        status: action.status,
        undoError: action.undoError,
      }
    : null
}

function alreadyResolved(proposal: ProposalRecord): ProposalOutcome {
  return {
    ok: false,
    code: "already_resolved",
    error:
      proposal.status === "confirmed"
        ? "This change was already confirmed."
        : proposal.status === "declined"
          ? "This change was already declined."
          : (proposal.error ?? "This change could not be made earlier."),
    proposal: toProposalDto(proposal),
  }
}

/** Runs the proposed write. The model's next turn sees the real outcome in place of "awaiting". */
export async function confirmProposal(
  id: string,
  options: { tools?: ToolRegistry } = {},
): Promise<ProposalOutcome> {
  const tools = options.tools ?? ASSISTANT_TOOLS
  let executed: WriteExecuteResult | null = null

  const resolved = await resolveProposal(id, async (proposal): Promise<ProposalResolution> => {
    const tool = tools.get(proposal.tool)
    if (tool?.kind !== "write") {
      executed = { ok: false, error: "This kind of change is no longer available." }
      return { status: "failed", error: executed.error }
    }
    try {
      executed = await tool.execute(proposal.args, {
        conversationId: proposal.conversationId,
        summary: proposal.preview.summary,
        // Older proposals have no flag of their own, only the reason.
        untrusted: proposal.preview.untrusted ?? proposal.preview.reason === "untrusted",
      })
    } catch (error) {
      console.error(`[Assistant] confirmed ${proposal.tool} threw:`, error)
      executed = { ok: false, error: "The change could not be made." }
    }
    return executed.ok
      ? { status: "confirmed", actionId: executed.actionId }
      : { status: "failed", error: executed.error }
  })

  if (!resolved) return { ok: false, code: "not_found", error: "That change does not exist." }
  const { proposal, resolvedNow } = resolved
  if (!resolvedNow) return alreadyResolved(proposal)

  const result = executed as WriteExecuteResult | null
  if (result?.ok) {
    await updateToolResult(
      proposal.conversationId,
      proposal.toolCallId,
      JSON.stringify({ status: "confirmed_by_owner", ok: true, done: true, ...result.data }),
      { actionId: result.actionId, ...(result.source ? { sources: [result.source] } : {}) },
    )
    return {
      ok: true,
      proposal: toProposalDto(proposal),
      action: await actionDto(proposal.actionId),
    }
  }

  const error = result && !result.ok ? result.error : "The change could not be made."
  await updateToolResult(
    proposal.conversationId,
    proposal.toolCallId,
    JSON.stringify({ status: "confirmed_by_owner", ok: false, error }),
    { failed: true },
  )
  return { ok: false, code: "failed", error, proposal: toProposalDto(proposal) }
}

/** Declines the proposal. Nothing changes; the model is told on its next turn. */
export async function declineProposal(id: string): Promise<ProposalOutcome> {
  const resolved = await resolveProposal(id, async () => ({ status: "declined" }))
  if (!resolved) return { ok: false, code: "not_found", error: "That change does not exist." }
  const { proposal, resolvedNow } = resolved
  if (!resolvedNow) return alreadyResolved(proposal)
  await updateToolResult(
    proposal.conversationId,
    proposal.toolCallId,
    JSON.stringify({
      status: "declined_by_owner",
      message:
        "The owner declined this change. Nothing was changed. Do not try it again unless asked.",
    }),
  )
  return { ok: true, proposal: toProposalDto(proposal), action: null }
}
