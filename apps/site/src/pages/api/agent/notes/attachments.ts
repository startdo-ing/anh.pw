import type { APIRoute } from "astro"
import { handleListNoteAttachments } from "../../../../lib/agent/notesHandlers"

export const GET: APIRoute = async ({ request, url }) => handleListNoteAttachments(request, url)
