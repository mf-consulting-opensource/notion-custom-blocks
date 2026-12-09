// Every texture and sprite in BACKLOG, painted in code at start-up from a fixed seed.
// Pixels are 0xAABBGGRR. Alpha 255 is a normal pixel, alpha EMISSIVE glows (ignores lighting), 0 is transparent.

import { drawText, textWidth } from "./font.ts"
import { mulberry32 } from "./world.ts"

export type Tex = { w: number; h: number; px: Uint32Array }
export type RGB = [number, number, number]

export const EMISSIVE = 254
const clamp8 = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v | 0)
export const rgb = (r: number, g: number, b: number, a = 255) => ((a << 24) | (clamp8(b) << 16) | (clamp8(g) << 8) | clamp8(r)) >>> 0
export const glow = (r: number, g: number, b: number) => rgb(r, g, b, EMISSIVE)
export const unpack = (c: number): RGB => [c & 255, (c >>> 8) & 255, (c >>> 16) & 255]

const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
const scale = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k]

class Painter {
  t: Tex
  rnd: () => number
  constructor(w: number, h: number, seed: number) {
    this.t = { w, h, px: new Uint32Array(w * h) }
    this.rnd = mulberry32(seed)
  }
  in(x: number, y: number) {
    return x >= 0 && y >= 0 && x < this.t.w && y < this.t.h
  }
  set(x: number, y: number, c: number) {
    x = Math.round(x)
    y = Math.round(y)
    if (this.in(x, y)) this.t.px[y * this.t.w + x] = c
  }
  get(x: number, y: number) {
    return this.in(x, y) ? this.t.px[y * this.t.w + x] : 0
  }
  /** Solid colour with per-pixel jitter. */
  fill(x0: number, y0: number, w: number, h: number, c: RGB, jitter = 0, glowing = false) {
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) {
      const j = jitter ? (this.rnd() - 0.5) * 2 * jitter : 0
      this.set(x, y, glowing ? glow(c[0] + j, c[1] + j, c[2] + j) : rgb(c[0] + j, c[1] + j, c[2] + j))
    }
  }
  /** Vertical gradient. */
  grad(x0: number, y0: number, w: number, h: number, top: RGB, bottom: RGB, jitter = 0) {
    for (let y = y0; y < y0 + h; y++) {
      const c = mix(top, bottom, h <= 1 ? 0 : (y - y0) / (h - 1))
      this.fill(x0, y, w, 1, c, jitter)
    }
  }
  /** Multiply existing pixels by k (darken/lighten), keeping alpha. */
  tint(x0: number, y0: number, w: number, h: number, k: number) {
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) {
      const c = this.get(x, y)
      if (!c) continue
      const [r, g, b] = unpack(c)
      this.set(x, y, rgb(r * k, g * k, b * k, c >>> 24))
    }
  }
  ellipse(cx: number, cy: number, rx: number, ry: number, c: RGB | ((x: number, y: number, d: number) => number), jitter = 0) {
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
      const d = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2
      if (d > 1) continue
      if (typeof c === "function") this.set(x, y, c(x, y, d))
      else {
        const j = jitter ? (this.rnd() - 0.5) * 2 * jitter : 0
        this.set(x, y, rgb(c[0] + j, c[1] + j, c[2] + j))
      }
    }
  }
  line(x0: number, y0: number, x1: number, y1: number, c: number, width = 1) {
    const n = Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))) || 1
    for (let i = 0; i <= n; i++) {
      const x = x0 + ((x1 - x0) * i) / n
      const y = y0 + ((y1 - y0) * i) / n
      for (let a = 0; a < width; a++) for (let b = 0; b < width; b++) this.set(x + a - (width >> 1), y + b - (width >> 1), c)
    }
  }
  poly(points: [number, number][], c: RGB | ((x: number, y: number) => number), jitter = 0) {
    const ys = points.map(p => p[1])
    for (let y = Math.floor(Math.min(...ys)); y <= Math.ceil(Math.max(...ys)); y++) {
      const xs: number[] = []
      for (let i = 0; i < points.length; i++) {
        const [ax, ay] = points[i]
        const [bx, by] = points[(i + 1) % points.length]
        if ((ay <= y + 0.5 && by > y + 0.5) || (by <= y + 0.5 && ay > y + 0.5)) xs.push(ax + ((y + 0.5 - ay) / (by - ay)) * (bx - ax))
      }
      xs.sort((a, b) => a - b)
      for (let k = 0; k + 1 < xs.length; k += 2) for (let x = Math.round(xs[k]); x < Math.round(xs[k + 1]); x++) {
        if (typeof c === "function") this.set(x, y, c(x, y))
        else {
          const j = jitter ? (this.rnd() - 0.5) * 2 * jitter : 0
          this.set(x, y, rgb(c[0] + j, c[1] + j, c[2] + j))
        }
      }
    }
  }
  text(s: string, x: number, y: number, c: number, sc = 1) {
    drawText(this.t, s, x, y, c, sc)
  }
  /** Dark 1px outline around opaque pixels: makes sprites read against any wall. */
  outline(c = rgb(12, 10, 14)) {
    const { w, h, px } = this.t
    const src = px.slice()
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (src[y * w + x]) continue
      const n = (x > 0 && src[y * w + x - 1]) || (x < w - 1 && src[y * w + x + 1]) || (y > 0 && src[(y - 1) * w + x]) || (y < h - 1 && src[(y + 1) * w + x])
      if (n) px[y * w + x] = c
    }
  }
  /** Soft floor shadow (dithered) under a sprite. */
  shadow(cx: number, cy: number, rx: number, ry: number) {
    for (let y = Math.floor(cy - ry); y <= cy + ry; y++) for (let x = Math.floor(cx - rx); x <= cx + rx; x++) {
      const d = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2
      if (d <= 1 && !this.get(x, y) && (x + y) % 2 === 0) this.set(x, y, rgb(6, 6, 8))
    }
  }
}

// ---------------------------------------------------------------- walls

const BEIGE: RGB = [176, 164, 132]
const GREEN: RGB = [46, 74, 60]

