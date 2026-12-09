import { db } from "@anh-pw/db"
import { sitePages } from "@anh-pw/db/schema"
import { and, eq } from "drizzle-orm"
import type { Locale } from "../i18n/locale"
import { LOCALES } from "../i18n/locale"
import { defaultSitePageFields } from "../sitePages/defaults"

export const SITE_PAGE_KEYS = ["about", "now", "features", "legal", "affiliate"] as const

export type SitePageKey = (typeof SITE_PAGE_KEYS)[number]

export interface SitePage {
  pageKey: SitePageKey
  locale: Locale
  eyebrow: string | null
  title: string
  lede: string | null
  body: string
  updatedAt: Date
}

export function isSitePageKey(value: string | null | undefined): value is SitePageKey {
  return value != null && (SITE_PAGE_KEYS as readonly string[]).includes(value)
}

function toSitePage(row: {
  pageKey: string
  locale: string
  eyebrow: string | null
  title: string
  lede: string | null
  body: string
  updatedAt: Date
}): SitePage {
  return {
    pageKey: row.pageKey as SitePageKey,
    locale: row.locale as Locale,
    eyebrow: row.eyebrow,
    title: row.title,
    lede: row.lede,
    body: row.body,
    updatedAt: row.updatedAt,
  }
}

export async function getSitePage(pageKey: SitePageKey, locale: Locale): Promise<SitePage | null> {
  const rows = await db
    .select()
    .from(sitePages)
    .where(and(eq(sitePages.pageKey, pageKey), eq(sitePages.locale, locale)))
    .limit(1)

  const row = rows[0]
  return row ? toSitePage(row) : null
}

/** DB row if present; otherwise i18n defaults (updatedAt = epoch sentinel). */
export async function resolveSitePage(pageKey: SitePageKey, locale: Locale): Promise<SitePage> {
  const existing = await getSitePage(pageKey, locale)
  if (existing) return existing

  const defaults = defaultSitePageFields(pageKey, locale)
  return {
    pageKey,
    locale,
    ...defaults,
    updatedAt: new Date(0),
  }
}

export async function listSitePages(pageKey?: SitePageKey): Promise<SitePage[]> {
  const rows = pageKey
    ? await db.select().from(sitePages).where(eq(sitePages.pageKey, pageKey))
    : await db.select().from(sitePages)

  return rows.map(toSitePage)
}

export async function listSitePageSummaries(): Promise<
  Array<{
    pageKey: SitePageKey
    locales: Locale[]
    titleByLocale: Partial<Record<Locale, string>>
    updatedAt: Date | null
  }>
> {
  const rows = await listSitePages()
  return SITE_PAGE_KEYS.map((pageKey) => {
    const forKey = rows.filter((r) => r.pageKey === pageKey)
    const titleByLocale: Partial<Record<Locale, string>> = {}
    let updatedAt: Date | null = null
    for (const row of forKey) {
      titleByLocale[row.locale] = row.title
      if (!updatedAt || row.updatedAt > updatedAt) updatedAt = row.updatedAt
    }
    return {
      pageKey,
      locales: LOCALES.filter((locale) => forKey.some((r) => r.locale === locale)),
      titleByLocale,
      updatedAt,
    }
  })
}

export async function upsertSitePage(
  pageKey: SitePageKey,
  locale: Locale,
  fields: {
    eyebrow?: string | null
    title?: string
    lede?: string | null
    body?: string
  },
): Promise<SitePage> {
  const current = await resolveSitePage(pageKey, locale)
  const next = {
    eyebrow: fields.eyebrow !== undefined ? fields.eyebrow : current.eyebrow,
    title: fields.title !== undefined ? fields.title : current.title,
    lede: fields.lede !== undefined ? fields.lede : current.lede,
    body: fields.body !== undefined ? fields.body : current.body,
  }

  const now = new Date()
  await db
    .insert(sitePages)
    .values({
      pageKey,
      locale,
      eyebrow: next.eyebrow,
      title: next.title,
      lede: next.lede,
      body: next.body,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: [sitePages.pageKey, sitePages.locale],
      set: {
        eyebrow: next.eyebrow,
        title: next.title,
        lede: next.lede,
        body: next.body,
        updatedAt: now,
      },
    })

  return {
    pageKey,
    locale,
    eyebrow: next.eyebrow,
    title: next.title,
    lede: next.lede,
    body: next.body,
    updatedAt: now,
  }
}
