import type { DeepSeekPriceWindow, DeepSeekRateKind, ZonedDateTimeParts } from "./pricingSchedule"

export interface RateDialPaint {
  vietnam: ZonedDateTimeParts
  windows: DeepSeekPriceWindow[]
  kind: DeepSeekRateKind
  size: number
}

function parseHourMinute(value: string): number {
  const [hour, minute] = value.split(":").map(Number)
  return hour * 60 + minute
}

function dayAngle(minutes: number): number {
  return (minutes / (24 * 60)) * Math.PI * 2 - Math.PI / 2
}

function readColor(canvas: HTMLCanvasElement, name: string, fallback: string): string {
  const value = getComputedStyle(canvas).getPropertyValue(name).trim()
  return value || fallback
}

export function paintRateDial(canvas: HTMLCanvasElement, paint: RateDialPaint): void {
  const dpr = window.devicePixelRatio || 1
  const size = paint.size
  canvas.width = Math.max(1, Math.round(size * dpr))
  canvas.height = Math.max(1, Math.round(size * dpr))

  const ctx = canvas.getContext("2d")
  if (!ctx) return

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, size, size)

  const ink = readColor(canvas, "--color-primary", "#1c1917")
  const muted = readColor(canvas, "--color-secondary", "#655d53")
  const peak = readColor(canvas, "--color-tertiary", "#c84b31")
  const offpeak = readColor(canvas, "--color-accent-teal", "#0f766e")
  const face = readColor(canvas, "--color-surface", "#ffffff")

  const cx = size / 2
  const cy = size / 2
  const radius = size * 0.38
  const ring = Math.max(2.2, size * 0.11)

  ctx.beginPath()
  ctx.arc(cx, cy, radius + ring * 0.7, 0, Math.PI * 2)
  ctx.fillStyle = face
  ctx.fill()

  ctx.beginPath()
  ctx.arc(cx, cy, radius, 0, Math.PI * 2)
  ctx.strokeStyle = muted
  ctx.globalAlpha = 0.28
  ctx.lineWidth = ring
  ctx.stroke()
  ctx.globalAlpha = 1

  ctx.lineCap = "butt"
  for (const window of paint.windows) {
    const start = parseHourMinute(window.start)
    const end = parseHourMinute(window.end)
    ctx.beginPath()
    ctx.arc(cx, cy, radius, dayAngle(start), dayAngle(end))
    ctx.strokeStyle = peak
    ctx.lineWidth = ring
    ctx.stroke()
  }

  const nowMinutes = paint.vietnam.hour * 60 + paint.vietnam.minute + paint.vietnam.second / 60
  const needle = dayAngle(nowMinutes)
  const inner = radius - ring * 0.85
  const outer = radius + ring * 0.55
  ctx.beginPath()
  ctx.moveTo(cx + Math.cos(needle) * inner, cy + Math.sin(needle) * inner)
  ctx.lineTo(cx + Math.cos(needle) * outer, cy + Math.sin(needle) * outer)
  ctx.strokeStyle = ink
  ctx.lineWidth = Math.max(1.4, size * 0.045)
  ctx.lineCap = "round"
  ctx.stroke()

  ctx.beginPath()
  ctx.arc(cx, cy, Math.max(1.6, size * 0.055), 0, Math.PI * 2)
  ctx.fillStyle = paint.kind === "peak" ? peak : offpeak
  ctx.fill()
}