function officeBase(p: Painter) {
  // Upper wall: tired beige paint, grime towards the rail.
  for (let y = 0; y < 38; y++) {
    const grime = Math.max(0, (y - 22) / 16) * 0.16
    p.fill(0, y, 64, 1, scale(BEIGE, 1 - grime), 5)
  }
  for (let i = 0; i < 5; i++) {
    const x = Math.floor(p.rnd() * 60)
    const len = 6 + Math.floor(p.rnd() * 14)
    for (let y = 38 - len; y < 38; y++) p.tint(x, y, 1 + Math.floor(p.rnd() * 2), 1, 0.9)
  }
  // Chair rail.
  p.fill(0, 38, 64, 1, [150, 112, 74], 4)
  p.fill(0, 39, 64, 1, [112, 80, 52], 4)
  p.fill(0, 40, 64, 1, [62, 44, 30], 3)
  // Lower panelling, archive green, two panels per cell.
  p.fill(0, 41, 64, 19, GREEN, 4)
  for (const x of [0, 32]) {
    p.fill(x + 3, 43, 1, 15, [30, 50, 40])
    p.fill(x + 4, 43, 25, 1, [30, 50, 40])
    p.fill(x + 29, 43, 1, 15, [70, 104, 86])
    p.fill(x + 4, 57, 25, 1, [70, 104, 86])
  }
  // Skirting.
  p.fill(0, 60, 64, 1, [70, 62, 52])
  p.fill(0, 61, 64, 3, [30, 28, 26], 3)
  // A faint seam between wall sections.
  p.tint(0, 0, 1, 38, 0.86)
}

function officeWall(seed: number): Tex {
  const p = new Painter(64, 64, seed)
  officeBase(p)
  // A light switch or a socket on some walls.
  if (seed % 3 === 0) {
    p.fill(48, 24, 6, 9, [222, 216, 200])
    p.fill(50, 26, 2, 5, [150, 146, 136])
  } else {
    p.fill(10, 52, 7, 5, [214, 208, 192])
    p.fill(12, 54, 1, 1, [40, 40, 40])
    p.fill(14, 54, 1, 1, [40, 40, 40])
  }
  return p.t
}

function posterWall(kind: "ship" | "focus", seed: number): Tex {
  const p = new Painter(64, 64, seed)
  officeBase(p)
  // Frame.
  p.fill(11, 3, 42, 33, [34, 30, 28])
  if (kind === "ship") {
    p.grad(13, 5, 38, 29, [34, 74, 140], [18, 34, 74], 3)
    // A paper plane climbing past three bars of a rising chart.
    for (const [i, hgt] of [[0, 6], [1, 10], [2, 15]] as const) p.fill(17 + i * 6, 26 - hgt, 4, hgt, [230, 196, 92], 6)
    p.poly([[33, 21], [48, 8], [41, 22]], [244, 242, 232])
    p.poly([[38, 18], [48, 8], [39, 24]], [196, 200, 214])
    p.line(16, 26, 48, 26, rgb(230, 196, 92))
    p.text("SHIP IT", 32 - textWidth("SHIP IT") / 2, 27, rgb(250, 236, 176))
  } else {
    p.grad(13, 5, 38, 29, [236, 226, 200], [206, 192, 160], 4)
    for (const [r, c] of [[11, [180, 44, 40]], [8, [236, 226, 200]], [5, [180, 44, 40]], [2, [40, 34, 32]]] as const) p.ellipse(32, 16, r, r * 0.86, c as unknown as RGB)
    p.text("FOCUS", 32 - textWidth("FOCUS") / 2, 28, rgb(40, 34, 32))
  }
  // Glare on the glass.
  for (let i = 0; i < 9; i++) p.tint(40 + i, 5 + i, 1, 1, 1.18)
  return p.t
}

function cubicle(seed: number): Tex {
  const p = new Painter(64, 64, seed)
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
    const weave = ((x + y) & 1) * 5 + ((x >> 1) % 3 === 0 ? -3 : 0)
    const j = (p.rnd() - 0.5) * 10
    p.set(x, y, rgb(80 + weave + j, 92 + weave + j, 116 + weave + j))
  }
  // Aluminium trim and posts.
  p.grad(0, 0, 64, 4, [196, 200, 206], [120, 124, 130])
  for (const x of [0, 61]) p.grad(x, 0, 3, 64, [150, 154, 160], [104, 108, 114])
  p.fill(1, 0, 1, 64, [190, 194, 200])
  // Kick plate.
  p.fill(3, 58, 58, 6, [46, 50, 60], 3)
  // Pinned memo with "text", and a sticky note.
  p.fill(13, 12, 15, 18, [236, 234, 226], 4)
  for (let r = 0; r < 6; r++) p.fill(15, 15 + r * 2, 6 + Math.floor(p.rnd() * 6), 1, [120, 120, 128])
  p.set(20, 13, glow(220, 40, 40))
  p.fill(39, 30, 9, 9, [240, 206, 66], 6)
  p.fill(40, 32, 6, 1, [150, 120, 40])
  p.fill(40, 34, 5, 1, [150, 120, 40])
  // A calendar page with crossed-out days.
  p.fill(36, 8, 18, 14, [240, 240, 236])
  p.fill(36, 8, 18, 3, [170, 50, 46])
  for (let r = 0; r < 3; r++) for (let c = 0; c < 5; c++) {
    const x = 38 + c * 3
    const y = 13 + r * 3
    p.set(x, y, rgb(110, 110, 116))
    if (r * 5 + c < 9) p.set(x + 1, y + 1, rgb(190, 40, 40))
  }
  return p.t
}

function rack(seed: number, frame: number): Tex {
  const p = new Painter(64, 64, seed)
  p.fill(0, 0, 64, 64, [20, 22, 26], 2)
  for (const x of [2, 58]) {
    p.fill(x, 0, 4, 64, [64, 68, 78], 3)
    for (let y = 2; y < 64; y += 4) p.set(x + 1, y, rgb(24, 24, 28))
  }
  const led = mulberry32(seed * 31 + frame * 7)
  const ledColours: RGB[] = [[70, 255, 140], [70, 255, 140], [255, 184, 52], [90, 170, 255]]
  for (let u = 0; u < 8; u++) {
    const y = u * 8
    const tall = u === 3 ? 2 : 1
    p.fill(6, y + 1, 52, 8 * tall - 2, [38, 41, 49], 3)
    p.fill(6, y + 1, 52, 1, [66, 70, 82])
    p.fill(6, y + 8 * tall - 2, 52, 1, [18, 19, 22])
    // Vents.
    for (let x = 9; x < 32; x += 2) for (let vy = y + 3; vy < y + 8 * tall - 3; vy += 2) p.set(x, vy, rgb(16, 17, 20))
    // Drive bays on the tall unit.
    if (tall === 2) for (let b = 0; b < 4; b++) p.fill(34 + b * 5, y + 4, 4, 9, [56, 60, 70])
    // LEDs: blink between the two frames.
    for (let i = 0; i < 4; i++) {
      const on = led() > 0.35
      const c = ledColours[(u + i) % ledColours.length]
      if (on) p.set(48 + i * 2, y + 3, glow(c[0], c[1], c[2]))
      else p.set(48 + i * 2, y + 3, rgb(30, 40, 34))
    }
    if (u === 3) u++
  }
  return p.t
}

