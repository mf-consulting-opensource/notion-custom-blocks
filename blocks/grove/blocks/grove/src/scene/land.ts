// The lay of the land. A path winds away from you; every day is one step further along it.
// The same two formulas exist in GLSL (shaders.ts, LAND) and must stay identical.
import { rng, type V3 } from "./math.ts"

/** Distance along the path between two days. */
export const DAY = 4.6

export const pathX = (z: number) => 1.5 * Math.sin(z * 0.125 + 0.4) + 4.4 * Math.sin(z * 0.053 + 0.5)

export function height(x: number, z: number): number {
  const away = Math.abs(x - pathX(z))
  const bank = Math.max(0, away - 3)
  return (
    0.34 * Math.sin(x * 0.21 + z * 0.13) + 0.26 * Math.sin(z * 0.19 - x * 0.09) + (bank * bank * 0.016) / (1 + bank * 0.07) - 0.1 * Math.exp(-away * away * 0.9)
  )
}
export const onGround = (x: number, z: number): V3 => [x, height(x, z), z]

export const dayZ = (offset: number) => -offset * DAY

/** Where the nth tree of a day stands. Fixed by day and order, so nothing ever moves. */
export function treeSpot(offset: number, index: number, seed: number): V3 {
  const r = rng(seed ^ 0x51ed)
  // Mostly on the right bank, leaving the left open for sky and words.
  const right = index % 3 !== 1
  const lane = Math.floor(index / 2)
  const z = dayZ(offset) - 1.3 + r.range(-0.9, 0.9) - (index % 2) * 0.9
  const out = right ? 2.8 + lane * 2.9 + r.range(0, 0.9) : 3.5 + lane * 2.8 + r.range(0, 1.1)
  return onGround(pathX(z) + (right ? out : -out), z)
}

export function lampSpot(offset: number): V3 {
  const z = dayZ(offset) + 0.4
  return onGround(pathX(z) + (offset % 2 === 0 ? 1.15 : -1.15), z)
}
