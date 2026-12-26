import { describe, expect, test } from "bun:test"
import {
  computePersonWarmth,
  filterPeopleByContext,
  formatBirthdayLabel,
  getInitials,
  inferLegacyCategoryFromTags,
  isPersonGender,
  legacyCategoryToTag,
  normalizeAssetTags,
  PERSON_GENDER_META,
  PERSON_GENDERS,
  type PersonSummaryDto,
  type ScheduleItemDto,
} from "./peopleHelpers"
import { buildMrInviteText, buildScheduleIcs, projectScheduleOccurrences } from "./scheduleResolver"

function makePerson(overrides: Partial<PersonSummaryDto> = {}): PersonSummaryDto {
  return {
    id: overrides.id ?? "p-1",
    name: overrides.name ?? "Lan Nguyen",
    nickname: overrides.nickname ?? null,
    salutation: overrides.salutation ?? null,
    gender: overrides.gender ?? null,
    isPinned: overrides.isPinned ?? false,
    avatarUrl: overrides.avatarUrl ?? null,
    avatarMediaAssetId: overrides.avatarMediaAssetId ?? null,
    circle: overrides.circle ?? "close",
    cadenceDays: overrides.cadenceDays ?? 30,
    role: overrides.role ?? "Product Designer",
    organization: overrides.organization ?? "Figma",
    location: overrides.location ?? "Saigon",
    memoryCue: overrides.memoryCue ?? "Round glasses, shoots film photography, has a corgi",
    howWeMet: overrides.howWeMet ?? "Saigon tech meetup at Highlands",
    introducedByPersonId: overrides.introducedByPersonId ?? null,
    tags: overrides.tags ?? ["design", "saigon-meetup"],
    quickFacts: overrides.quickFacts ?? [{ label: "Coffee", value: "Oat latte" }],
    birthdayMonth: overrides.birthdayMonth ?? null,
    birthdayDay: overrides.birthdayDay ?? null,
    birthdayYear: overrides.birthdayYear ?? null,
    birthdayIsLunar: overrides.birthdayIsLunar ?? false,
    notes: overrides.notes ?? "",
    lastContactedAt: overrides.lastContactedAt ?? "2026-12-05T04:00:00Z",
    isArchived: overrides.isArchived ?? false,
    createdAt: overrides.createdAt ?? "2026-11-01T00:00:00Z",
    updatedAt: overrides.updatedAt ?? "2026-12-05T04:00:00Z",
  }
}

function makeScheduleItem(overrides: Partial<ScheduleItemDto> = {}): ScheduleItemDto {
  return {
    id: overrides.id ?? "s-1",
    kind: overrides.kind ?? "mr",
    title: overrides.title ?? "Coffee catch-up",
    mrStatus: overrides.mrStatus ?? "confirmed",
    dateStr: overrides.dateStr ?? "2026-12-15",
    endDateStr: overrides.endDateStr ?? null,
    startTime: overrides.startTime !== undefined ? overrides.startTime : "14:00",
    endTime: overrides.endTime !== undefined ? overrides.endTime : "15:00",
    recurrence: overrides.recurrence ?? "none",
    lunarMonth: overrides.lunarMonth ?? null,
    lunarDay: overrides.lunarDay ?? null,
    originYear: overrides.originYear ?? null,
    location: overrides.location ?? "Highlands Coffee, District 1",
    agenda: overrides.agenda ?? "Discuss design systems & Q1 plans",
    outcome: overrides.outcome ?? "",
    outcomeMemoId: overrides.outcomeMemoId ?? null,
    reminderDays: overrides.reminderDays ?? [7, 1, 0],
    color: overrides.color ?? null,
    attendees: overrides.attendees ?? [
      { id: "p-1", name: "Lan Nguyen", nickname: null, avatarUrl: null },
    ],
    createdAt: overrides.createdAt ?? "2026-12-10T00:00:00Z",
    updatedAt: overrides.updatedAt ?? "2026-12-10T00:00:00Z",
  }
}

