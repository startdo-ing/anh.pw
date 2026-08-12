import { getPosseStatus, isChannelConfigured, isPosseDryRun } from "./config"
import { checkFacebook, postToFacebook } from "./facebook"
import { checkLinkedIn, postToLinkedIn } from "./linkedin"
import { buildPostText, buildTestText } from "./text"
import {
  POSSE_CHANNEL_LABELS,
  type PosseChannel,
  type PosseChannels,
  type PosseItem,
  type PosseResult,
} from "./types"
import { checkX, postToX } from "./x"
import { checkZalo, postToZalo } from "./zalo"

export { getPosseStatus, isChannelConfigured, isPosseDryRun } from "./config"
export { formatPosseResults, POSSE_CHANNEL_LABELS, POSSE_CHANNELS } from "./types"
export type { PosseChannel, PosseChannels, PosseItem, PosseResult }

function selectedChannels(channels: PosseChannels): PosseChannel[] {
  const out: PosseChannel[] = []
  if (channels.x) out.push("x")
  if (channels.facebook) out.push("facebook")
  if (channels.zalo) out.push("zalo")
  if (channels.linkedin) out.push("linkedin")
  return out
}

async function postChannel(
  channel: PosseChannel,
  item: PosseItem,
  text: string,
): Promise<PosseResult> {
  switch (channel) {
    case "x":
      return postToX(text)
    case "facebook":
      return postToFacebook(text)
    case "zalo":
      return postToZalo(item, text)
    case "linkedin":
      return postToLinkedIn(text)
  }
}

/**
 * Syndicate a published content item to the selected POSSE channels.
 * Returns per-channel results (never throws).
 */
export async function crossPost(item: PosseItem, channels: PosseChannels): Promise<PosseResult[]> {
  const selected = selectedChannels(channels)
  if (selected.length === 0) return []

  const dryRun = isPosseDryRun()
  const text = buildPostText(item, 280)

  const tasks = selected.map(async (channel): Promise<PosseResult> => {
    if (!isChannelConfigured(channel)) {
      return {
        channel,
        ok: false,
        skipped: true,
        message: "Not configured",
      }
    }

    if (dryRun) {
      console.log(`[POSSE] dry-run ${channel}:`, text.slice(0, 80))
      return {
        channel,
        ok: true,
        skipped: true,
        message: "Dry-run — not posted",
      }
    }

    try {
      // X has a hard 280 limit; others use a longer body
      const body = channel === "x" ? buildPostText(item, 280) : buildPostText(item)
      return await postChannel(channel, item, body)
    } catch (err) {
      return {
        channel,
        ok: false,
        message: err instanceof Error ? err.message : "Unexpected error",
      }
    }
  })

  return Promise.all(tasks)
}

/** Lightweight credential check (no post). */
export async function verifyChannel(
  channel: PosseChannel,
  mode: "check" | "live" = "check",
): Promise<PosseResult> {
  if (!isChannelConfigured(channel)) {
    return { channel, ok: false, skipped: true, message: "Not configured" }
  }

  if (mode === "check") {
    switch (channel) {
      case "x":
        return checkX()
      case "facebook":
        return checkFacebook()
      case "zalo":
        return checkZalo()
      case "linkedin":
        return checkLinkedIn()
    }
  }

  // live test post
  if (isPosseDryRun()) {
    return {
      channel,
      ok: true,
      skipped: true,
      message: "Dry-run enabled — live test skipped",
    }
  }

  const label = POSSE_CHANNEL_LABELS[channel]
  const text = buildTestText(label)
  const item: PosseItem = {
    title: `POSSE test — ${label}`,
    summary: "Connectivity test from anh.pw dash",
    slug: "",
  }

  try {
    switch (channel) {
      case "x":
        return postToX(text.slice(0, 280))
      case "facebook":
        return postToFacebook(text)
      case "zalo":
        return postToZalo({ ...item, slug: "posse-test" }, text)
      case "linkedin":
        return postToLinkedIn(text)
    }
  } catch (err) {
    return {
      channel,
      ok: false,
      message: err instanceof Error ? err.message : "Unexpected error",
    }
  }
}

export async function verifyAll(mode: "check" | "live" = "check"): Promise<PosseResult[]> {
  const status = getPosseStatus()
  return Promise.all(status.map((s) => verifyChannel(s.channel, mode)))
}