function shelf(seed: number): Tex {
  const p = new Painter(64, 64, seed)
  p.fill(0, 0, 64, 64, [22, 20, 18], 3)
  const manila: RGB = [204, 170, 108]
  for (const top of [2, 23, 44]) {
    let x = 3
    while (x < 60) {
      const kind = p.rnd()
      if (kind < 0.55) {
        // An archive box with a label.
        const w = Math.min(60 - x, 12 + Math.floor(p.rnd() * 6))
        const h = 15 + Math.floor(p.rnd() * 3)
        p.grad(x, top + 19 - h, w, h, manila, scale(manila, 0.72), 6)
        p.fill(x, top + 19 - h, w, 1, scale(manila, 1.15))
        p.fill(x + 2, top + 22 - h, w - 4, 4, [236, 232, 218])
        p.fill(x + 3, top + 23 - h, Math.max(2, w - 8), 1, [70, 70, 80])
        p.fill(x + 3, top + 25 - h, Math.max(1, w - 10), 1, [150, 60, 50])
        p.tint(x + w - 1, top + 19 - h, 1, h, 0.7)
        x += w + 1
      } else {
        // A run of binders with coloured spines.
        const n = 2 + Math.floor(p.rnd() * 4)
        const tones: RGB[] = [[150, 46, 42], [48, 78, 140], [56, 112, 70], [210, 184, 120], [80, 80, 88]]
        for (let i = 0; i < n && x < 60; i++) {
          const c = tones[Math.floor(p.rnd() * tones.length)]
          const h = 14 + Math.floor(p.rnd() * 4)
          p.grad(x, top + 19 - h, 3, h, c, scale(c, 0.7), 5)
          p.set(x + 1, top + 23 - h, rgb(236, 232, 218))
          x += 3
        }
        x += 1
      }
    }
    // The shelf board.
    p.fill(0, top + 19, 64, 1, [156, 160, 168])
    p.fill(0, top + 20, 64, 1, [100, 104, 112])
  }
  // Steel uprights.
  for (const x of [0, 61]) {
    p.grad(x, 0, 3, 64, [120, 124, 132], [80, 84, 92])
    for (let y = 1; y < 64; y += 3) p.set(x + 1, y, rgb(40, 42, 46))
  }
  return p.t
}

function lift(seed: number): Tex {
  const p = new Painter(64, 64, seed)
  // Brushed steel doors with a centre seam.
  for (let x = 0; x < 64; x++) {
    const streak = (p.rnd() - 0.5) * 14
    for (let y = 0; y < 64; y++) {
      const j = streak + (p.rnd() - 0.5) * 6
      p.set(x, y, rgb(148 + j, 154 + j, 160 + j))
    }
  }
  p.fill(0, 0, 64, 4, [70, 74, 80])
  p.fill(0, 0, 4, 64, [70, 74, 80])
  p.fill(60, 0, 4, 64, [70, 74, 80])
  p.fill(31, 4, 2, 60, [44, 46, 50])
  p.fill(33, 4, 1, 60, [196, 200, 206])
  // Lit sign above the seam.
  p.fill(14, 7, 36, 21, [16, 20, 18])
  p.fill(15, 8, 34, 19, [10, 26, 18])
  p.text("INBOX", 32 - textWidth("INBOX") / 2, 9, glow(120, 255, 170))
  p.text("ZERO", 32 - textWidth("ZERO") / 2, 18, glow(120, 255, 170))
  // Call button.
  p.fill(52, 38, 6, 10, [60, 62, 68])
  p.ellipse(54.5, 42.5, 2, 2, (x, y) => glow(255, 200, 80))
  // Reflections.
  for (let i = 0; i < 20; i++) p.tint(8 + i, 60 - i * 2, 2, 2, 1.12)
  return p.t
}

function pipes(seed: number): Tex {
  const p = new Painter(64, 64, seed)
  p.fill(0, 0, 64, 64, [86, 86, 80], 9)
  for (let i = 0; i < 4; i++) {
    let x = p.rnd() * 64
    let y = 30 + p.rnd() * 20
    for (let k = 0; k < 12; k++) {
      p.tint(x, y, 1, 1, 0.65)
      x += p.rnd() * 2 - 0.5
      y += p.rnd() * 2 - 1
    }
  }
  const pipe = (y0: number, h: number, c: RGB) => {
    for (let y = 0; y < h; y++) {
      const k = 0.6 + 0.55 * Math.sin((y / (h - 1)) * Math.PI) - (y > h * 0.7 ? 0.1 : 0)
      p.fill(0, y0 + y, 64, 1, scale(c, k), 3)
    }
    for (const bx of [10, 44]) p.fill(bx, y0 - 1, 4, h + 2, [54, 54, 56])
  }
  pipe(8, 8, [150, 70, 44])
  pipe(20, 6, [112, 122, 128])
  pipe(29, 4, [190, 170, 60])
  // Valve wheel.
  p.ellipse(28, 11.5, 6, 6, [168, 40, 34])
  p.ellipse(28, 11.5, 4, 4, [86, 86, 80])
  p.line(24, 11, 32, 11, rgb(168, 40, 34))
  p.line(28, 7, 28, 16, rgb(168, 40, 34))
  // Warning stripes and a stencil.
  for (let x = 0; x < 64; x++) for (let y = 56; y < 64; y++) {
    const on = Math.floor((x + y) / 4) % 2 === 0
    p.set(x, y, on ? rgb(214, 172, 40) : rgb(28, 26, 24))
  }
  p.text("B7", 46, 40, rgb(200, 196, 180))
  return p.t
}

