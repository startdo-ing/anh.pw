import { describe, expect, it } from "bun:test"
import {
  approveAllNotice,
  COMMENT_BULK_MAX,
  commentBulkNotice,
  commentsReturnPath,
  parseApproveAllCutoff,
  parseCommentBulkRequest,
  parseCommentSelection,
} from "./commentBulk"

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`

describe("parseCommentBulkRequest", () => {
  it("accepts a known action with valid ids", () => {
    expect(parseCommentBulkRequest({ action: "approve", ids: [id(1), id(2)] })).toEqual({
      ok: true,
      action: "approve",
      ids: [id(1), id(2)],
    })
  })

  it("drops duplicates and normalises case", () => {
    const withLetters = "0000000a-0000-4000-8000-00000000000f"
    const parsed = parseCommentBulkRequest({
      action: "spam",
      ids: [withLetters, withLetters.toUpperCase(), withLetters],
    })
    expect(parsed).toEqual({ ok: true, action: "spam", ids: [withLetters] })
  })

  it("refuses unknown actions", () => {
    for (const action of ["", "reject", "DELETE", null, undefined, 3, "delete; drop table"]) {
      expect(parseCommentBulkRequest({ action, ids: [id(1)] }).ok).toBe(false)
    }
  })

  it("refuses an empty selection", () => {
    expect(parseCommentBulkRequest({ action: "delete", ids: [] }).ok).toBe(false)
  })

  it("refuses the whole request when any id is malformed", () => {
    for (const bad of ["", "1", "not-a-uuid", `${id(1)}'--`, ` ${id(1)}`, null, {}]) {
      expect(parseCommentBulkRequest({ action: "delete", ids: [id(1), bad] }).ok).toBe(false)
    }
  })

  it("refuses uploaded files posing as ids", () => {
    const file = new File(["x"], "ids.txt")
    expect(parseCommentBulkRequest({ action: "approve", ids: [file] }).ok).toBe(false)
  })

  it("caps the batch size", () => {
    const max = Array.from({ length: COMMENT_BULK_MAX }, (_, i) => id(i))
    expect(parseCommentBulkRequest({ action: "approve", ids: max }).ok).toBe(true)
    const over = parseCommentBulkRequest({ action: "approve", ids: [...max, id(COMMENT_BULK_MAX)] })
    expect(over.ok).toBe(false)
  })
})

describe("parseCommentSelection", () => {
  it("reads a comma-separated list and drops anything malformed", () => {
    expect(parseCommentSelection(`${id(1)},nope,${id(2)},,${id(1)}`)).toEqual([id(1), id(2)])
    expect(parseCommentSelection(null)).toEqual([])
    expect(parseCommentSelection("<script>")).toEqual([])
  })

  it("is capped like a bulk request", () => {
    const many = Array.from({ length: COMMENT_BULK_MAX + 20 }, (_, i) => id(i)).join(",")
    expect(parseCommentSelection(many)).toHaveLength(COMMENT_BULK_MAX)
  })
})

describe("commentsReturnPath", () => {
  const here = "https://anh.pw/api/dash/comments/bulk"

  it("returns to the list the request came from, without the selection", () => {
    expect(
      commentsReturnPath(`https://anh.pw/dash/comments?status=spam&sel=${id(1)}&page=2`, here),
    ).toBe("/dash/comments?status=spam&page=2")
    expect(commentsReturnPath(`https://anh.pw/dash/comments?sel=${id(1)}`, here)).toBe(
      "/dash/comments",
    )
  })

  it("never leaves the site or the comments list", () => {
    expect(commentsReturnPath("https://evil.example/dash/comments?status=spam", here)).toBe(
      "/dash/comments",
    )
    expect(commentsReturnPath("https://anh.pw.evil.example/dash/comments", here)).toBe(
      "/dash/comments",
    )
    expect(commentsReturnPath("https://anh.pw/dash/settings", here)).toBe("/dash/comments")
    expect(commentsReturnPath("https://anh.pw//evil.example", here)).toBe("/dash/comments")
    expect(commentsReturnPath("javascript:alert(1)", here)).toBe("/dash/comments")
    expect(commentsReturnPath("not a url", here)).toBe("/dash/comments")
    expect(commentsReturnPath(null, here)).toBe("/dash/comments")
  })
})

describe("parseApproveAllCutoff", () => {
  const now = new Date("2026-12-25T10:00:00Z")

  it("uses the time the page was rendered", () => {
    expect(parseApproveAllCutoff("2026-12-25T09:58:00.000Z", now).toISOString()).toBe(
      "2026-12-25T09:58:00.000Z",
    )
  })

  it("falls back to now for missing, malformed or future values", () => {
    for (const raw of [null, undefined, "", "soon", "2027-01-01T00:00:00Z", 12, {}]) {
      expect(parseApproveAllCutoff(raw, now)).toBe(now)
    }
  })
})

describe("notices", () => {
  it("names how many comments changed", () => {
    expect(commentBulkNotice("approve", 3, 3)).toBe("3 comments approved.")
    expect(commentBulkNotice("spam", 1, 1)).toBe("1 comment marked as spam.")
    expect(commentBulkNotice("delete", 2, 3)).toBe("2 comments deleted. 1 needed no change.")
  })

  it("says so when nothing changed", () => {
    expect(commentBulkNotice("approve", 0, 2)).toMatch(/already approved/)
    expect(commentBulkNotice("spam", 0, 2)).toMatch(/already marked as spam/)
    expect(commentBulkNotice("delete", 0, 2)).toMatch(/already gone/)
  })

  it("reports what approve-all left behind", () => {
    expect(approveAllNotice(0, 0)).toBe("Nothing was waiting for review.")
    expect(approveAllNotice(4, 0)).toBe("4 comments approved. Nothing is waiting for review.")
    expect(approveAllNotice(200, 1)).toBe(
      "200 comments approved. 1 more is still waiting for review.",
    )
    expect(approveAllNotice(1, 12)).toBe(
      "1 comment approved. 12 more are still waiting for review.",
    )
  })
})
