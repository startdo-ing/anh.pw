export type PosseChannel = "x" | "facebook" | "zalo" | "linkedin"

export type PosseChannels = {
  x?: boolean
  facebook?: boolean
  zalo?: boolean
  linkedin?: boolean
}

export type PosseResult = {
  channel: PosseChannel
  ok: boolean
  /** True when channel was not configured or dry-run skipped a live call */
  skipped?: boolean
  message: string
  externalId?: string
}

export type PosseItem = {
  title: string
  summary?: string | null
  slug: string
  externalUrl?: string | null
}

export type PosseChannelStatus = {
  channel: PosseChannel
  label: string
  configured: boolean
}

export const POSSE_CHANNEL_LABELS: Record<PosseChannel, string> = {
  x: "X (Twitter)",
  facebook: "Facebook",
  zalo: "Zalo OA",
  linkedin: "LinkedIn",
}

export const POSSE_CHANNELS: PosseChannel[] = ["x", "facebook", "zalo", "linkedin"]

export function formatPosseResults(results: PosseResult[]): string {
  if (results.length === 0) return ""
  const parts = results.map((r) => {
    const label = POSSE_CHANNEL_LABELS[r.channel]
    if (r.skipped) return `${label} skipped`
    return r.ok ? `${label} ok` : `${label} failed`
  })
  return `POSSE: ${parts.join(", ")}.`
}
