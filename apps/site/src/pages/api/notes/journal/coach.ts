import type { APIRoute } from "astro"
import { callAiChat, extractJsonFromResponse } from "../../../../lib/ai/client"
import { AiConsentError, assertPrivateAiAllowed } from "../../../../lib/ai/guard"
import { jsonData, jsonError } from "../../../../lib/api/jsonResponse"
import { aiErrorResponse } from "../../../../lib/inbox/api"
import { isJournalHorizon } from "../../../../lib/journal/periods"
import { getJournalPeriodWorkspace, listRecentJournalEntries } from "../../../../lib/models/journal"

export const POST: APIRoute = async ({ request, locals }) => {
  if (!locals.isAdmin) {
    return jsonError("Unauthorized", { status: 401 })
  }

  try {
    const payload = (await request.json()) as {
      horizon?: unknown
      periodKey?: unknown
      draftHeadline?: unknown
      draftBody?: unknown
    }
    if (!isJournalHorizon(payload.horizon)) {
      return jsonError("Valid horizon is required.")
    }
    if (typeof payload.periodKey !== "string" || !payload.periodKey.trim()) {
      return jsonError("Valid periodKey is required.")
    }

    // Diary text, people, tasks and goals go into the prompt: the owner must have allowed that.
    await assertPrivateAiAllowed()

    const [workspace, recent] = await Promise.all([
      getJournalPeriodWorkspace(payload.horizon, payload.periodKey.trim()),
      listRecentJournalEntries(payload.horizon, 4),
    ])

    const contextLines: string[] = [
      `Horizon: ${workspace.period.horizon} (${workspace.period.title} · ${workspace.period.startDateStr} to ${workspace.period.endDateStr})`,
    ]

    if (workspace.moodSummary.averageMood !== null) {
      contextLines.push(
        `Average daily energy/mood: ${workspace.moodSummary.averageMood}/5 across ${workspace.moodSummary.count} days`,
      )
    }

    const draftHeadline =
      typeof payload.draftHeadline === "string"
        ? payload.draftHeadline.trim()
        : (workspace.entry?.headline ?? "")
    const draftBody =
      typeof payload.draftBody === "string"
        ? payload.draftBody.trim()
        : (workspace.entry?.body ?? "")
    if (draftHeadline || draftBody) {
      contextLines.push(
        "",
        "Current draft:",
        draftHeadline ? `Headline: ${draftHeadline}` : "",
        draftBody.slice(0, 2000),
      )
    }

    if (workspace.childEntries.length > 0) {
      contextLines.push(
        "",
        "Child period highlights:",
        ...workspace.childEntries.slice(0, 14).map((c) => {
          const moodPart = c.mood ? ` [mood ${c.mood}/5]` : ""
          const hl = c.headline || c.body.slice(0, 120).replace(/\s+/g, " ")
          return `- ${c.periodKey}${moodPart}: ${hl}`
        }),
      )
    }

    if (workspace.relationshipsSummary.peopleMet.length > 0) {
      contextLines.push(
        "",
        `People met (${workspace.relationshipsSummary.peopleMet.length}): ${workspace.relationshipsSummary.peopleMet.map((p) => p.name).join(", ")}`,
      )
    }
    if (workspace.relationshipsSummary.mrs.length > 0) {
      contextLines.push(
        "Appointments (MRs): " +
          workspace.relationshipsSummary.mrs
            .slice(0, 8)
            .map((mr) => `${mr.dateStr} ${mr.title} (${mr.mrStatus})`)
            .join("; "),
      )
    }
    if (workspace.notesSummary.completedTasks.length > 0) {
      contextLines.push(
        "",
        "Completed tasks:",
        ...workspace.notesSummary.completedTasks.slice(0, 10).map((t) => `- ${t.preview}`),
      )
    }

    if (workspace.activeGoals.length > 0) {
      contextLines.push(
        "",
        "Active goals in this period:",
        ...workspace.activeGoals
          .slice(0, 10)
          .map(
            (g) =>
              `- ^${g.slugKey} [${g.status}] ${g.title}: ${g.currentValue}/${g.targetValue} ${g.unit}${g.rhythmTarget ? ` (${g.rhythmTarget})` : ""}`,
          ),
      )
    }

    const previousSibling = recent
      .filter((r) => r.periodKey !== workspace.period.periodKey)
      .slice(0, 2)
    if (previousSibling.length > 0) {
      contextLines.push(
        "",
        "Previous entries of same horizon:",
        ...previousSibling.map((r) => `- ${r.periodKey}: ${r.headline || r.body.slice(0, 140)}`),
      )
    }

    const rawResponse = await callAiChat({
      systemPrompt: [
        "You are a calm, perceptive personal reflection coach.",
        "NEVER ghostwrite the user's diary or reflection.",
        "Instead, analyze the factual evidence from their period and return strict JSON:",
        '{ "patterns": ["2 to 3 crisp, grounded observations"], "questions": ["3 sharp, specific, open-ended reflection questions"] }',
        "Match the user's language (English or Vietnamese) if clearly visible in their notes/draft; otherwise default to concise English.",
      ].join("\n"),
      userPrompt: contextLines.filter(Boolean).join("\n"),
      temperature: 0.4,
      jsonMode: true,
    })

    const parsed = extractJsonFromResponse<{ patterns?: unknown; questions?: unknown }>(rawResponse)
    const patterns = Array.isArray(parsed.patterns)
      ? parsed.patterns
          .filter((x): x is string => typeof x === "string" && x.trim().length > 0)
          .map((x) => x.trim())
          .slice(0, 4)
      : []
    const questions = Array.isArray(parsed.questions)
      ? parsed.questions
          .filter((x): x is string => typeof x === "string" && x.trim().length > 0)
          .map((x) => x.trim())
          .slice(0, 4)
      : []

    return jsonData({ ok: true, patterns, questions })
  } catch (err: unknown) {
    if (err instanceof AiConsentError) return aiErrorResponse(err)
    console.error("[POST /api/notes/journal/coach] failed:", err)
    if (err instanceof SyntaxError) return jsonError("Invalid JSON body.", { status: 400 })
    const isValidation = err instanceof Error && err.message.startsWith("Invalid journal period")
    return jsonError(isValidation ? err.message : "Failed to generate reflection questions.", {
      status: isValidation ? 400 : 500,
    })
  }
}
