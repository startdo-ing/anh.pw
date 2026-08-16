import { db } from "@anh-pw/db"
import { siteSettings } from "@anh-pw/db/schema"
import { eq } from "drizzle-orm"
import { type AnalyticsTag, parseGoogleAnalyticsInput } from "../analytics"

export const GOOGLE_ANALYTICS_ID_KEY = "google_analytics_id"

export async function getSetting(key: string): Promise<string> {
  const rows = await db.select().from(siteSettings).where(eq(siteSettings.key, key)).limit(1)
  return rows[0]?.value ?? ""
}

export async function setSetting(key: string, value: string): Promise<void> {
  const now = new Date()
  await db
    .insert(siteSettings)
    .values({ key, value, updatedAt: now })
    .onConflictDoUpdate({
      target: siteSettings.key,
      set: { value, updatedAt: now },
    })
}

export async function getGoogleAnalyticsTag(): Promise<AnalyticsTag | null> {
  const stored = await getSetting(GOOGLE_ANALYTICS_ID_KEY)
  const parsed = parseGoogleAnalyticsInput(stored)
  return parsed.ok ? parsed.tag : null
}

export async function setGoogleAnalyticsInput(
  raw: string,
): Promise<{ ok: true; tag: AnalyticsTag | null } | { ok: false; error: string }> {
  const parsed = parseGoogleAnalyticsInput(raw)
  if (!parsed.ok) return parsed

  await setSetting(GOOGLE_ANALYTICS_ID_KEY, parsed.tag?.id ?? "")
  return { ok: true, tag: parsed.tag }
}
