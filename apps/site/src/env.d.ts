/// <reference types="astro/client" />

import type { SessionState } from "./lib/auth/constants"
import type { Viewer } from "./lib/auth/permissions"
import type { Locale } from "./lib/i18n"

interface ImportMetaEnv {
  readonly PUBLIC_APP_VERSION?: string
  readonly PUBLIC_APP_SHA?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}

declare global {
  namespace App {
    interface Locals {
      viewer?: Viewer
      session: SessionState
      readerAuth: {
        sub: string
        displayName: string
        avatarUrl?: string
      } | null
      locale: Locale
      isAdmin: boolean
    }
  }
}