function door(seed: number): Tex {
  const p = new Painter(64, 64, seed)
  // Wood with vertical grain.
  for (let x = 0; x < 64; x++) {
    const g = Math.sin(x * 0.9 + p.rnd() * 0.6) * 6 + (p.rnd() - 0.5) * 8
    for (let y = 0; y < 64; y++) p.set(x, y, rgb(124 + g + (p.rnd() - 0.5) * 6, 86 + g * 0.7, 54 + g * 0.4))
  }
  p.fill(0, 0, 64, 2, [70, 48, 30])
  p.fill(0, 62, 64, 2, [58, 40, 26])
  p.fill(0, 0, 2, 64, [70, 48, 30])
  p.fill(62, 0, 2, 64, [70, 48, 30])
  // Frosted window with a room number.
  p.fill(15, 7, 34, 25, [52, 40, 30])
  p.grad(17, 9, 30, 21, [204, 220, 224], [150, 170, 178], 6)
  p.text("B7", 32 - textWidth("B7", 2) / 2, 12, rgb(70, 80, 90), 2)
  for (let i = 0; i < 10; i++) p.tint(19 + i, 27 - i, 1, 1, 1.15)
  // Push plate and kick plate.
  p.grad(44, 36, 8, 12, [210, 214, 220], [140, 144, 150])
  p.grad(4, 54, 56, 7, [176, 180, 186], [110, 114, 120])
  return p.t
}

function keyDoor(seed: number): Tex {
  const p = new Painter(64, 64, seed)
  // Smoked glass in a steel frame, diagonal reflections.
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
    const streak = ((x + y) % 23 < 3 ? 22 : 0) + ((x + y) % 31 < 1 ? 14 : 0)
    const j = (p.rnd() - 0.5) * 6
    p.set(x, y, rgb(44 + streak + j, 70 + streak + j, 78 + streak + j))
  }
  p.fill(0, 0, 64, 5, [86, 90, 98], 3)
  p.fill(0, 59, 64, 5, [86, 90, 98], 3)
  p.fill(0, 0, 5, 64, [96, 100, 108], 3)
  p.fill(59, 0, 5, 64, [96, 100, 108], 3)
  // Red security band.
  p.fill(5, 27, 54, 9, [176, 34, 32], 4)
  p.text("KEYCARD", 32 - textWidth("KEYCARD") / 2, 28, rgb(250, 230, 220))
  // Reader with a red LED.
  p.fill(50, 12, 7, 11, [30, 32, 36])
  p.fill(51, 13, 5, 2, [10, 10, 12])
  p.set(53, 19, glow(255, 40, 40))
  p.set(54, 19, glow(255, 40, 40))
  return p.t
}

function jamb(seed: number): Tex {
  const p = new Painter(64, 64, seed)
  for (let x = 0; x < 64; x++) {
    const k = 0.75 + 0.35 * Math.sin((x / 63) * Math.PI)
    p.fill(x, 0, 1, 64, scale([120, 124, 132], k), 4)
  }
  for (let y = 4; y < 64; y += 12) p.fill(28, y, 8, 1, [70, 72, 78])
  return p.t
}

// ---------------------------------------------------------------- floors and ceiling

function carpet(seed: number): Tex {
  const p = new Painter(64, 64, seed)
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
    const tile = ((x >> 5) + (y >> 5)) & 1
    const pile = tile ? ((y & 3) === 0 ? -5 : 0) : ((x & 3) === 0 ? -5 : 0)
    const j = (p.rnd() - 0.5) * 18
    const fleck = p.rnd() < 0.03 ? 22 : 0
    p.set(x, y, rgb(56 + pile + j + fleck, 60 + pile + j + fleck, 76 + pile + j + fleck))
  }
  for (const x of [0, 32]) p.tint(x, 0, 1, 64, 0.8)
  for (const y of [0, 32]) p.tint(0, y, 64, 1, 0.8)
  p.ellipse(44, 18, 6, 4, (x, y) => {
    const [r, g, b] = unpack(p.get(x, y))
    return rgb(r * 0.82, g * 0.8, b * 0.74)
  })
  return p.t
}

function lino(seed: number): Tex {
  const p = new Painter(64, 64, seed)
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
    const light = ((x >> 4) + (y >> 4)) & 1
    const base: RGB = light ? [156, 152, 128] : [100, 104, 92]
    const j = (p.rnd() - 0.5) * 10
    p.set(x, y, rgb(base[0] + j, base[1] + j, base[2] + j))
  }
  for (let i = 0; i < 6; i++) {
    const x = p.rnd() * 60
    const y = p.rnd() * 60
    p.line(x, y, x + 3 + p.rnd() * 5, y + p.rnd() * 2, rgb(60, 60, 56))
  }
  return p.t
}

function concrete(seed: number): Tex {
  const p = new Painter(64, 64, seed)
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
    const j = (p.rnd() - 0.5) * 16 + Math.sin(x * 0.3 + y * 0.17) * 3
    p.set(x, y, rgb(80 + j, 80 + j, 76 + j))
  }
  let x = 6
  let y = 10
  for (let k = 0; k < 40; k++) {
    p.tint(x, y, 1, 1, 0.6)
    x += 1
    y += Math.round(p.rnd() * 2 - 0.8)
  }
  p.ellipse(20, 44, 9, 6, (px, py, d) => {
    const [r, g, b] = unpack(p.get(px, py))
    const k = 0.62 + d * 0.3
    return rgb(r * k, g * k, b * k)
  })
  p.fill(0, 0, 64, 1, [60, 60, 56])
  p.fill(0, 0, 1, 64, [60, 60, 56])
  return p.t
}

function ceiling(seed: number): Tex {
  const p = new Painter(64, 64, seed)
  p.fill(0, 0, 64, 64, [146, 144, 136], 6)
  for (let i = 0; i < 260; i++) p.tint(Math.floor(p.rnd() * 64), Math.floor(p.rnd() * 64), 1, 1, 0.78)
  for (const v of [0, 32]) {
    p.fill(v, 0, 1, 64, [96, 96, 92])
    p.fill(0, v, 64, 1, [96, 96, 92])
  }
  p.ellipse(50, 14, 7, 5, (x, y) => {
    const [r, g, b] = unpack(p.get(x, y))
    return rgb(r * 0.9, g * 0.86, b * 0.72)
  })
  return p.t
}

function lightPanel(seed: number): Tex {
  const p = new Painter(64, 64, seed)
  p.fill(0, 0, 64, 64, [146, 144, 136], 6)
  p.fill(4, 4, 56, 56, [178, 178, 172])
  p.fill(6, 6, 52, 52, [246, 244, 230], 3, true)
  for (let v = 6; v < 58; v += 8) {
    p.fill(v, 6, 1, 52, [214, 214, 204], 0, true)
    p.fill(6, v, 52, 1, [214, 214, 204], 0, true)
  }
  return p.t
}

