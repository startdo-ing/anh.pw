import { describe, expect, test } from "bun:test"
import {
  audioTypeOf,
  captureFilename,
  cleanOcrText,
  composePhotoContent,
  composeVoiceContent,
  sniffImage,
} from "./media"

const bytes = (...values: number[]) => Uint8Array.from(values)
const ascii = (text: string) => Uint8Array.from([...text].map((c) => c.charCodeAt(0)))

describe("sniffImage", () => {
  test("recognises the four accepted types by content", () => {
    expect(sniffImage(bytes(0xff, 0xd8, 0xff, 0xe0))?.mime).toBe("image/jpeg")
    expect(sniffImage(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))?.mime).toBe(
      "image/png",
    )
    expect(sniffImage(ascii("RIFF\u0000\u0000\u0000\u0000WEBPVP8 "))?.mime).toBe("image/webp")
    expect(sniffImage(ascii("GIF89a"))?.mime).toBe("image/gif")
  })

  test("refuses everything else, whatever it claims to be", () => {
    expect(
      sniffImage(ascii("<svg xmlns='http://www.w3.org/2000/svg'><script>1</script></svg>")),
    ).toBeNull()
    expect(sniffImage(ascii("<!doctype html><script>alert(1)</script>"))).toBeNull()
    expect(sniffImage(ascii("%PDF-1.7"))).toBeNull()
    expect(sniffImage(ascii("RIFF\u0000\u0000\u0000\u0000WAVEfmt "))).toBeNull()
    expect(sniffImage(new Uint8Array())).toBeNull()
  })
})

test("audioTypeOf accepts recorder types only", () => {
  expect(audioTypeOf("audio/webm;codecs=opus")).toEqual({ mime: "audio/webm", ext: "webm" })
  expect(audioTypeOf("video/webm")).toEqual({ mime: "audio/webm", ext: "webm" })
  expect(audioTypeOf("audio/mp4")).toEqual({ mime: "audio/mp4", ext: "m4a" })
  expect(audioTypeOf("text/html")).toBeNull()
  expect(audioTypeOf("application/octet-stream")).toBeNull()
  expect(audioTypeOf("")).toBeNull()
})

test("captureFilename is plain and dated", () => {
  expect(captureFilename("voice", "webm", new Date("2026-12-25T03:04:05.678Z"))).toBe(
    "voice-20261225T030405.webm",
  )
  expect(captureFilename("photo", "../x", new Date("2026-12-25T03:04:05Z"))).toBe(
    "photo-20261225T030405.x",
  )
})

describe("note text", () => {
  test("voice: transcript, caption, recording", () => {
    expect(
      composeVoiceContent({
        transcript: " Nhớ gọi cho mẹ tối nay ",
        caption: "ghi lúc lái xe",
        audioUrl: "https://cdn.example/media/a (1).webm",
        fallbackLabel: "Voice note",
      }),
    ).toBe(
      "Nhớ gọi cho mẹ tối nay\n\nghi lúc lái xe\n\n[Audio recording](https://cdn.example/media/a%20%281%29.webm)\n\n#voice",
    )
    expect(composeVoiceContent({ transcript: null, audioUrl: null, fallbackLabel: "Ghi âm" })).toBe(
      "Ghi âm\n\n#voice",
    )
  })

  test("photo: caption, picture, text read from it as a quote", () => {
    expect(
      composePhotoContent({
        caption: "Hoá đơn [cà phê]",
        imageUrl: "https://cdn.example/media/p.jpg",
        ocrText: "CÀ PHÊ SỮA  35.000\n\nTỔNG 35.000",
      }),
    ).toBe(
      "Hoá đơn [cà phê]\n\n![Hoá đơn  cà phê](https://cdn.example/media/p.jpg)\n\n> CÀ PHÊ SỮA  35.000\n>\n> TỔNG 35.000",
    )
    expect(composePhotoContent({ imageUrl: "/media/p.jpg", ocrText: "NONE" })).toBe(
      "![Photo](/media/p.jpg)",
    )
  })

  test("cleanOcrText strips fences, empties and caps", () => {
    expect(cleanOcrText("```\nline\n```")).toBe("line")
    expect(cleanOcrText("None.")).toBe("")
    expect(cleanOcrText("x".repeat(10_000)).length).toBe(4_000)
  })
})
