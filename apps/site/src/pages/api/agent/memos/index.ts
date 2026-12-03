import type { APIRoute } from "astro"
import { handleCreateNote, handleListNotes } from "../../../../lib/agent/notesHandlers"

export const GET: APIRoute = async ({ request, url }) => handleListNotes(request, url)
export const POST: APIRoute = async ({ request, url }) => handleCreateNote(request, url)
