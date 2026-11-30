import { describe, expect, it } from "bun:test"
import { hashPostPassword } from "../auth/postPassword"
import {
  claimDueScheduledContent,
  createContent,
  deleteContent,
  getContentById,
  getFeedPage,
  getPublishedBySlug,
  listAllContent,
  setContentStatus,
} from "./content"

describe("content visibility and preview", () => {
  it("supports public, unlisted, protected, scheduled, and draft statuses", async () => {
    const uniqueSuffix = Date.now()

    // 1. Create a public post
    const publicPost = await createContent({
      type: "post",
      title: `Public Post ${uniqueSuffix}`,
      slug: `public-post-${uniqueSuffix}`,
      body: "Public content body",
      status: "public",
    })

    // 2. Create an unlisted post
    const unlistedPost = await createContent({
      type: "post",
      title: `Unlisted Post ${uniqueSuffix}`,
      slug: `unlisted-post-${uniqueSuffix}`,
      body: "Unlisted content body",
      status: "unlisted",
    })

    // 3. Create a protected post with password
    const password = "post-secret-pw"
    const passwordHash = await hashPostPassword(password)
    const protectedPost = await createContent({
      type: "post",
      title: `Protected Post ${uniqueSuffix}`,
      slug: `protected-post-${uniqueSuffix}`,
      body: "Protected content body",
      status: "protected",
      passwordHash,
    })

    // 4. Create a draft post
    const draftPost = await createContent({
      type: "post",
      title: `Draft Post ${uniqueSuffix}`,
      slug: `draft-post-${uniqueSuffix}`,
      body: "Draft content body",
      status: "draft",
    })

    // 5. Create a scheduled post in the future
    const futureDate = new Date(Date.now() + 60 * 60 * 1000)
    const scheduledPost = await createContent({
      type: "post",
      title: `Scheduled Post ${uniqueSuffix}`,
      slug: `scheduled-post-${uniqueSuffix}`,
      body: "Scheduled content body",
      status: "scheduled",
      scheduledAt: futureDate,
    })

    try {
      // Feed page should ONLY show public posts, not unlisted, protected, scheduled, or draft
      const feed = await getFeedPage({})
      const feedIds = feed.items.map((i) => i.id)
      expect(feedIds).toContain(publicPost.id)
      expect(feedIds).not.toContain(unlistedPost.id)
      expect(feedIds).not.toContain(protectedPost.id)
      expect(feedIds).not.toContain(scheduledPost.id)
      expect(feedIds).not.toContain(draftPost.id)

      // getPublishedBySlug allows direct access for public, unlisted, and protected
      const fetchPublic = await getPublishedBySlug(publicPost.slug)
      expect(fetchPublic?.id).toBe(publicPost.id)

      const fetchUnlisted = await getPublishedBySlug(unlistedPost.slug)
      expect(fetchUnlisted?.id).toBe(unlistedPost.id)

      const fetchProtected = await getPublishedBySlug(protectedPost.slug)
      expect(fetchProtected?.id).toBe(protectedPost.id)
      expect(fetchProtected?.passwordHash).toBeTruthy()

      // getPublishedBySlug must NOT return drafts or future scheduled posts to the public
      const fetchDraft = await getPublishedBySlug(draftPost.slug)
      expect(fetchDraft).toBeNull()

      const fetchScheduled = await getPublishedBySlug(scheduledPost.slug)
      expect(fetchScheduled).toBeNull()

      // listAllContent filters properly
      const publicList = await listAllContent({ status: "public" })
      expect(publicList.some((i) => i.id === publicPost.id)).toBe(true)
      expect(publicList.some((i) => i.id === unlistedPost.id)).toBe(false)

      const unlistedList = await listAllContent({ status: "unlisted" })
      expect(unlistedList.some((i) => i.id === unlistedPost.id)).toBe(true)

      const protectedList = await listAllContent({ status: "protected" })
      expect(protectedList.some((i) => i.id === protectedPost.id)).toBe(true)

      const scheduledList = await listAllContent({ status: "scheduled" })
      expect(scheduledList.some((i) => i.id === scheduledPost.id)).toBe(true)

      const draftList = await listAllContent({ status: "draft" })
      expect(draftList.some((i) => i.id === draftPost.id)).toBe(true)

      // Claiming due posts at future time publishes the scheduled post atomically
      const claimedNow = await claimDueScheduledContent(new Date())
      expect(claimedNow.some((i) => i.id === scheduledPost.id)).toBe(false)

      const claimedFuture = await claimDueScheduledContent(new Date(futureDate.getTime() + 1000))
      expect(claimedFuture.some((i) => i.id === scheduledPost.id)).toBe(true)

      const publishedScheduled = await getContentById(scheduledPost.id)
      expect(publishedScheduled?.status).toBe("public")
      expect(publishedScheduled?.publishedAt).toBeTruthy()

      // Status change works
      await setContentStatus(unlistedPost.id, "public")
      const updatedUnlisted = await getContentById(unlistedPost.id)
      expect(updatedUnlisted?.status).toBe("public")
    } finally {
      // Cleanup
      await deleteContent(publicPost.id)
      await deleteContent(unlistedPost.id)
      await deleteContent(protectedPost.id)
      await deleteContent(scheduledPost.id)
      await deleteContent(draftPost.id)
    }
  })
})
