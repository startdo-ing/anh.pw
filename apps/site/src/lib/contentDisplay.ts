/** Helpers for public content rendering */

import { replaceKnowledgeRefsForPlainText } from "./knowledge/refs"

const MD_IMAGE_RE = /!\[[^\]]*]\((?<url>[^)\s]+)(?:\s+"[^"]*")?\)/g

export function extractMarkdownImages(body: string): string[] {
  const urls: string[] = []
  for (const match of body.matchAll(MD_IMAGE_RE)) {
    const url = match.groups?.url?.trim()
    if (url) urls.push(url)
  }
  return urls
}

export function firstMarkdownImage(body: string): string | null {
  return extractMarkdownImages(body)[0] ?? null
}

/** Plain excerpt for article/post feed cards when summary is empty. */
export function getBodyExcerpt(
  body: string,
  maxChars = 220,
  resolvedTitles?: ReadonlyMap<string, string>,
): string {
  const plain = replaceKnowledgeRefsForPlainText(body, resolvedTitles)
    .replace(/:::link-details\[[^\]]*\][\s\S]*?:::/g, "")
    .replace(/^@\[(?:video|vietcotuong|embed)\]\([^)]+\)[ \t]*$/gim, "")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^>\s?/gm, "")
    .replace(/```[\s\S]*?```/g, "")
    .replace(/!\[[^\]]*]\([^)]+\)/g, "")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/\s+/g, " ")
    .trim()

  if (!plain) return ""
  if (plain.length <= maxChars) return plain
  return `${plain.slice(0, maxChars).trimEnd()}…`
}

export type VideoEmbed =
  | { kind: "youtube"; embedUrl: string; watchUrl: string }
  | { kind: "vimeo"; embedUrl: string; watchUrl: string }
  | { kind: "link"; watchUrl: string }

export function parseVideoEmbed(url: string): VideoEmbed {
  try {
    const u = new URL(url)
    const host = u.hostname.replace(/^www\./, "")

    if (host === "youtu.be") {
      const id = u.pathname.slice(1).split("/")[0]
      if (id) {
        return {
          kind: "youtube",
          embedUrl: `https://www.youtube.com/embed/${id}`,
          watchUrl: url,
        }
      }
    }

    if (host === "youtube.com" || host === "m.youtube.com") {
      const id = u.searchParams.get("v") || u.pathname.split("/embed/")[1]?.split("/")[0]
      if (id) {
        return {
          kind: "youtube",
          embedUrl: `https://www.youtube.com/embed/${id}`,
          watchUrl: url,
        }
      }
    }

    if (host === "vimeo.com") {
      const id = u.pathname.split("/").filter(Boolean)[0]
      if (id && /^\d+$/.test(id)) {
        return {
          kind: "vimeo",
          embedUrl: `https://player.vimeo.com/video/${id}`,
          watchUrl: url,
        }
      }
    }
  } catch {
    // fall through
  }

  return { kind: "link", watchUrl: url }
}
