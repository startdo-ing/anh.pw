import { CACHE_NO_STORE } from "../lib/http/cacheControl"
import { getReleaseInfo } from "../lib/release"
import { ensureJobRunner } from "../lib/scheduler/jobs"

export const GET = () => {
  // A restart with no visitors must still start the job runner; the health probe does it.
  ensureJobRunner()
  const release = getReleaseInfo()
  return Response.json(
    {
      ok: true,
      version: release.version,
      sha: release.sha,
    },
    {
      status: 200,
      headers: {
        "Cache-Control": CACHE_NO_STORE,
      },
    },
  )
}
