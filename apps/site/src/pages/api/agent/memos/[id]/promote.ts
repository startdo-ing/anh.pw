import type { APIRoute } from "astro"
import { handlePromoteNote } from "../../../../../lib/agent/notesHandlers"

export const POST: APIRoute = async ({ params, request }) => handlePromoteNote(params.id, request)