// ---------------------------------------------------------------- sprites

const INK: RGB = [24, 20, 26]

function stray(frame: "a" | "b" | "attack" | "pain" | "die1" | "die2" | "dead"): Tex {
  const p = new Painter(64, 64, 11)
  const note: RGB = [244, 212, 62]
  if (frame === "dead") {
    p.shadow(32, 60, 10, 2)
    p.ellipse(32, 57, 7, 5, (x, y) => rgb(214 - (y - 52) * 6, 186 - (y - 52) * 6, 60))
    p.line(27, 56, 35, 55, rgb(170, 140, 40))
    p.line(29, 59, 36, 58, rgb(170, 140, 40))
    p.outline()
    return p.t
  }
  if (frame === "die1" || frame === "die2") {
    const r = frame === "die1" ? 12 : 8
    const cy = frame === "die1" ? 34 : 46
    p.poly([[32 - r, cy - r + 2], [32 + r - 2, cy - r], [32 + r, cy + r - 3], [32 - r + 3, cy + r]], (x, y) => rgb(230 - (y - cy + r) * 2, 196 - (y - cy + r) * 2, 54))
    for (let i = 0; i < 6; i++) p.line(32 - r + p.rnd() * r * 2, cy - r + p.rnd() * r * 2, 32 - r + p.rnd() * r * 2, cy - r + p.rnd() * r * 2, rgb(176, 146, 40))
    p.line(27, cy - 3, 30, cy, rgb(...INK))
    p.line(30, cy - 3, 27, cy, rgb(...INK))
    p.line(35, cy - 3, 38, cy, rgb(...INK))
    p.line(38, cy - 3, 35, cy, rgb(...INK))
    p.outline()
    return p.t
  }
  const top = 14
  // Paper wings.
  const up = frame === "a" || frame === "attack"
  const wing: RGB = [250, 238, 170]
  if (up) {
    p.poly([[16, top + 10], [2, top - 2], [8, top + 18]], wing)
    p.poly([[48, top + 10], [62, top - 2], [56, top + 18]], wing)
  } else {
    p.poly([[16, top + 14], [3, top + 26], [12, top + 6]], wing)
    p.poly([[48, top + 14], [61, top + 26], [52, top + 6]], wing)
  }
  // The note: a slightly skewed square with a curled corner.
  const lean = frame === "attack" ? 2 : 0
  p.poly([[16 - lean, top], [48 + lean, top + 1], [47 + lean, top + 32], [17 - lean, top + 31]], (x, y) => {
    const k = 1.08 - ((y - top) / 32) * 0.28 + (frame === "pain" ? 0.15 : 0)
    return rgb(note[0] * k, note[1] * k, note[2] * k)
  })
  p.fill(16 - lean, top, 33 + lean * 2, 4, [228, 190, 50])
  p.poly([[47, top + 24], [47, top + 32], [39, top + 32]], [196, 160, 36])
  p.line(39, top + 32, 47, top + 24, rgb(150, 120, 30))
  // Ruled lines.
  for (let r = 0; r < 3; r++) p.fill(20, top + 22 + r * 3, 14 - r * 3, 1, [200, 168, 52])
  // Face.
  if (frame === "pain") {
    p.line(22, top + 9, 27, top + 14, rgb(...INK), 2)
    p.line(27, top + 9, 22, top + 14, rgb(...INK), 2)
    p.line(37, top + 9, 42, top + 14, rgb(...INK), 2)
    p.line(42, top + 9, 37, top + 14, rgb(...INK), 2)
  } else {
    for (const ex of [24, 39]) {
      p.ellipse(ex, top + 12, 4, 3.4, [250, 250, 244])
      p.fill(ex - 1 + (ex < 32 ? 1 : -1), top + 11, 2, 3, [...INK])
    }
    p.line(19, top + 6, 28, top + 9, rgb(...INK), 2)
    p.line(44, top + 6, 35, top + 9, rgb(...INK), 2)
  }
  if (frame === "attack") {
    p.ellipse(32, top + 21, 6, 4, [120, 20, 30])
    for (let x = 27; x < 38; x += 3) p.poly([[x, top + 17], [x + 2, top + 17], [x + 1, top + 20]], [250, 250, 244])
  } else {
    p.line(25, top + 21, 28, top + 19, rgb(...INK), 1)
    p.line(28, top + 19, 32, top + 21, rgb(...INK), 1)
    p.line(32, top + 21, 36, top + 19, rgb(...INK), 1)
    p.line(36, top + 19, 39, top + 21, rgb(...INK), 1)
  }
  p.outline()
  p.shadow(32, 61, 11, 2)
  return p.t
}

