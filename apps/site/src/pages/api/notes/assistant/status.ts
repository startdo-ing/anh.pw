import type { APIRoute } from "astro"
import { jsonData } from "../../../../lib/api/jsonResponse"
import { unauthorized } from "../../../../lib/api/ownerApi"
import { isAssistantConfigured } from "../../../../lib/assistant/config"
import { countMemories } from "../../../../lib/assistant/memory"
import { computeStarterCounts, EMPTY_STARTER_COUNTS } from "../../../../lib/assistant/starters"
import type { AssistantStatusDto } from "../../../../lib/assistant/types"
import { getNotesSettings } from "../../../../lib/notes/settings"

/**
 * What the assistant view needs before the first question: is a provider
 * configured, which switches are on, and the counts behind the starter
 * questions. Booleans and counts only; never a secret, never note text.
 */
export const GET: APIRoute = async ({ locals }) => {
  if (!locals.isAdmin) return unauthorized()
  const [settings, memoryCount, starters] = await Promise.all([
    getNotesSettings(),
    countMemories().catch(() => 0),
    computeStarterCounts().catch((error) => {
      console.error("[Assistant] starter counts failed:", error)
      return EMPTY_STARTER_COUNTS
    }),
  ])
  const status: AssistantStatusDto = {
    configured: isAssistantConfigured(),
    allowPrivate: settings.ai.allowPrivate,
    confirmWrites: settings.ai.confirmWrites,
    memoryEnabled: settings.ai.memoryEnabled,
    memoryCount,
    starters,
  }
  return jsonData({ ok: true, status })
}
