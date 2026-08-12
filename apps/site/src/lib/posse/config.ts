import {
  POSSE_CHANNEL_LABELS,
  POSSE_CHANNELS,
  type PosseChannel,
  type PosseChannelStatus,
} from "./types"

function env(name: string): string {
  return process.env[name]?.trim() ?? ""
}

export function isPosseDryRun(): boolean {
  const v = env("POSSE_DRY_RUN").toLowerCase()
  return v === "1" || v === "true" || v === "yes"
}

export function getAppUrl(): string {
  return (process.env.APP_URL ?? "").replace(/\/$/, "")
}

export type XConfig = {
  apiKey: string
  apiSecret: string
  accessToken: string
  accessTokenSecret: string
}

export type FacebookConfig = {
  pageId: string
  pageToken: string
}

export type ZaloConfig = {
  appId: string
  appSecret: string
  accessToken: string
  refreshToken: string
  coverUrl: string
}

export type LinkedInConfig = {
  accessToken: string
  authorUrn: string
}

export function getXConfig(): XConfig | null {
  const apiKey = env("POSSE_X_API_KEY")
  const apiSecret = env("POSSE_X_API_SECRET")
  const accessToken = env("POSSE_X_ACCESS_TOKEN")
  const accessTokenSecret = env("POSSE_X_ACCESS_TOKEN_SECRET")
  if (!apiKey || !apiSecret || !accessToken || !accessTokenSecret) return null
  return { apiKey, apiSecret, accessToken, accessTokenSecret }
}

export function getFacebookConfig(): FacebookConfig | null {
  const pageId = env("POSSE_FACEBOOK_PAGE_ID")
  const pageToken = env("POSSE_FACEBOOK_PAGE_TOKEN")
  if (!pageId || !pageToken) return null
  return { pageId, pageToken }
}

export function getZaloConfig(): ZaloConfig | null {
  const appId = env("POSSE_ZALO_APP_ID")
  const appSecret = env("POSSE_ZALO_APP_SECRET")
  const accessToken = env("POSSE_ZALO_ACCESS_TOKEN")
  const refreshToken = env("POSSE_ZALO_REFRESH_TOKEN")
  if (!appId || !appSecret || !accessToken || !refreshToken) return null
  const coverUrl = env("POSSE_ZALO_COVER_URL") || `${getAppUrl()}/favicon.svg`
  return { appId, appSecret, accessToken, refreshToken, coverUrl }
}

export function getLinkedInConfig(): LinkedInConfig | null {
  const accessToken = env("POSSE_LINKEDIN_ACCESS_TOKEN")
  const authorUrn = env("POSSE_LINKEDIN_AUTHOR_URN")
  if (!accessToken || !authorUrn) return null
  return { accessToken, authorUrn }
}

export function isChannelConfigured(channel: PosseChannel): boolean {
  switch (channel) {
    case "x":
      return getXConfig() !== null
    case "facebook":
      return getFacebookConfig() !== null
    case "zalo":
      return getZaloConfig() !== null
    case "linkedin":
      return getLinkedInConfig() !== null
  }
}

export function getPosseStatus(): PosseChannelStatus[] {
  return POSSE_CHANNELS.map((channel) => ({
    channel,
    label: POSSE_CHANNEL_LABELS[channel],
    configured: isChannelConfigured(channel),
  }))
}