function overdue(frame: "a" | "b" | "attack" | "pain" | "die1" | "die2" | "dead"): Tex {
  const p = new Painter(64, 64, 23)
  const coat: RGB = [104, 44, 46]
  const face: RGB = [238, 230, 204]
  if (frame === "dead" || frame === "die2") {
    const y0 = frame === "dead" ? 50 : 44
    p.shadow(32, 61, 16, 2)
    p.poly([[12, 62], [52, 62], [46, y0], [18, y0 + 2]], (x, y) => rgb(coat[0] * 0.8, coat[1] * 0.8, coat[2] * 0.8))
    p.ellipse(40, y0 + 2, 8, 6, [190, 40, 40])
    p.ellipse(40, y0 + 2, 6, 4.5, face)
    p.line(35, y0, 45, y0 + 5, rgb(...INK))
    for (const [gx, gy] of [[18, 58], [50, 57], [27, 60]]) {
      p.ellipse(gx, gy, 2.5, 2.5, [214, 170, 60])
      p.set(gx, gy, rgb(120, 90, 30))
    }
    p.outline()
    return p.t
  }
  const hurt = frame === "pain"
  const sway = frame === "b" ? 1 : 0
  // Legs.
  p.fill(24 + sway, 50, 5, 12, [40, 30, 34])
  p.fill(35 - sway, 50, 5, 12, [40, 30, 34])
  p.fill(22 + sway, 60, 8, 3, [22, 18, 20])
  p.fill(34 - sway, 60, 8, 3, [22, 18, 20])
  // Hunched coat.
  p.poly([[18, 54], [46, 54], [42, 30], [22, 28]], (x, y) => {
    const k = 1.1 - ((y - 28) / 26) * 0.3 - (x > 36 ? 0.12 : 0) + (hurt ? 0.25 : 0)
    return rgb(coat[0] * k, coat[1] * k, coat[2] * k)
  })
  p.line(32, 32, 32, 53, rgb(70, 28, 30))
  for (const by of [36, 42, 48]) p.set(34, by, rgb(214, 180, 90))
  // Arms.
  if (frame === "attack") {
    p.line(42, 34, 50, 18, rgb(80, 34, 36), 3)
    p.ellipse(51, 15, 3, 3, (x, y) => glow(255, 60, 50))
    p.line(51, 18, 51, 23, rgb(200, 200, 210))
  } else {
    p.line(42, 34, 47, 50, rgb(80, 34, 36), 3)
  }
  p.line(22, 34, 16, 49, rgb(80, 34, 36), 3)
  // Clock head with a red rim, ticks and angry eyes.
  p.ellipse(32, 20, 13, 13, [186, 40, 38])
  p.ellipse(32, 20, 10.5, 10.5, hurt ? [255, 255, 250] : face)
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2
    p.set(32 + Math.cos(a) * 9, 20 + Math.sin(a) * 9, rgb(60, 50, 50))
  }
  const hand = frame === "b" ? 0.4 : 0
  p.line(32, 20, 32 + Math.cos(-1.2 + hand) * 7, 20 + Math.sin(-1.2 + hand) * 7, rgb(...INK))
  p.line(32, 20, 32 + Math.cos(0.4) * 5, 20 + Math.sin(0.4) * 5, rgb(...INK))
  p.line(25, 15, 29, 17, rgb(...INK), 2)
  p.line(39, 15, 35, 17, rgb(...INK), 2)
  p.set(27, 18, glow(255, 60, 40))
  p.set(37, 18, glow(255, 60, 40))
  // Alarm bells on top.
  p.ellipse(22, 8, 4, 3, [200, 170, 70])
  p.ellipse(42, 8, 4, 3, [200, 170, 70])
  if (frame === "die1") {
    p.line(24, 12, 38, 28, rgb(...INK))
    p.line(30, 10, 26, 26, rgb(...INK))
    p.tint(0, 0, 64, 64, 0.85)
  }
  p.outline()
  p.shadow(32, 62, 14, 2)
  return p.t
}

function blocker(frame: "a" | "b" | "attack" | "pain" | "die1" | "die2" | "dead"): Tex {
  const p = new Painter(64, 64, 37)
  const steel: RGB = [126, 132, 140]
  if (frame === "dead" || frame === "die2") {
    p.shadow(32, 62, 28, 2)
    const y0 = frame === "dead" ? 46 : 40
    p.grad(4, y0, 56, 15, [150, 156, 164], [84, 88, 96], 4)
    for (const x of [20, 38]) p.fill(x, y0, 1, 15, [60, 64, 70])
    for (let i = 0; i < 12; i++) {
      const x = 2 + p.rnd() * 58
      p.fill(x, 58 + p.rnd() * 4, 5, 2, [238, 236, 228])
    }
    p.outline()
    return p.t
  }
  const hurt = frame === "pain"
  const step = frame === "b" ? 1 : 0
  const tilt = frame === "die1" ? 4 : 0
  // Legs and fists.
  p.fill(20, 54 - step, 7, 9 + step, [52, 54, 60])
  p.fill(37, 54 + step - 1, 7, 9, [52, 54, 60])
  const fistY = frame === "attack" ? 14 : 36
  p.fill(5, fistY, 10, 11, [70, 74, 82], 4)
  p.fill(49, fistY, 10, 11, [70, 74, 82], 4)
  p.fill(10, fistY + 6, 7, 3, [90, 94, 102])
  p.fill(47, fistY + 6, 7, 3, [90, 94, 102])
  // The cabinet.
  p.poly([[15 + tilt, 6], [49 + tilt, 6], [49, 56], [15, 56]], (x, y) => {
    const k = (x < 20 ? 1.15 : x > 44 ? 0.75 : 1) + (hurt ? 0.3 : 0)
    return rgb(steel[0] * k, steel[1] * k, steel[2] * k)
  }, 4)
  p.fill(15 + tilt, 6, 35, 2, [180, 186, 194])
  for (let d = 0; d < 3; d++) {
    const y = 10 + d * 15
    p.fill(18, y, 28, 13, [104, 110, 118])
    p.fill(18, y, 28, 1, [160, 166, 174])
    p.fill(18, y + 12, 28, 1, [70, 74, 80])
    // Label holder.
    p.fill(26, y + 3, 12, 4, [220, 216, 200])
    p.fill(28, y + 4, 7, 1, [120, 110, 100])
  }
  // Eyes: glowing slits in the top drawer's handle.
  p.fill(22, 19, 20, 3, [30, 30, 34])
  p.fill(23, 20, 7, 1, [255, 50, 40], 0, true)
  p.fill(34, 20, 7, 1, [255, 50, 40], 0, true)
  if (frame === "attack") {
    // The middle drawer bursts open: a mouth full of paper.
    p.fill(16, 25, 32, 13, [30, 26, 24])
    for (let x = 18; x < 46; x += 4) p.poly([[x, 25], [x + 3, 25], [x + 1.5, 30]], [240, 238, 228])
    for (let x = 20; x < 46; x += 4) p.poly([[x, 37], [x + 3, 37], [x + 1.5, 33]], [240, 238, 228])
  } else {
    p.fill(28, 31, 8, 2, [60, 64, 70])
  }
  p.outline()
  p.shadow(32, 62, 20, 2)
  return p.t
}

function pin(): Tex {
  const p = new Painter(16, 16, 5)
  p.ellipse(8, 6, 4, 4, (x, y) => glow(255, 70 + (8 - y) * 10, 60))
  p.line(8, 9, 8, 14, rgb(210, 214, 222))
  p.outline()
  return p.t
}