describe("peopleHelpers", () => {
  test("context search matches visual cues, introducer name, quick facts, tags, and Vietnamese diacritics", () => {
    const minh = makePerson({
      id: "p-minh",
      name: "Minh Trần",
      nickname: "Anh Minh",
      memoryCue: "Rust backend engineer",
      howWeMet: "Da Nang conference",
      tags: ["rust"],
      quickFacts: [],
    })
    const lan = makePerson({
      id: "p-lan",
      name: "Lan Nguyễn",
      introducedByPersonId: "p-minh",
    })
    const all = [minh, lan]

    expect(filterPeopleByContext(all, "round glasses").map((p) => p.id)).toEqual(["p-lan"])
    expect(filterPeopleByContext(all, "oat latte").map((p) => p.id)).toEqual(["p-lan"])
    expect(filterPeopleByContext(all, "minh film").map((p) => p.id)).toEqual(["p-lan"])
    expect(filterPeopleByContext(all, "#rust").map((p) => p.id)).toEqual(["p-minh"])
    expect(filterPeopleByContext(all, "minh tran").map((p) => p.id)).toEqual(["p-minh", "p-lan"])
    expect(filterPeopleByContext(all, "lan nguyen").map((p) => p.id)).toEqual(["p-lan"])
  })

  test("normalizeAssetTags deduplicates case-insensitively, trims, and supports custom tags", () => {
    expect(
      normalizeAssetTags(["  Photo ", "#contract", "photo", "ID / Card", "passport   copy", ""]),
    ).toEqual(["Photo", "contract", "ID / Card", "passport copy"])
    expect(normalizeAssetTags("Invoice, #VIP, invoice, Tax 2026")).toEqual([
      "Invoice",
      "VIP",
      "Tax 2026",
    ])
    expect(legacyCategoryToTag("id_card")).toBe("ID / Card")
    expect(inferLegacyCategoryFromTags(["Tax 2026", "Contract"], "application/pdf")).toBe(
      "contract",
    )
    expect(inferLegacyCategoryFromTags(["Passport"], "image/jpeg")).toBe("photo")
  })

  test("computePersonWarmth transitions cleanly between fresh, due_soon, drifting, and untracked", () => {
    expect(
      computePersonWarmth(
        { lastContactedAt: "2026-12-05T04:00:00Z", cadenceDays: 30 },
        "2026-12-10",
      ),
    ).toEqual({
      daysSinceContact: 5,
      status: "fresh",
      label: "Met 5d ago",
    })

    expect(
      computePersonWarmth(
        { lastContactedAt: "2026-11-14T04:00:00Z", cadenceDays: 30 },
        "2026-12-10",
      ),
    ).toEqual({
      daysSinceContact: 26,
      status: "due_soon",
      label: "Due soon · 26d ago",
    })

    expect(
      computePersonWarmth(
        { lastContactedAt: "2026-10-01T04:00:00Z", cadenceDays: 30 },
        "2026-12-10",
      ),
    ).toEqual({
      daysSinceContact: 70,
      status: "drifting",
      label: "Catch up · 70d ago",
    })

    expect(computePersonWarmth({ lastContactedAt: null, cadenceDays: null }, "2026-12-10")).toEqual(
      {
        daysSinceContact: null,
        status: "untracked",
        label: "No contact logged",
      },
    )
  })

  test("getInitials and formatBirthdayLabel handle solar and lunar birthdays", () => {
    expect(getInitials("Lan Nguyen")).toBe("LN")
    expect(getInitials("Minh")).toBe("MI")
    expect(
      formatBirthdayLabel({
        birthdayMonth: 10,
        birthdayDay: 12,
        birthdayYear: 1995,
        birthdayIsLunar: false,
      }),
    ).toBe("12/10/1995")
    expect(
      formatBirthdayLabel({
        birthdayMonth: 7,
        birthdayDay: 15,
        birthdayYear: null,
        birthdayIsLunar: true,
      }),
    ).toBe("15/07 ÂL")
  })
})

