import type { APIRoute } from "astro"
import { handleListNoteSpaces, handleManageNoteSpaces } from "../../../../lib/agent/notesHandlers"

export const GET: APIRoute = async ({ request }) => handleListNoteSpaces(request)
export const POST: APIRoute = async ({ request, url }) => handleManageNoteSpaces(request, url)