function item(kind: string): Tex {
  const p = new Painter(64, 64, kind.length * 13)
  switch (kind) {
    case "coffee": {
      p.shadow(32, 61, 9, 2)
      p.grad(25, 48, 14, 13, [244, 242, 236], [196, 194, 190])
      p.ellipse(32, 48, 7, 2, [90, 54, 30])
      p.ellipse(41, 54, 3, 4, [244, 242, 236])
      p.ellipse(41, 54, 1.5, 2.5, () => 0)
      p.fill(28, 53, 8, 3, [190, 46, 42])
      for (let i = 0; i < 3; i++) p.line(28 + i * 4, 44, 29 + i * 4 + (i % 2), 36, rgb(236, 236, 240))
      break
    }
    case "medkit": {
      p.shadow(32, 61, 13, 2)
      p.grad(20, 46, 24, 15, [246, 244, 238], [196, 194, 188])
      p.fill(28, 43, 8, 3, [80, 80, 86])
      p.fill(30, 49, 4, 10, [40, 170, 90])
      p.fill(27, 52, 10, 4, [40, 170, 90])
      break
    }
    case "overtime": {
      p.shadow(32, 61, 10, 2)
      p.poly([[24, 46], [40, 46], [43, 61], [21, 61]], (x, y) => (y > 51 ? glow(140 - (y - 51) * 4, 80, 34) : rgb(190, 210, 220)))
      p.fill(23, 42, 18, 4, [30, 30, 34])
      p.fill(25, 40, 14, 2, [230, 120, 40])
      p.line(41, 47, 45, 53, rgb(30, 30, 34), 2)
      p.line(26, 48, 26, 58, rgb(240, 250, 255))
      break
    }
    case "staples": {
      p.shadow(32, 61, 11, 2)
      p.grad(22, 48, 20, 13, [214, 52, 46], [150, 30, 28])
      p.fill(22, 48, 20, 3, [246, 242, 236])
      p.fill(25, 54, 14, 2, [246, 242, 236])
      p.fill(25, 57, 9, 1, [246, 242, 236])
      break
    }
    case "punch": {
      p.shadow(32, 61, 15, 2)
      p.grad(17, 52, 30, 9, [100, 106, 116], [60, 64, 72])
      p.poly([[18, 52], [46, 52], [42, 44], [22, 44]], [150, 156, 166])
      p.fill(22, 44, 20, 2, [200, 206, 214])
      for (const x of [25, 37]) p.ellipse(x, 56, 2, 2, [30, 30, 34])
      break
    }
    case "keycard": {
      p.shadow(32, 61, 11, 2)
      p.line(32, 28, 26, 44, rgb(200, 40, 40), 2)
      p.line(32, 28, 38, 44, rgb(200, 40, 40), 2)
      p.fill(22, 44, 21, 15, [40, 96, 200], 0, true)
      p.fill(22, 44, 21, 3, [250, 250, 255], 0, true)
      p.fill(25, 50, 5, 4, [230, 190, 70], 0, true)
      p.fill(32, 50, 8, 1, [200, 220, 255], 0, true)
      p.fill(32, 53, 6, 1, [200, 220, 255], 0, true)
      break
    }
    case "plant": {
      p.shadow(32, 62, 12, 2)
      p.grad(24, 46, 16, 16, [180, 92, 60], [116, 56, 38])
      p.fill(23, 46, 18, 3, [196, 108, 72])
      const leaf: RGB[] = [[60, 130, 70], [44, 104, 58], [80, 150, 84]]
      for (let i = 0; i < 16; i++) {
        const a = -Math.PI / 2 + (p.rnd() - 0.5) * 2.4
        const len = 14 + p.rnd() * 20
        const ex = 32 + Math.cos(a) * len
        const ey = 46 + Math.sin(a) * len
        const c = leaf[i % 3]
        p.line(32, 46, ex, ey, rgb(c[0], c[1], c[2]), 2)
        p.ellipse(ex, ey, 3, 2, c)
      }
      break
    }
    case "cooler": {
      p.shadow(32, 62, 12, 2)
      p.grad(22, 34, 20, 28, [234, 234, 230], [170, 170, 166])
      p.fill(26, 42, 4, 3, [60, 120, 220])
      p.fill(34, 42, 4, 3, [220, 60, 60])
      p.ellipse(32, 20, 11, 14, (x, y) => rgb(120 + (32 - x) * 3, 180 + (32 - x) * 2, 236, 255))
      p.fill(27, 8, 10, 4, [70, 120, 200])
      p.line(26, 14, 26, 28, rgb(220, 240, 255))
      break
    }
    case "lamp": {
      p.shadow(32, 62, 9, 2)
      p.fill(31, 16, 2, 44, [50, 50, 54])
      p.fill(26, 59, 12, 3, [40, 40, 44])
      p.poly([[22, 16], [42, 16], [38, 4], [26, 4]], (x, y) => glow(255, 226 - y * 2, 160))
      break
    }
    case "papers": {
      for (let i = 0; i < 7; i++) {
        const x = 16 + p.rnd() * 24
        const y = 55 + p.rnd() * 6
        p.poly([[x, y], [x + 12, y - 1], [x + 13, y + 3], [x + 1, y + 4]], [236 - i * 4, 234 - i * 4, 226 - i * 4])
        p.fill(x + 3, y + 1, 6, 1, [140, 140, 150])
      }
      break
    }
  }
  p.outline()
  return p.t
}

// ---------------------------------------------------------------- weapons (first person)

const SKIN: RGB = [216, 170, 130]
const SLEEVE: RGB = [46, 58, 92]

/** A gloveless fist seen from behind: sleeve, cuff, back of the hand, four finger rolls and a thumb. */
function fist(p: Painter, cx: number, cy: number, flip = false) {
  const s = flip ? -1 : 1
  const skin = (k: number) => rgb(SKIN[0] * k, SKIN[1] * k, SKIN[2] * k)
  // Sleeve from the bottom corner.
  p.poly([[cx + 4 * s, cy + 8], [cx + 40 * s, cy + 2], [cx + 52 * s, cy + 40], [cx + 2 * s, cy + 40]], (x, y) => {
    const k = 0.8 + ((x - cx) * s) / 120
    return rgb(SLEEVE[0] * k, SLEEVE[1] * k, SLEEVE[2] * k)
  })
  p.line(cx + 8 * s, cy + 14, cx + 30 * s, cy + 30, rgb(36, 44, 70), 2)
  p.poly([[cx + 2 * s, cy + 6], [cx + 38 * s, cy], [cx + 40 * s, cy + 5], [cx + 3 * s, cy + 11]], [226, 228, 232], 3)
  // Back of the hand.
  p.ellipse(cx + 16 * s, cy - 6, 17, 11, (x, y) => skin(1.08 - ((y - cy + 17) / 22) * 0.3 - (((x - cx) * s) / 40) * 0.12))
  // Finger rolls, wrapping towards the middle of the screen.
  for (let i = 0; i < 4; i++) {
    const fy = cy - 14 + i * 6
    const fx = cx - 4 * s + i * 1 * s
    p.ellipse(fx, fy, 8, 3.6, (x, y) => skin(1.1 - ((y - fy + 3.6) / 7.2) * 0.35))
    p.line(fx - 6 * s, fy + 3, fx + 6 * s, fy + 3, skin(0.66))
  }
  // Knuckles and thumb.
  for (let i = 0; i < 4; i++) p.set(cx + (6 + i * 1) * s, cy - 15 + i * 6, skin(1.2))
  p.ellipse(cx + 28 * s, cy - 14, 5, 9, (x, y) => skin(1 - ((y - cy + 23) / 18) * 0.3))
  p.ellipse(cx + 28 * s, cy - 21, 3, 2, [236, 206, 186])
}