describe("scheduleResolver", () => {
  test("projects timed MRs, skips cancelled MRs by default, and projects Solar & Lunar birthdays", () => {
    const solarBdayPerson = makePerson({
      id: "p-solar",
      name: "Minh Tran",
      birthdayMonth: 12,
      birthdayDay: 12,
      birthdayYear: 1994,
      birthdayIsLunar: false,
    })
    // Lunar 15/11 Bính Ngọ falls on 2026-12-23
    const lunarBdayPerson = makePerson({
      id: "p-lunar",
      name: "Bà Nội",
      birthdayMonth: 11,
      birthdayDay: 15,
      birthdayYear: 1950,
      birthdayIsLunar: true,
    })
    const activeMr = makeScheduleItem({
      id: "mr-active",
      dateStr: "2026-12-15",
      startTime: "14:00",
    })
    const cancelledMr = makeScheduleItem({
      id: "mr-cancelled",
      dateStr: "2026-12-16",
      mrStatus: "cancelled",
    })

    const occurrences = projectScheduleOccurrences({
      items: [activeMr, cancelledMr],
      people: [solarBdayPerson, lunarBdayPerson],
      startDateStr: "2026-12-01",
      endDateStr: "2026-12-31",
    })

    expect(occurrences.map((o) => o.occurrenceKey)).toEqual([
      "birthday:p-solar:2026-12-12",
      "mr:mr-active:2026-12-15",
      "birthday:p-lunar:2026-12-23",
    ])
    expect(occurrences[0]?.yearsCount).toBe(32)
    expect(occurrences[2]?.yearsCount).toBe(76)
    expect(occurrences[2]?.lunarBadge).toBe("15/11 ÂL")
  })

  test("projects yearly_lunar with 30 -> 29 tháng thiếu fallback and monthly_lunar Rằm reminders", () => {
    // Lunar 30/12 of lunar year 2025 (Ất Tỵ) is a 29-day Chạp month ending on 2026-02-16 (day before Tết 2026-02-17)
    const tatNien = makeScheduleItem({
      id: "ev-tatnien",
      kind: "event",
      title: "Tất Niên Gia Đình",
      dateStr: "2026-02-16",
      startTime: null,
      endTime: null,
      recurrence: "yearly_lunar",
      lunarMonth: 12,
      lunarDay: 30,
      originYear: 2020,
      attendees: [],
    })

    const ramReminder = makeScheduleItem({
      id: "ev-ram",
      kind: "event",
      title: "Thắp hương ngày Rằm",
      dateStr: "2026-01-01",
      startTime: null,
      endTime: null,
      recurrence: "monthly_lunar",
      lunarDay: 15,
      attendees: [],
    })

    const febOcc = projectScheduleOccurrences({
      items: [tatNien],
      people: [],
      startDateStr: "2026-02-01",
      endDateStr: "2026-02-28",
    })
    expect(febOcc).toHaveLength(1)
    expect(febOcc[0]?.occurrenceDateStr).toBe("2026-02-16")
    expect(febOcc[0]?.lunarBadge).toBe("29/12 ÂL (thay 30)")

    const decRam = projectScheduleOccurrences({
      items: [ramReminder],
      people: [],
      startDateStr: "2026-12-01",
      endDateStr: "2026-12-31",
    })
    expect(decRam).toHaveLength(1)
    expect(decRam[0]?.occurrenceDateStr).toBe("2026-12-23")
    expect(decRam[0]?.lunarBadge).toBe("15/11 ÂL")
    expect(febOcc[0]?.isAllDay).toBe(true)
    expect(decRam[0]?.isAllDay).toBe(true)
  })

  test("treats missing start time as all-day and keeps timed MRs on the clock", () => {
    const allDayMr = makeScheduleItem({
      id: "mr-all-day",
      title: "Offsite workshop",
      dateStr: "2026-12-18",
      startTime: null,
      endTime: null,
    })
    const timedMr = makeScheduleItem({
      id: "mr-timed",
      dateStr: "2026-12-18",
      startTime: "14:00",
      endTime: "15:00",
    })
    const multiDayEvent = makeScheduleItem({
      id: "ev-trip",
      kind: "event",
      title: "Da Nang Trip",
      dateStr: "2026-12-20",
      endDateStr: "2026-12-22",
      startTime: null,
      endTime: null,
      attendees: [],
    })

    const occurrences = projectScheduleOccurrences({
      items: [allDayMr, timedMr, multiDayEvent],
      people: [],
      startDateStr: "2026-12-18",
      endDateStr: "2026-12-22",
    })

    expect(occurrences.map((o) => [o.occurrenceKey, o.isAllDay, o.startTime])).toEqual([
      ["mr:mr-all-day:2026-12-18", true, null],
      ["mr:mr-timed:2026-12-18", false, "14:00"],
      ["event:ev-trip:2026-12-20", true, null],
      ["event:ev-trip:2026-12-21", true, null],
      ["event:ev-trip:2026-12-22", true, null],
    ])
    expect(
      occurrences
        .filter((o) => o.scheduleItemId === "ev-trip")
        .map((o) => [o.spanStartDateStr, o.spanEndDateStr]),
    ).toEqual([
      ["2026-12-20", "2026-12-22"],
      ["2026-12-20", "2026-12-22"],
      ["2026-12-20", "2026-12-22"],
    ])
  })

  test("generates clean copyable MR invite text and valid RFC 5545 .ics", () => {
    const mr = makeScheduleItem({
      title: "Architecture Sync, Q1; Review",
      dateStr: "2026-12-15",
      startTime: "09:30",
      endTime: "10:30",
      location: "Meet, Room A",
      agenda: "Line 1\nLine 2",
    })

    const invite = buildMrInviteText(mr)
    expect(invite).toContain("Meeting: Architecture Sync, Q1; Review")
    expect(invite).toContain("09:30–10:30 (UTC+7)")
    expect(invite).toContain("Lan Nguyen")
    expect(invite).toContain("Meet, Room A")

    const ics = buildScheduleIcs(mr)
    expect(ics).toContain("BEGIN:VCALENDAR\r\n")
    expect(ics).toContain("DTSTART;TZID=Asia/Ho_Chi_Minh:20261215T093000\r\n")
    expect(ics).toContain("DTEND;TZID=Asia/Ho_Chi_Minh:20261215T103000\r\n")
    expect(ics).toContain("SUMMARY:Architecture Sync\\, Q1\\; Review\r\n")
    expect(ics).toContain("DESCRIPTION:Attendees: Lan Nguyen\\n\\nLine 1\\nLine 2\r\n")
    expect(ics).toContain("END:VCALENDAR\r\n")
  })

  test("rolls DTEND to next day for cross-midnight MRs and folds long .ics lines at <= 75 UTF-8 octets", () => {
    const lateNight = makeScheduleItem({
      title: "Late Call with US Team",
      dateStr: "2026-12-31",
      startTime: "23:30",
      endTime: null,
      agenda:
        "Thảo luận rất chi tiết về kế hoạch phát triển sản phẩm quý 1 năm sau và các cột mốc quan trọng cùng toàn bộ đội ngũ kỹ thuật.",
    })
    const lateIcs = buildScheduleIcs(lateNight)
    expect(lateIcs).toContain("DTSTART;TZID=Asia/Ho_Chi_Minh:20261231T233000\r\n")
    expect(lateIcs).toContain("DTEND;TZID=Asia/Ho_Chi_Minh:20270101T003000\r\n")

    const explicitCrossMidnight = makeScheduleItem({
      title: "New Year Countdown",
      dateStr: "2026-12-31",
      startTime: "23:00",
      endTime: "00:30",
    })
    const crossIcs = buildScheduleIcs(explicitCrossMidnight)
    expect(crossIcs).toContain("DTSTART;TZID=Asia/Ho_Chi_Minh:20261231T230000\r\n")
    expect(crossIcs).toContain("DTEND;TZID=Asia/Ho_Chi_Minh:20270101T003000\r\n")

    const encoder = new TextEncoder()
    for (const rawLine of lateIcs.split("\r\n")) {
      expect(encoder.encode(rawLine).length).toBeLessThanOrEqual(75)
    }
  })

  test("exports all-day MRs and multi-day events as DATE values", () => {
    const allDayMr = makeScheduleItem({
      title: "Offsite workshop",
      dateStr: "2026-12-18",
      startTime: null,
      endTime: null,
    })
    const invite = buildMrInviteText(allDayMr)
    expect(invite).toContain("All day / TBD")

    const allDayIcs = buildScheduleIcs(allDayMr)
    expect(allDayIcs).toContain("DTSTART;VALUE=DATE:20261218\r\n")
    expect(allDayIcs).toContain("DTEND;VALUE=DATE:20261219\r\n")

    const trip = makeScheduleItem({
      kind: "event",
      title: "Da Nang Trip",
      dateStr: "2026-12-20",
      endDateStr: "2026-12-22",
      startTime: null,
      endTime: null,
      attendees: [],
    })
    const tripIcs = buildScheduleIcs(trip)
    expect(tripIcs).toContain("DTSTART;VALUE=DATE:20261220\r\n")
    expect(tripIcs).toContain("DTEND;VALUE=DATE:20261223\r\n")
  })
})

