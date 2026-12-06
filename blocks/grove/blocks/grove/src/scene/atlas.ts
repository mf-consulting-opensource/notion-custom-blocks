// Leaf, blossom and flower shapes, painted once into a texture.
// Red is light and dark between leaves, green marks blossom hearts, alpha is the outline.
import type { Species } from "../grove.ts"
import { rng, type Rng } from "./math.ts"

export const CELLS = 4
const SIZE = 256
export const CELL: Record<Species | "seedling" | "daisy" | "bell", number> = {
  Hollin: 0, Emberel: 1, Morrowbloom: 2, Fennspire: 3, Silverlin: 4, Veilwood: 5, seedling: 6, daisy: 7, bell: 8,
}

type Ctx = CanvasRenderingContext2D
const tone = (v: number, heart = 0) => `rgb(${Math.round(v * 255)},${Math.round(heart * 255)},0)`

function oval(c: Ctx, x: number, y: number, l: number, w: number, a: number, v: number, vein = true) {
  c.save()
  c.translate(x, y)
  c.rotate(a)
  c.beginPath()
  c.moveTo(0, 0)
  c.bezierCurveTo(l * 0.3, -w, l * 0.75, -w * 0.8, l, 0)
  c.bezierCurveTo(l * 0.75, w * 0.8, l * 0.3, w, 0, 0)
  c.fillStyle = tone(v)
  c.fill()
  if (vein) {
    c.beginPath()
    c.moveTo(l * 0.08, 0)
    c.lineTo(l * 0.9, 0)
    c.strokeStyle = tone(v * 0.8)
    c.lineWidth = Math.max(1, w * 0.12)
    c.stroke()
  }
  c.restore()
}

function star(c: Ctx, x: number, y: number, s: number, a: number, v: number) {
  c.save()
  c.translate(x, y)
  c.rotate(a)
  c.beginPath()
  const points = 5
  for (let i = 0; i < points; i++) {
    const at = ((i - 2) / points) * 5.1
    const l = s * (1 - Math.abs(i - 2) * 0.14)
    c.lineTo(Math.cos(at - 0.5) * s * 0.36, Math.sin(at - 0.5) * s * 0.36)
    c.lineTo(Math.cos(at - 0.16) * l * 0.72, Math.sin(at - 0.16) * l * 0.72)
    c.lineTo(Math.cos(at) * l, Math.sin(at) * l)
    c.lineTo(Math.cos(at + 0.16) * l * 0.72, Math.sin(at + 0.16) * l * 0.72)
  }
  c.lineTo(Math.cos(2.5) * s * 0.36, Math.sin(2.5) * s * 0.36)
  c.lineTo(-s * 0.2, 0)
  c.closePath()
  c.fillStyle = tone(v)
  c.fill()
  c.restore()
}

function blossom(c: Ctx, x: number, y: number, s: number, a: number, v: number, petals = 5, heart = 0.24) {
  c.save()
  c.translate(x, y)
  c.rotate(a)
  for (let i = 0; i < petals; i++) {
    c.save()
    c.rotate((i / petals) * Math.PI * 2)
    c.beginPath()
    c.ellipse(s * 0.56, 0, s * 0.48, s * (petals > 6 ? 0.2 : 0.36), 0, 0, 7)
    c.fillStyle = tone(v * (0.93 + (i % 2) * 0.07))
    c.fill()
    c.restore()
  }
  c.beginPath()
  c.arc(0, 0, s * heart, 0, 7)
  c.fillStyle = tone(v, 1)
  c.fill()
  c.restore()
}

/** Fills a disc with leaves, back to front, darker ones first. */
function cluster(r: Rng, n: number, draw: (x: number, y: number, a: number, v: number) => void, reach = 0.33) {
  for (let i = 0; i < n; i++) {
    const a = r() * 6.283
    const d = Math.sqrt(r()) * SIZE * reach
    draw(SIZE / 2 + Math.cos(a) * d, SIZE / 2 + Math.sin(a) * d, a + r.range(-0.9, 0.9), 0.55 + 0.45 * (i / n) * r.range(0.8, 1))
  }
}

export function paintAtlas(): HTMLCanvasElement {
  const canvas = document.createElement("canvas")
  canvas.width = canvas.height = CELLS * SIZE
  const c = canvas.getContext("2d")!
  c.lineCap = "round"
  const r = rng(77)
  const paint: Record<number, () => void> = {
    [CELL.Hollin]: () => cluster(r, 30, (x, y, a, v) => oval(c, x, y, 46, 15, a, v)),
    [CELL.Emberel]: () => cluster(r, 17, (x, y, a, v) => star(c, x, y, 38, a, v), 0.32),
    [CELL.Morrowbloom]: () => cluster(r, 26, (x, y, a, v) => blossom(c, x, y, r.range(17, 25), a, v), 0.37),
    [CELL.Silverlin]: () => cluster(r, 22, (x, y, a, v) => oval(c, x, y, 34, 14, a, v), 0.37),
    [CELL.Veilwood]: () => {
      c.strokeStyle = tone(0.6)
      c.lineWidth = 3
      for (const x0 of [0.3, 0.5, 0.7]) {
        c.beginPath()
        c.moveTo(SIZE * x0, 0)
        c.quadraticCurveTo(SIZE * (x0 + 0.05), SIZE / 2, SIZE * x0, SIZE)
        c.stroke()
        for (let y = 4; y < SIZE - 34; y += 15) {
          const s = (y / 15) % 2 < 1 ? 1 : -1
          oval(c, SIZE * x0, y, 50, 7.5, Math.PI / 2 - s * r.range(0.3, 0.62), r.range(0.62, 1))
        }
      }
    },
    [CELL.Fennspire]: () => {
      c.lineWidth = 4.5
      for (let b = 0; b < 7; b++) {
        const a = Math.PI / 2 + (b - 3) * 0.33
        const l = SIZE * (0.8 - Math.abs(b - 3) * 0.07)
        const x0 = SIZE / 2, y0 = SIZE * 0.1
        for (let t = 0.06; t < 1; t += 0.05)
          for (const s of [-1, 1]) {
            const x = x0 + Math.cos(a) * l * t, y = y0 + Math.sin(a) * l * t
            const n = 26 * (1 - t * 0.55)
            c.beginPath()
            c.moveTo(x, y)
            c.lineTo(x + Math.cos(a + s * 0.65) * n, y + Math.sin(a + s * 0.65) * n)
            c.strokeStyle = tone(0.5 + 0.5 * t * r.range(0.75, 1))
            c.stroke()
          }
      }
    },
    [CELL.seedling]: () => oval(c, SIZE * 0.08, SIZE / 2, SIZE * 0.84, SIZE * 0.32, 0, 0.95),
    [CELL.daisy]: () => blossom(c, SIZE / 2, SIZE / 2, SIZE * 0.44, 0, 1, 11, 0.26),
    [CELL.bell]: () => {
      for (let i = 0; i < 9; i++) oval(c, SIZE / 2 + (i % 2 ? 6 : -6), SIZE * 0.1 + i * 22, 46, 15, i % 2 ? 0.6 : Math.PI - 0.6, 0.65 + i * 0.035, false)
    },
  }
  for (const [cell, f] of Object.entries(paint)) {
    c.save()
    c.translate((+cell % CELLS) * SIZE, Math.floor(+cell / CELLS) * SIZE)
    c.beginPath()
    c.rect(3, 3, SIZE - 6, SIZE - 6)
    c.clip()
    f()
    c.restore()
  }
  return canvas
}