function stapler(firing: boolean): Tex {
  const p = new Painter(128, 96, 3)
  const press = firing ? 4 : 0
  // Base plate, receding towards the front.
  p.poly([[28, 96], [100, 96], [78, 42], [50, 42]], (x, y) => rgb(70 - (96 - y) * 0.35, 72 - (96 - y) * 0.35, 80 - (96 - y) * 0.3))
  p.line(28, 95, 50, 42, rgb(120, 124, 134))
  // Top arm: glossy charcoal with a highlight band and a rounded back end.
  const arm = (x: number, y: number) => {
    const mid = 64 - (y - 40) * 0.02
    const band = Math.abs(x - (mid - 8 - (y - 40) * 0.12)) < 2.5 ? 46 : 0
    const k = 1 - (y - 40) * 0.004
    return rgb((34 + band) * k, (34 + band) * k, (42 + band) * k)
  }
  p.poly([[34, 88 - press], [94, 88 - press], [75, 38 + press], [53, 38 + press]], arm)
  p.ellipse(64, 88 - press, 30, 8, arm)
  // Brand stripe and the chrome magazine at the front.
  p.poly([[54, 58 + press], [74, 58 + press], [75, 62 + press], [53, 62 + press]], [196, 44, 40])
  p.poly([[53, 38 + press], [75, 38 + press], [72, 31 + press], [56, 31 + press]], (x, y) => rgb(170 + ((x + y) % 3) * 20, 176 + ((x + y) % 3) * 18, 186))
  p.line(56, 31 + press, 72, 31 + press, rgb(240, 244, 250))
  if (firing) {
    p.ellipse(64, 22, 10, 6, (x, y, d) => glow(255, 250 - d * 50, 210 - d * 110))
    p.line(59, 8, 69, 8, glow(255, 255, 255))
    p.line(59, 8, 59, 11, glow(255, 255, 255))
    p.line(69, 8, 69, 11, glow(255, 255, 255))
  }
  fist(p, 82, 80 - press)
  p.outline()
  return p.t
}

function holePunch(firing: boolean): Tex {
  const p = new Painter(128, 96, 4)
  const press = firing ? 6 : 0
  p.grad(26, 68, 76, 28, [100, 106, 116], [52, 56, 64])
  p.fill(26, 68, 76, 2, [140, 146, 156])
  p.poly([[26, 68], [102, 68], [92, 46 + press], [36, 46 + press]], (x, y) => rgb(150 + (y < 50 + press ? 50 : 0), 156 + (y < 50 + press ? 50 : 0), 170 + (y < 50 + press ? 40 : 0)))
  p.poly([[44, 60 + press / 2], [84, 60 + press / 2], [82, 64], [46, 64]], [196, 44, 40])
  for (const x of [48, 80]) p.ellipse(x, 80, 5, 3, [22, 22, 26])
  if (firing) {
    const r = mulberry32(9)
    for (let i = 0; i < 28; i++) {
      const x = 36 + r() * 56
      const y = 4 + r() * 40
      p.ellipse(x, y, 1.8, 1.8, i % 3 ? [244, 242, 232] : [214, 182, 120])
    }
  }
  fist(p, 20, 82 - press, true)
  fist(p, 108, 82 - press)
  p.outline()
  return p.t
}

// ---------------------------------------------------------------- the set

export type Art = {
  walls: Map<number, Tex>
  /** Second animation frame for some wall ids (server rack LEDs). */
  wallsAlt: Map<number, Tex>
  /** Extra looks for some wall ids, picked per cell so long runs don't repeat. */
  variants: Map<number, Tex[]>
  floors: Tex[]
  ceiling: Tex
  lightPanel: Tex
  sprites: Record<string, Tex>
  weapons: { stapler: Tex; staplerFire: Tex; punch: Tex; punchFire: Tex }
}

export function makeArt(): Art {
  const walls = new Map<number, Tex>([
    [1, officeWall(101)],
    [2, cubicle(202)],
    [3, rack(303, 0)],
    [4, shelf(404)],
    [5, lift(505)],
    [6, posterWall("ship", 606)],
    [7, posterWall("focus", 707)],
    [8, pipes(808)],
    [10, door(1010)],
    [11, keyDoor(1111)],
    [12, jamb(1212)],
  ])
  const wallsAlt = new Map<number, Tex>([[3, rack(303, 1)]])
  const variants = new Map<number, Tex[]>([
    [1, [walls.get(1)!, officeWall(111), officeWall(123)]],
    [4, [walls.get(4)!, shelf(414), shelf(424), shelf(434)]],
    [2, [walls.get(2)!, cubicle(212)]],
  ])
  const sprites: Record<string, Tex> = { pin: pin() }
  const frames = ["a", "b", "attack", "pain", "die1", "die2", "dead"] as const
  for (const f of frames) {
    sprites[`stray-${f}`] = stray(f)
    sprites[`overdue-${f}`] = overdue(f)
    sprites[`blocker-${f}`] = blocker(f)
  }
  for (const k of ["coffee", "medkit", "overtime", "staples", "punch", "keycard", "plant", "cooler", "lamp", "papers"]) sprites[k] = item(k)
  return {
    walls,
    wallsAlt,
    variants,
    floors: [carpet(1), lino(2), concrete(3)],
    ceiling: ceiling(4),
    lightPanel: lightPanel(5),
    sprites,
    weapons: { stapler: stapler(false), staplerFire: stapler(true), punch: holePunch(false), punchFire: holePunch(true) },
  }
}
