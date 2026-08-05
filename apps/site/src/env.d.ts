/// <reference types="astro/client" />

import type { Viewer } from "./lib/auth/permissions"
import type { SessionState } from "./lib/auth/constants"

declare namespace App {
  interface Locals {
    viewer?: Viewer
    session: SessionState
    readerAuth: {
      sub: string
      displayName: string
      avatarUrl?: string
    } | null
  }
}
