import type { ContentItem } from "../models/content"

type PosseChannels = {
  x?: boolean
  facebook?: boolean
  zalo?: boolean
  linkedin?: boolean
}

/**
 * POSSE cross-posting stubs.
 * Replace each TODO with the actual platform API calls.
 */
export async function crossPost(
  item: Pick<ContentItem, "title" | "summary" | "slug" | "externalUrl">,
  channels: PosseChannels,
): Promise<void> {
  const url = `${process.env.APP_URL ?? ""}/${item.slug}`
  const text = `${item.title}${item.summary ? `\n\n${item.summary}` : ""}\n\n${url}`

  const tasks: Promise<void>[] = []

  if (channels.x) {
    tasks.push(postToX(text))
  }
  if (channels.facebook) {
    tasks.push(postToFacebook(text))
  }
  if (channels.zalo) {
    tasks.push(postToZalo(text))
  }
  if (channels.linkedin) {
    tasks.push(postToLinkedIn(text))
  }

  await Promise.allSettled(tasks)
}

async function postToX(text: string): Promise<void> {
  // TODO: Implement X (Twitter) API v2 OAuth2 posting
  console.log("[POSSE] X (Twitter) — stub:", text.slice(0, 60))
}

async function postToFacebook(text: string): Promise<void> {
  // TODO: Implement Facebook Graph API page post
  console.log("[POSSE] Facebook — stub:", text.slice(0, 60))
}

async function postToZalo(text: string): Promise<void> {
  // TODO: Implement Zalo OA API post
  console.log("[POSSE] Zalo OA — stub:", text.slice(0, 60))
}

async function postToLinkedIn(text: string): Promise<void> {
  // TODO: Implement LinkedIn Share API
  console.log("[POSSE] LinkedIn — stub:", text.slice(0, 60))
}
