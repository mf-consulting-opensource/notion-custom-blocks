// A 5x7 bitmap font drawn for this game, proportional, upper case only. Draws straight into a pixel buffer.

const G: Record<string, string> = {
  A: "01110 10001 10001 11111 10001 10001 10001",
  B: "11110 10001 10001 11110 10001 10001 11110",
  C: "01110 10001 10000 10000 10000 10001 01110",
  D: "11110 10001 10001 10001 10001 10001 11110",
  E: "11111 10000 10000 11110 10000 10000 11111",
  F: "11111 10000 10000 11110 10000 10000 10000",
  G: "01110 10001 10000 10111 10001 10001 01111",
  H: "10001 10001 10001 11111 10001 10001 10001",
  I: "111 010 010 010 010 010 111",
  J: "00111 00010 00010 00010 00010 10010 01100",
  K: "10001 10010 10100 11000 10100 10010 10001",
  L: "10000 10000 10000 10000 10000 10000 11111",
  M: "10001 11011 10101 10101 10001 10001 10001",
  N: "10001 10001 11001 10101 10011 10001 10001",
  O: "01110 10001 10001 10001 10001 10001 01110",
  P: "11110 10001 10001 11110 10000 10000 10000",
  Q: "01110 10001 10001 10001 10101 10010 01101",
  R: "11110 10001 10001 11110 10100 10010 10001",
  S: "01111 10000 10000 01110 00001 00001 11110",
  T: "11111 00100 00100 00100 00100 00100 00100",
  U: "10001 10001 10001 10001 10001 10001 01110",
  V: "10001 10001 10001 10001 10001 01010 00100",
  W: "10001 10001 10001 10101 10101 10101 01010",
  X: "10001 10001 01010 00100 01010 10001 10001",
  Y: "10001 10001 10001 01010 00100 00100 00100",
  Z: "11111 00001 00010 00100 01000 10000 11111",
  "0": "01110 10001 10011 10101 11001 10001 01110",
  "1": "010 110 010 010 010 010 111",
  "2": "01110 10001 00001 00010 00100 01000 11111",
  "3": "11111 00010 00100 00010 00001 10001 01110",
  "4": "00010 00110 01010 10010 11111 00010 00010",
  "5": "11111 10000 11110 00001 00001 10001 01110",
  "6": "00110 01000 10000 11110 10001 10001 01110",
  "7": "11111 00001 00010 00100 01000 01000 01000",
  "8": "01110 10001 10001 01110 10001 10001 01110",
  "9": "01110 10001 10001 01111 00001 00010 01100",
  ".": "0 0 0 0 0 1 1",
  ",": "00 00 00 00 01 01 10",
  ":": "0 1 1 0 1 1 0",
  "!": "1 1 1 1 1 0 1",
  "?": "01110 10001 00001 00010 00100 00000 00100",
  "'": "1 1 0 0 0 0 0",
  "-": "0000 0000 0000 1111 0000 0000 0000",
  "/": "00001 00010 00010 00100 01000 01000 10000",
  "+": "00000 00100 00100 11111 00100 00100 00000",
  "(": "01 10 10 10 10 10 01",
  ")": "10 01 01 01 01 01 10",
  "%": "11000 11001 00010 00100 01000 10011 00011",
  "#": "01010 01010 11111 01010 11111 01010 01010",
  ">": "1000 0100 0010 0001 0010 0100 1000",
  "<": "0001 0010 0100 1000 0100 0010 0001",
  "=": "0000 0000 1111 0000 1111 0000 0000",
  "*": "000 000 010 111 010 000 000",
  " ": "000 000 000 000 000 000 000",
}

type Glyph = { w: number; rows: number[] }
const GLYPHS = new Map<string, Glyph>()
for (const [ch, def] of Object.entries(G)) {
  const parts = def.split(" ")
  GLYPHS.set(ch, { w: parts[0].length, rows: parts.map(r => parseInt(r, 2)) })
}

export const FONT_H = 7

export function textWidth(text: string, scale = 1): number {
  let w = 0
  for (const ch of text) w += ((GLYPHS.get(ch) ?? GLYPHS.get("?")!).w + 1) * scale
  return Math.max(0, w - scale)
}

export type Target = { w: number; h: number; px: Uint32Array }

/** Draws text with its top-left at (x, y). `shadow` draws a 1-scale drop shadow first. */
export function drawText(t: Target, text: string, x: number, y: number, color: number, scale = 1, shadow?: number): number {
  if (shadow !== undefined) drawText(t, text, x + scale, y + scale, shadow, scale)
  let cx = Math.round(x)
  const y0 = Math.round(y)
  for (const ch of text) {
    const g = GLYPHS.get(ch) ?? GLYPHS.get("?")!
    for (let r = 0; r < 7; r++) {
      const bits = g.rows[r]
      for (let c = 0; c < g.w; c++) {
        if (!(bits & (1 << (g.w - 1 - c)))) continue
        for (let sy = 0; sy < scale; sy++) {
          const py = y0 + r * scale + sy
          if (py < 0 || py >= t.h) continue
          for (let sx = 0; sx < scale; sx++) {
            const px = cx + c * scale + sx
            if (px >= 0 && px < t.w) t.px[py * t.w + px] = color
          }
        }
      }
    }
    cx += (g.w + 1) * scale
  }
  return cx
}

export function drawTextCentered(t: Target, text: string, cx: number, y: number, color: number, scale = 1, shadow?: number) {
  drawText(t, text, Math.round(cx - textWidth(text, scale) / 2), y, color, scale, shadow)
}

/** The glyph bitmap, for effects such as the extruded title logo. */
export function glyphMask(text: string, scale: number): { w: number; h: number; on: Uint8Array } {
  const w = textWidth(text, scale)
  const h = 7 * scale
  const on = new Uint8Array(w * h)
  const t: Target = { w, h, px: new Uint32Array(w * h) }
  drawText(t, text, 0, 0, 1, scale)
  for (let i = 0; i < on.length; i++) on[i] = t.px[i] ? 1 : 0
  return { w, h, on }
}
