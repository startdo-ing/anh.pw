import type { PersonSummaryDto } from "./peopleHelpers"

let cachedPeople: PersonSummaryDto[] | null = null
let inFlightRequest: Promise<PersonSummaryDto[]> | null = null

export async function loadCachedPeople(): Promise<PersonSummaryDto[]> {
  if (cachedPeople !== null) return cachedPeople
  if (inFlightRequest) return inFlightRequest

  inFlightRequest = (async () => {
    try {
      const res = await fetch("/api/notes/people")
      if (!res.ok) return []
      const data = (await res.json()) as {
        ok?: boolean
        people?: PersonSummaryDto[]
      }
      if (data.ok && Array.isArray(data.people)) {
        cachedPeople = data.people
        return cachedPeople
      }
      return []
    } catch {
      return []
    } finally {
      inFlightRequest = null
    }
  })()

  return inFlightRequest
}

export function invalidatePeopleCache(): void {
  cachedPeople = null
}
