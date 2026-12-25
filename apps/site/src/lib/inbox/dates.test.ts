import { describe, expect, test } from "bun:test"
import { findDatePhrase, isClockTime, isDateKey } from "./dates"

// Friday 25 December 2026.
const TODAY = "2026-12-25"
const d = (text: string, today = TODAY) => findDatePhrase(text, today)

describe("findDatePhrase: Vietnamese", () => {
  test.each([
    ["Nộp báo cáo hôm nay", "2026-12-25"],
    ["mai gọi cho mẹ", "2026-12-26"],
    ["Họp nhóm ngày mai", "2026-12-26"],
    ["sáng mai đi khám", "2026-12-26"],
    ["ngày mốt trả sách", "2026-12-27"],
    ["mốt trả sách", "2026-12-27"],
    ["3 ngày nữa hết hạn", "2026-12-28"],
    ["2 tuần nữa đi Đà Lạt", "2027-01-08"],
    ["thứ hai họp giao ban", "2026-12-28"],
    ["thứ 6 nộp thuế", "2027-01-01"],
    ["chủ nhật về quê", "2026-12-27"],
    ["thứ ba tuần sau đi công tác", "2026-12-29"],
    ["thứ sáu tuần sau", "2027-01-01"],
    ["tuần sau nhắc lại", "2027-01-01"],
    ["cuối tuần dọn nhà", "2026-12-26"],
    ["cuối tháng đóng tiền nhà", "2026-12-31"],
    ["Hạn ngày 31/12", "2026-12-31"],
    ["ngày 05/01 gia hạn tên miền", "2027-01-05"],
    ["ngày 15 tháng 1 năm 2027", "2027-01-15"],
    ["mùng 5 tháng 2", "2027-02-05"],
    ["hạn ngày 28", "2026-12-28"],
    ["Hẹn 31-12-2026 nhé", "2026-12-31"],
  ])("%s → %s", (text, expected) => {
    expect(d(text)?.date).toBe(expected)
  })

  test("reads the text without accents too", () => {
    expect(d("ngay mai hop luc 9h")?.date).toBe("2026-12-26")
    expect(d("thu ba tuan sau")?.date).toBe("2026-12-29")
  })

  test("a capitalised Mai is a name, not tomorrow", () => {
    expect(d("Gặp chị Mai bàn việc")).toBeNull()
    expect(d("một việc cần làm")).toBeNull()
    expect(d("lần thứ hai gọi không được")).toBeNull()
    expect(d("Đoạn văn được chọn. Dòng thứ hai.")).toBeNull()
    expect(d("người thứ ba trong danh sách, năm thứ 2 đại học")).toBeNull()
    expect(d("Họp nhóm thứ sáu")?.date).toBe("2027-01-01")
    expect(d("ngày thứ hai tuần sau đi công tác")?.date).toBe("2026-12-28")
  })

  test("times", () => {
    expect(d("Họp lúc 9h sáng mai")).toMatchObject({ date: "2026-12-26", time: "09:00" })
    expect(d("mai 15h30 đón con")).toMatchObject({ date: "2026-12-26", time: "15:30" })
    expect(d("thứ hai 3 giờ chiều gặp khách")).toMatchObject({ date: "2026-12-28", time: "15:00" })
    expect(d("ăn tối 7h tối nay")).toMatchObject({ date: "2026-12-25", time: "19:00" })
    expect(d("gọi lại lúc 14:30")).toMatchObject({ date: "2026-12-25", time: "14:30" })
  })

  test("returns the words it recognised", () => {
    const found = d("Nhớ họp thứ sáu tuần sau nhé")
    expect(found?.phrase).toBe("thứ sáu tuần sau")
    expect(found?.index).toBe(8)
  })
})

describe("findDatePhrase: English", () => {
  test.each([
    ["Submit the report today", "2026-12-25"],
    ["call the bank tomorrow", "2026-12-26"],
    ["the day after tomorrow", "2026-12-27"],
    ["renew in 3 days", "2026-12-28"],
    ["trip in two weeks", "2027-01-08"],
    ["meeting on Monday", "2026-12-28"],
    ["due friday", "2027-01-01"],
    ["next Tuesday standup", "2026-12-29"],
    ["next week follow up", "2027-01-01"],
    ["pay rent by the end of the month", "2026-12-31"],
    ["Dentist Dec 31", "2026-12-31"],
    ["Flight on January 5th, 2027", "2027-01-05"],
    ["conference 3 Feb", "2027-02-03"],
    ["Deadline 2027-03-01", "2027-03-01"],
    ["this weekend clean the garage", "2026-12-26"],
  ])("%s → %s", (text, expected) => {
    expect(d(text)?.date).toBe(expected)
  })

  test("times", () => {
    expect(d("Dinner tomorrow at 7pm")).toMatchObject({ date: "2026-12-26", time: "19:00" })
    expect(d("standup monday 09:30")).toMatchObject({ date: "2026-12-28", time: "09:30" })
    expect(d("lunch at noon")).toMatchObject({ date: "2026-12-25", time: "12:00" })
  })
})

describe("findDatePhrase: things that are not dates", () => {
  test.each([
    "",
    "Just a thought about design",
    "open 24/7 all year",
    "https://example.com/2027-01-05/tomorrow",
    "máy 5 bị hỏng",
    "version 1.2.34 released",
    "31/02/2027 is not a date",
    "mất 2h để sửa",
  ])("%s", (text) => {
    expect(d(text)).toBeNull()
  })

  test("an invalid today gives nothing", () => {
    expect(findDatePhrase("tomorrow", "not-a-date")).toBeNull()
  })

  test("year rollover for a day and month that has passed", () => {
    expect(d("hạn 01/03")?.date).toBe("2027-03-01")
    expect(d("hạn 25/12")?.date).toBe("2026-12-25")
  })
})

test("isDateKey and isClockTime", () => {
  expect(isDateKey("2026-02-28")).toBe(true)
  expect(isDateKey("2026-02-30")).toBe(false)
  expect(isDateKey("28/02/2026")).toBe(false)
  expect(isDateKey(20260228)).toBe(false)
  expect(isClockTime("09:05")).toBe(true)
  expect(isClockTime("24:00")).toBe(false)
  expect(isClockTime("9:05")).toBe(false)
})
