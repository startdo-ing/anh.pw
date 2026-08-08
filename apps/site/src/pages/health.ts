import { getReleaseInfo } from "../lib/release"

export const GET = () => {
  const release = getReleaseInfo()
  return Response.json(
    {
      ok: true,
      version: release.version,
      sha: release.sha,
    },
    { status: 200 },
  )
}