describe("isPersonGender", () => {
  test("accepts valid gender values and rejects unknown values", () => {
    for (const gender of PERSON_GENDERS) {
      expect(isPersonGender(gender)).toBe(true)
      expect(PERSON_GENDER_META[gender].label.length).toBeGreaterThan(0)
      expect(PERSON_GENDER_META[gender].symbol.length).toBeGreaterThan(0)
    }
    expect(isPersonGender("")).toBe(false)
    expect(isPersonGender("unknown")).toBe(false)
    expect(isPersonGender(null)).toBe(false)
    expect(isPersonGender(undefined)).toBe(false)
  })

  test("formatBirthdayLabel appends age when birthdayYear and todayDateStr are given", () => {
    expect(
      formatBirthdayLabel(
        { birthdayMonth: 5, birthdayDay: 12, birthdayYear: 1995, birthdayIsLunar: false },
        "2026-12-26",
      ),
    ).toBe("12/05/1995 (31)")
    expect(
      formatBirthdayLabel(
        { birthdayMonth: 12, birthdayDay: 30, birthdayYear: 1995, birthdayIsLunar: false },
        "2026-12-26",
      ),
    ).toBe("30/12/1995 (30)")
    expect(
      formatBirthdayLabel(
        { birthdayMonth: 8, birthdayDay: 15, birthdayYear: 1990, birthdayIsLunar: true },
        "2026-12-26",
      ),
    ).toBe("15/08/1990 ÂL (36)")
  })
})
