import type { Viewer } from "../models/user"

export type AppPermission = "dash:view" | "content:manage" | "tags:manage" | "media:manage"

export const ROLE_PERMISSIONS = {
  admin: ["dash:view", "content:manage", "tags:manage", "media:manage"],
} as const satisfies Record<Viewer["role"], readonly AppPermission[]>

export function hasPermission(
  viewerOrRole: Pick<Viewer, "role"> | Viewer["role"],
  permission: AppPermission,
) {
  const role = typeof viewerOrRole === "string" ? viewerOrRole : viewerOrRole.role
  const permissions: readonly AppPermission[] = ROLE_PERMISSIONS[role]
  return permissions.includes(permission)
}
