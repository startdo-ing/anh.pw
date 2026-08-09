import type { Locale } from "../i18n/locale"
import { MESSAGES, type MessageKey } from "../i18n/messages"
import type { SitePageKey } from "../models/sitePages"

export interface SitePageFields {
  eyebrow: string | null
  title: string
  lede: string | null
  body: string
}

function t(locale: Locale, key: MessageKey): string {
  return MESSAGES[locale][key]
}

function aboutBody(locale: Locale): string {
  const tagsLabel = t(locale, "nav.tags")
  return [
    `## ${t(locale, "about.whatLivesHere")}`,
    "",
    `${t(locale, "about.whatLivesHereBody1")}[${tagsLabel}](/tags)${t(locale, "about.whatLivesHereBody2")}`,
    "",
    `## ${t(locale, "about.wip")}`,
    "",
    t(locale, "about.wipBody"),
  ].join("\n")
}

function affiliateBody(locale: Locale): string {
  return [
    `## ${t(locale, "affiliate.what")}`,
    "",
    t(locale, "affiliate.whatBody"),
    "",
    `## ${t(locale, "affiliate.cost")}`,
    "",
    t(locale, "affiliate.costBody"),
    "",
    `## ${t(locale, "affiliate.independence")}`,
    "",
    t(locale, "affiliate.independenceBody"),
  ].join("\n")
}

function legalBody(locale: Locale): string {
  const affiliateLabel = t(locale, "nav.affiliate")
  const aboutLabel = t(locale, "nav.about")
  return [
    `## ${t(locale, "legal.site")}`,
    "",
    t(locale, "legal.siteBody"),
    "",
    `## ${t(locale, "legal.ownership")}`,
    "",
    t(locale, "legal.ownershipBody"),
    "",
    `## ${t(locale, "legal.comments")}`,
    "",
    t(locale, "legal.commentsBody"),
    "",
    `## ${t(locale, "legal.warranties")}`,
    "",
    t(locale, "legal.warrantiesBody"),
    "",
    `## ${t(locale, "legal.liability")}`,
    "",
    t(locale, "legal.liabilityBody"),
    "",
    `## ${t(locale, "legal.links")}`,
    "",
    `${t(locale, "legal.linksBody1")}[${affiliateLabel}](/affiliate)${t(locale, "legal.linksBody2")}`,
    "",
    `## ${t(locale, "legal.changes")}`,
    "",
    t(locale, "legal.changesBody"),
    "",
    `## ${t(locale, "legal.contact")}`,
    "",
    `${t(locale, "legal.contactBody1")}[${aboutLabel}](/about)${t(locale, "legal.contactBody2")}`,
  ].join("\n")
}

export function defaultSitePageFields(pageKey: SitePageKey, locale: Locale): SitePageFields {
  switch (pageKey) {
    case "about":
      return {
        eyebrow: t(locale, "about.eyebrow"),
        title: t(locale, "about.title"),
        lede: t(locale, "about.lede"),
        body: aboutBody(locale),
      }
    case "affiliate":
      return {
        eyebrow: t(locale, "affiliate.eyebrow"),
        title: t(locale, "affiliate.title"),
        lede: t(locale, "affiliate.lede"),
        body: affiliateBody(locale),
      }
    case "legal":
      return {
        eyebrow: t(locale, "legal.eyebrow"),
        title: t(locale, "legal.title"),
        lede: t(locale, "legal.lede"),
        body: legalBody(locale),
      }
  }
}

export function backLinkKey(pageKey: SitePageKey): MessageKey {
  switch (pageKey) {
    case "about":
      return "about.back"
    case "affiliate":
      return "affiliate.back"
    case "legal":
      return "legal.back"
  }
}
