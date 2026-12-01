import { describe, expect, it } from "bun:test"
import {
  computeStepZoomLevel,
  formatZoomPercent,
  isZoomLevelNear,
  resolveClickedLightboxImages,
} from "./imageViewer"

describe("imageViewer helpers", () => {
  it("formats zoom percentages accurately", () => {
    expect(formatZoomPercent(1)).toBe("100%")
    expect(formatZoomPercent(0.456)).toBe("46%")
    expect(formatZoomPercent(2.5)).toBe("250%")
    expect(formatZoomPercent(0)).toBe("100%")
  })

  it("snaps cleanly onto 100% and fit when stepping zoom in and out", () => {
    const fit = 0.45
    const min = 0.25
    const max = 4

    const step1 = computeStepZoomLevel({ current: fit, direction: "in", fit, min, max })
    expect(step1).toBeCloseTo(0.6075, 4)

    const stepTo100 = computeStepZoomLevel({ current: 0.82, direction: "in", fit, min, max })
    expect(stepTo100).toBe(1)

    const stepOverFit = computeStepZoomLevel({ current: 0.58, direction: "out", fit, min, max })
    expect(stepOverFit).toBe(fit)

    const stepTo100Out = computeStepZoomLevel({ current: 1.25, direction: "out", fit, min, max })
    expect(stepTo100Out).toBe(1)

    const clampedMax = computeStepZoomLevel({ current: 3.5, direction: "in", fit, min, max })
    expect(clampedMax).toBe(max)

    const clampedMin = computeStepZoomLevel({ current: 0.28, direction: "out", fit, min, max })
    expect(clampedMin).toBe(min)
  })

  it("checks zoom level proximity with epsilon", () => {
    expect(isZoomLevelNear(1, 1.01)).toBe(true)
    expect(isZoomLevelNear(1, 1.05)).toBe(false)
  })

  it("resolves clicked image and sibling images inside a note container", () => {
    interface MockImg {
      src: string
      currentSrc: string
      alt: string
      naturalWidth: number
      naturalHeight: number
      getAttribute: (name: string) => string | null
      closest: (selector: string) => unknown
      parentElement: unknown
    }

    const imgs: MockImg[] = []
    const container = {
      querySelectorAll: (selector: string) => (selector === "img" ? imgs : []),
    }

    const createImg = (
      src: string,
      alt: string,
      naturalWidth: number,
      naturalHeight: number,
    ): MockImg => {
      const el: MockImg = {
        src: `https://anh.pw${src}`,
        currentSrc: `https://anh.pw${src}`,
        alt,
        naturalWidth,
        naturalHeight,
        getAttribute: (name: string) => (name === "src" ? src : null),
        closest: (selector: string) => {
          if (selector === "img") return el
          if (selector === ".memo-html-content") return container
          return null
        },
        parentElement: container,
      }
      return el
    }

    const img1 = createImg("/media/a.png", "First", 1600, 900)
    const img2 = createImg("/media/b.png", "Second", 0, 0)
    imgs.push(img1, img2)

    const resolved = resolveClickedLightboxImages(
      img2 as unknown as EventTarget,
      ".memo-html-content",
    )
    expect(resolved).toEqual({
      index: 1,
      images: [
        {
          src: "https://anh.pw/media/a.png",
          msrc: "/media/a.png",
          alt: "First",
          width: 1600,
          height: 900,
        },
        {
          src: "https://anh.pw/media/b.png",
          msrc: "/media/b.png",
          alt: "Second",
          width: undefined,
          height: undefined,
        },
      ],
    })
  })

  it("yields to external links wrapping an image", () => {
    const anchor = {
      href: "https://example.com/article",
      getAttribute: (name: string) => (name === "href" ? "https://example.com/article" : null),
    }
    const img: {
      src: string
      currentSrc: string
      alt: string
      naturalWidth: number
      naturalHeight: number
      getAttribute: (name: string) => string | null
      closest: (selector: string) => unknown
    } = {
      src: "https://anh.pw/media/thumb.png",
      currentSrc: "https://anh.pw/media/thumb.png",
      alt: "Thumb",
      naturalWidth: 400,
      naturalHeight: 300,
      getAttribute: (name: string) => (name === "src" ? "/media/thumb.png" : null),
      closest: (selector: string) => {
        if (selector === "img") return img
        if (selector === "a[href]") return anchor
        return null
      },
    }

    expect(
      resolveClickedLightboxImages(img as unknown as EventTarget, ".memo-html-content"),
    ).toBeNull()
  })
})
