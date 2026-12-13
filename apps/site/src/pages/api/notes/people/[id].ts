import type { APIRoute } from "astro"
import { jsonData, jsonError } from "../../../../lib/api/jsonResponse"
import {
  deletePerson,
  getPersonById,
  listPersonAssets,
  listPersonJournalMentions,
  listPersonRelatedMemos,
  listScheduleItemsForPerson,
  setPersonAvatarFromAsset,
  touchPersonLastContacted,
  type UpsertPersonInput,
  updatePerson,
} from "../../../../lib/models/relationships"

export const GET: APIRoute = async ({ params, locals }) => {
  if (!locals.isAdmin) {
    return jsonError("Unauthorized", { status: 401 })
  }

  try {
    const id = params.id ?? ""
    const person = await getPersonById(id)
    if (!person) {
      return jsonError("Person not found.", { status: 404 })
    }
    const [scheduleItems, assets, journalMentions] = await Promise.all([
      listScheduleItemsForPerson(person.id),
      listPersonAssets(person.id),
      listPersonJournalMentions(person.id),
    ])
    const relatedMemos = await listPersonRelatedMemos(person, scheduleItems)
    return jsonData({
      ok: true,
      person,
      scheduleItems,
      relatedMemos,
      assets,
      journalMentions,
    })
  } catch (err: unknown) {
    console.error("[GET /api/notes/people/[id]] failed:", err)
    return jsonError("Failed to load person details.", { status: 500 })
  }
}

export const PATCH: APIRoute = async ({ params, request, locals }) => {
  if (!locals.isAdmin) {
    return jsonError("Unauthorized", { status: 401 })
  }

  try {
    const id = params.id ?? ""
    const body = (await request.json()) as Partial<UpsertPersonInput> & {
      action?: string
      contactedAt?: string
      assetId?: string
    }

    if (body.action === "touch_contact") {
      const contactedAt = body.contactedAt ? new Date(body.contactedAt) : new Date()
      const person = await touchPersonLastContacted(
        id,
        Number.isNaN(contactedAt.getTime()) ? new Date() : contactedAt,
      )
      if (!person) return jsonError("Person not found.", { status: 404 })
      return jsonData({ ok: true, person })
    }

    if (body.action === "set_avatar_from_asset") {
      if (!body.assetId) return jsonError("assetId is required.", { status: 400 })
      const person = await setPersonAvatarFromAsset(id, body.assetId)
      if (!person) return jsonError("Person or asset not found.", { status: 404 })
      return jsonData({ ok: true, person })
    }

    const person = await updatePerson(id, body)
    if (!person) {
      return jsonError("Person not found.", { status: 404 })
    }
    return jsonData({ ok: true, person })
  } catch (err: unknown) {
    console.error("[PATCH /api/notes/people/[id]] failed:", err)
    if (err instanceof SyntaxError) return jsonError("Invalid JSON body.", { status: 400 })
    const msg = err instanceof Error ? err.message : "Failed to update person."
    return jsonError(msg, { status: 400 })
  }
}

export const DELETE: APIRoute = async ({ params, locals }) => {
  if (!locals.isAdmin) {
    return jsonError("Unauthorized", { status: 401 })
  }

  try {
    const id = params.id ?? ""
    const ok = await deletePerson(id)
    if (!ok) {
      return jsonError("Person not found.", { status: 404 })
    }
    return jsonData({ ok: true })
  } catch (err: unknown) {
    console.error("[DELETE /api/notes/people/[id]] failed:", err)
    return jsonError("Failed to delete person.", { status: 500 })
  }
}
