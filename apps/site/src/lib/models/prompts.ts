import { db } from "@anh-pw/db"
import { aiPrompts } from "@anh-pw/db/schema"
import { eq } from "drizzle-orm"

export interface AiPromptItem {
  key: string
  name: string
  description: string | null
  prompt: string
  defaultPrompt: string
  updatedAt: Date
}

export async function listAiPrompts(): Promise<AiPromptItem[]> {
  const rows = await db.select().from(aiPrompts)
  return rows as AiPromptItem[]
}

export async function getAiPrompt(key: string): Promise<AiPromptItem | null> {
  const rows = await db.select().from(aiPrompts).where(eq(aiPrompts.key, key)).limit(1)
  return (rows[0] as AiPromptItem) ?? null
}

export async function updateAiPrompt(key: string, prompt: string): Promise<AiPromptItem | null> {
  const rows = await db
    .update(aiPrompts)
    .set({
      prompt,
      updatedAt: new Date(),
    })
    .where(eq(aiPrompts.key, key))
    .returning()

  return (rows[0] as AiPromptItem) ?? null
}

export async function restoreAiPromptDefault(key: string): Promise<AiPromptItem | null> {
  const existing = await getAiPrompt(key)
  if (!existing) return null

  const rows = await db
    .update(aiPrompts)
    .set({
      prompt: existing.defaultPrompt,
      updatedAt: new Date(),
    })
    .where(eq(aiPrompts.key, key))
    .returning()

  return (rows[0] as AiPromptItem) ?? null
}
