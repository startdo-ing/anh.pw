export type Viewer = {
  id: string
  keycloakSub: string
  email: string
  displayName: string | null
  role: "admin"
  isActive: boolean
}

export function hasPermission(viewer: Viewer, permission: string): boolean {
  if (!viewer.isActive) return false
  switch (permission) {
    case "dash:view":
    case "dash:write":
    case "content:create":
    case "content:edit":
    case "content:delete":
    case "content:publish":
    case "comments:moderate":
    case "media:upload":
      return viewer.role === "admin"
    default:
      return false
  }
}
