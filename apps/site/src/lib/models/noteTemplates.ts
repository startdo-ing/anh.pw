import { db } from "@anh-pw/db"
import { noteTemplates } from "@anh-pw/db/schema"
import { asc, eq } from "drizzle-orm"
import {
  type NoteTemplate,
  type NoteTemplateInput,
  STARTER_TEMPLATE_RECIPES,
  sanitizeNoteTemplateInput,
  sanitizeTemplateProperties,
  sanitizeTemplateTags,
} from "../notes/templates"

function toDto(row: typeof noteTemplates.$inferSelect): NoteTemplate {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    properties: sanitizeTemplateProperties(row.properties),
    starterBody: row.starterBody,
    tags: sanitizeTemplateTags(row.tags),
  }
}

export async function listNoteTemplates(): Promise<NoteTemplate[]> {
  const rows = await db.select().from(noteTemplates).orderBy(asc(noteTemplates.name))
  return rows.map(toDto)
}

export async function getNoteTemplateById(id: string): Promise<NoteTemplate | null> {
  const [row] = await db.select().from(noteTemplates).where(eq(noteTemplates.id, id)).limit(1)
  return row ? toDto(row) : null
}

export async function getNoteTemplateByName(name: string): Promise<NoteTemplate | null> {
  const [row] = await db
    .select()
    .from(noteTemplates)
    .where(eq(noteTemplates.name, name.trim()))
    .limit(1)
  return row ? toDto(row) : null
}

export async function createNoteTemplate(input: NoteTemplateInput): Promise<NoteTemplate> {
  const clean = sanitizeNoteTemplateInput(input)
  const existing = await getNoteTemplateByName(clean.name)
  if (existing) throw new Error(`Template "${clean.name}" already exists.`)
  const [row] = await db
    .insert(noteTemplates)
    .values({
      name: clean.name,
      description: clean.description,
      properties: clean.properties,
      starterBody: clean.starterBody,
      tags: clean.tags,
    })
    .returning()
  return toDto(row)
}

export async function updateNoteTemplate(
  id: string,
  input: Partial<NoteTemplateInput>,
): Promise<NoteTemplate | null> {
  const current = await getNoteTemplateById(id)
  if (!current) return null
  const clean = sanitizeNoteTemplateInput({
    name: input.name ?? current.name,
    description: input.description ?? current.description,
    properties: input.properties ?? current.properties,
    starterBody: input.starterBody ?? current.starterBody,
    tags: input.tags ?? current.tags,
  })
  if (clean.name !== current.name) {
    const clash = await getNoteTemplateByName(clean.name)
    if (clash) throw new Error(`Template "${clean.name}" already exists.`)
  }
  const [row] = await db
    .update(noteTemplates)
    .set({
      name: clean.name,
      description: clean.description,
      properties: clean.properties,
      starterBody: clean.starterBody,
      tags: clean.tags,
      updatedAt: new Date(),
    })
    .where(eq(noteTemplates.id, id))
    .returning()
  return row ? toDto(row) : null
}

export async function deleteNoteTemplate(id: string): Promise<boolean> {
  const deleted = await db.delete(noteTemplates).where(eq(noteTemplates.id, id)).returning({
    id: noteTemplates.id,
  })
  return deleted.length > 0
}

export async function installStarterNoteTemplates(): Promise<NoteTemplate[]> {
  const installed: NoteTemplate[] = []
  for (const recipe of STARTER_TEMPLATE_RECIPES) {
    const existing = await getNoteTemplateByName(recipe.name)
    if (existing) {
      installed.push(existing)
      continue
    }
    installed.push(await createNoteTemplate(recipe))
  }
  return installed
}
