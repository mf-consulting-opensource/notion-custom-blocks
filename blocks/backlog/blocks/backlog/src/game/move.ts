// Circle-ish (axis-aligned box) movement against solid grid cells, one axis at a time so walls slide.

export type Solid = (cellX: number, cellY: number) => boolean

/** True when a box of half-size r centred at (x, y) overlaps no solid cell. */
export function fits(solid: Solid, x: number, y: number, r: number): boolean {
  const x0 = Math.floor(x - r)
  const x1 = Math.floor(x + r)
  const y0 = Math.floor(y - r)
  const y1 = Math.floor(y + r)
  for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) if (solid(cx, cy)) return false
  return true
}

/**
 * Moves by (dx, dy), x first then y, so a blocked axis is dropped and the other one slides along the wall.
 * Long moves are split into steps smaller than r, so nothing tunnels through a wall.
 */
export function slide(solid: Solid, x: number, y: number, dx: number, dy: number, r: number): { x: number; y: number; blockedX: boolean; blockedY: boolean } {
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / (r * 0.5)))
  const sx = dx / steps
  const sy = dy / steps
  let blockedX = false
  let blockedY = false
  for (let i = 0; i < steps; i++) {
    if (!blockedX) {
      if (fits(solid, x + sx, y, r)) x += sx
      else blockedX = true
    }
    if (!blockedY) {
      if (fits(solid, x, y + sy, r)) y += sy
      else blockedY = true
    }
  }
  return { x, y, blockedX, blockedY }
}
