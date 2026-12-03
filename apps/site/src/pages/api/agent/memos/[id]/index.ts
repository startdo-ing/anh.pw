import type { APIRoute } from "astro"
import {
  handleDeleteNote,
  handleGetNote,
  handleUpdateNote,
} from "../../../../../lib/agent/notesHandlers"

export const GET: APIRoute = async ({ params, request, url }) =>
  handleGetNote(params.id, request, url)

export const PATCH: APIRoute = async ({ params, request, url }) =>
  handleUpdateNote(params.id, request, url)

export const DELETE: APIRoute = async ({ params, request, url }) =>
  handleDeleteNote(params.id, request, url)
