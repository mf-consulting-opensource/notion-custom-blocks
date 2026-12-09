// Software renderer: floor/ceiling casting, textured walls, billboards, weapon. Writes into a Uint32 frame.

import { type Art, EMISSIVE, type Tex } from "./art.ts"
import type { Level } from "./map.ts"
import { castRay, type GridView, lineOfSight } from "./raycast.ts"
import type { Actor, World } from "./world.ts"

export type Frame = { w: number; h: number; px: Uint32Array }
export type Camera = { x: number; y: number; angle: number; /** vertical shift in pixels (head-bob) */ bob: number }

type Lamp = { x: number; y: number; r: number; g: number; b: number; power: number; flicker: boolean }

const FOG: [number, number, number] = [7, 9, 11]
const AMBIENT: [number, number, number] = [0.16, 0.17, 0.2]

/** Light colours per area of the level, by cell. */
function lampColour(level: Level, x: number, y: number): [number, number, number, number] {
  if (x >= 20 && x <= 32 && y >= 4 && y <= 7) return [0.6, 0.82, 1.15, 0.85] // server corridor: cold
  if (x >= 2 && x <= 7 && y >= 20 && y <= 24) return [1.2, 1.02, 0.76, 1] // break room: warm
  if (x >= 28 && y >= 22) return [0.7, 1.15, 0.85, 0.95] // lift lobby: green from the sign
  if (x >= 9 && x <= 20 && y >= 15 && y <= 21) return [1.12, 0.9, 0.62, 0.8] // facilities: amber
  if (level.floor[y * level.width + x] === 1 && x >= 22) return [1.0, 0.98, 0.86, 1] // records hall
  return [0.96, 1.02, 0.98, 1]
}

export const FLICKER_CELL = { x: 4, y: 14 }

export function flickerLevel(time: number): number {
  // Mostly on, with bursts of stutter every few seconds.
  const cycle = time % 5.3
  if (cycle < 0.9) {
    const s = Math.sin(time * 53) * Math.sin(time * 17.3)
    return s > 0.1 ? 1 : 0.12
  }
  return 0.94 + Math.sin(time * 120) * 0.03
}

export type Renderer = {
  draw(frame: Frame, world: World, cam: Camera, time: number, viewH: number, opts: { reducedMotion: boolean; weapon?: boolean }): void
  /** Light (0..~1.4, RGB) at a world position. */
  light(x: number, y: number): [number, number, number]
}

export function createRenderer(art: Art, level: Level, grid: GridView): Renderer {
  const W = level.width
  const H = level.height
  const isLight = new Uint8Array(W * H)
  const lamps: Lamp[] = []
  for (const l of level.lights) {
    isLight[l.y * W + l.x] = 1
    const [r, g, b, power] = lampColour(level, l.x, l.y)
    lamps.push({ x: l.x + 0.5, y: l.y + 0.5, r, g, b, power, flicker: l.x === FLICKER_CELL.x && l.y === FLICKER_CELL.y })
  }
  // Light at cell centres (corners of the bilinear grid are cell centres). Lights don't shine through walls.
  const base = new Float32Array(W * H * 3)
  const flick = new Float32Array(W * H * 3)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 3
    base[i] = AMBIENT[0]
    base[i + 1] = AMBIENT[1]
    base[i + 2] = AMBIENT[2]
    if (level.cells[y * W + x] !== 0) continue
    for (const l of lamps) {
      const d = Math.hypot(l.x - (x + 0.5), l.y - (y + 0.5))
      if (d > 3.2) continue
      if (d > 0.5 && !lineOfSight(grid, l.x, l.y, x + 0.5, y + 0.5)) continue
      const k = l.power * 0.78 * Math.pow(Math.max(0, 1 - d / 3.2), 2)
      const target = l.flicker ? flick : base
      target[i] += k * l.r
      target[i + 1] += k * l.g
      target[i + 2] += k * l.b
    }
  }
  // Wall cells take the light of their brightest open neighbour so faces are lit like the room in front.
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (level.cells[y * W + x] === 0) continue
    const i = (y * W + x) * 3
    let best = -1
    for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
      if (nx < 0 || ny < 0 || nx >= W || ny >= H || level.cells[ny * W + nx] !== 0) continue
      const j = (ny * W + nx) * 3
      if (base[j] + base[j + 1] > best) {
        best = base[j] + base[j + 1]
        for (let c = 0; c < 3; c++) {
          base[i + c] = base[j + c]
          flick[i + c] = flick[j + c]
        }
      }
    }
  }
  const lm = new Float32Array(W * H * 3)

  const sample = (x: number, y: number, out: Float32Array, o: number) => {
    const fx = x - 0.5
    const fy = y - 0.5
    let x0 = Math.floor(fx)
    let y0 = Math.floor(fy)
    const tx = fx - x0
    const ty = fy - y0
    if (x0 < 0) x0 = 0
    if (y0 < 0) y0 = 0
    const x1 = x0 + 1 < W ? x0 + 1 : x0
    const y1 = y0 + 1 < H ? y0 + 1 : y0
    const a = (y0 * W + x0) * 3
    const b = (y0 * W + x1) * 3
    const c = (y1 * W + x0) * 3
    const d = (y1 * W + x1) * 3
    for (let k = 0; k < 3; k++) {
      const top = lm[a + k] + (lm[b + k] - lm[a + k]) * tx
      const bot = lm[c + k] + (lm[d + k] - lm[c + k]) * tx
      out[o + k] = top + (bot - top) * ty
    }
  }

  let zbuf = new Float32Array(0)
  const L = new Float32Array(3)

  function draw(frame: Frame, world: World, cam: Camera, time: number, viewH: number, opts: { reducedMotion: boolean; weapon?: boolean }) {
    const fl = opts.reducedMotion ? 0.94 : flickerLevel(time)
    for (let i = 0; i < lm.length; i++) lm[i] = base[i] + flick[i] * fl
    const { w: FW, px } = frame
    if (zbuf.length !== FW) zbuf = new Float32Array(FW)
    const focal = viewH * 1.15
    const dirX = Math.cos(cam.angle)
    const dirY = Math.sin(cam.angle)
    const planeLen = FW / 2 / focal
    const planeX = -dirY * planeLen
    const planeY = dirX * planeLen
    const horizon = Math.floor(viewH / 2 + cam.bob)
    const fogK = 0.017

    // ---- floor and ceiling
    const rd0x = dirX - planeX
    const rd0y = dirY - planeY
    const rd1x = dirX + planeX
    const rd1y = dirY + planeY
    const floors = art.floors
    const ceil = art.ceiling.px
    const panel = art.lightPanel.px
    const floorTypes = level.floor
    for (let y = horizon + 1; y < viewH; y++) {
      const rowDist = (0.5 * focal) / (y - horizon + 0.5)
      const stepX = (rowDist * (rd1x - rd0x)) / FW
      const stepY = (rowDist * (rd1y - rd0y)) / FW
      let fx = cam.x + rowDist * rd0x
      let fy = cam.y + rowDist * rd0y
      const fog = 1 / (1 + rowDist * rowDist * fogK)
      const yc = 2 * horizon - y
      const rowF = y * FW
      const rowC = yc * FW
      const ceilOk = yc >= 0 && yc < viewH
      for (let x = 0; x < FW; x++) {
        const cx = fx | 0
        const cy = fy | 0
        const tx = ((fx - cx) * 64) | 0
        const ty = ((fy - cy) * 64) | 0
        const ti = (ty << 6) | tx
        const inside = cx >= 0 && cy >= 0 && cx < W && cy < H
        const cell = inside ? cy * W + cx : 0
        sample(fx, fy, L, 0)
        const ft = inside ? floors[floorTypes[cell]].px[ti] : floors[0].px[ti]
        px[rowF + x] = shade(ft, L[0] * fog, L[1] * fog, L[2] * fog, fog)
        if (ceilOk) {
          if (inside && isLight[cell]) {
            const c = panel[ti]
            const flickering = cx === FLICKER_CELL.x && cy === FLICKER_CELL.y
            px[rowC + x] = c >>> 24 === EMISSIVE ? shade(c, flickering ? fl : 1, flickering ? fl : 1, flickering ? fl : 1, Math.max(fog, 0.55)) : shade(c, L[0] * fog, L[1] * fog, L[2] * fog, fog)
          } else px[rowC + x] = shade(ceil[ti], L[0] * fog * 0.78, L[1] * fog * 0.78, L[2] * fog * 0.8, fog)
        }
        fx += stepX
        fy += stepY
      }
    }
    // Rows above the mirrored ceiling (only when head-bob pushes the horizon down).
    for (let y = 0; y < 2 * horizon - viewH + 1 && y < viewH; y++) px.fill(packFog(), y * FW, y * FW + FW)

    // ---- walls
    const alt = Math.floor(time * 2.2) % 2 === 1
    for (let x = 0; x < FW; x++) {
      const camX = (2 * x) / FW - 1
      const rdx = dirX + planeX * camX
      const rdy = dirY + planeY * camX
      const hit = castRay(grid, cam.x, cam.y, rdx, rdy, 40)
      if (!hit) {
        zbuf[x] = 1e9
        continue
      }
      zbuf[x] = hit.t
      const vs = art.variants.get(hit.tex)
      const tex = (alt && art.wallsAlt.get(hit.tex)) || (vs ? vs[(hit.cellX * 7 + hit.cellY * 13 + hit.side) % vs.length] : art.walls.get(hit.tex)) || art.walls.get(1)!
      const lineH = focal / hit.t
      const top = horizon - lineH / 2
      const y0 = Math.max(0, Math.ceil(top))
      const y1 = Math.min(viewH, Math.ceil(horizon + lineH / 2))
      const tx = Math.min(63, Math.floor(hit.u * 64))
      // Light just in front of the face.
      sample(cam.x + rdx * hit.t * 0.995 - rdx * 0.02, cam.y + rdy * hit.t * 0.995 - rdy * 0.02, L, 0)
      const fog = 1 / (1 + hit.t * hit.t * fogK)
      const sideK = hit.side === 1 ? 0.84 : 1
      const r = L[0] * fog * sideK
      const g = L[1] * fog * sideK
      const b = L[2] * fog * sideK
      const tpx = tex.px
      const texStep = 64 / lineH
      let ty = (y0 - top) * texStep
      for (let y = y0; y < y1; y++) {
        const c = tpx[(((ty | 0) & 63) << 6) | tx]
        px[y * FW + x] = c >>> 24 === EMISSIVE ? shade(c, 1, 1, 1, Math.max(fog, 0.6)) : shade(c, r, g, b, fog)
        ty += texStep
      }
    }

    // ---- sprites
    const invDet = 1 / (planeX * dirY - dirX * planeY)
    type S = { x: number; y: number; tex: Tex; size: number; lift: number; flash: number; depth: number }
    const list: S[] = []
    for (const a of world.actors) list.push({ x: a.x, y: a.y, tex: art.sprites[actorFrame(a)], size: a.kind === "blocker" ? 1.12 : a.kind === "stray" ? 0.78 : 1, lift: a.kind === "stray" && a.state !== "dead" && a.state !== "dying" ? 0.22 + Math.sin(a.anim * 5) * (opts.reducedMotion ? 0.01 : 0.05) : 0, flash: a.flash, depth: 0 })
    for (const it of world.items) if (!it.taken) {
      const bobbing = it.kind === "keycard" || it.kind === "punch"
      list.push({ x: it.x, y: it.y, tex: art.sprites[it.kind], size: it.kind === "plant" || it.kind === "cooler" || it.kind === "lamp" ? 1 : 0.8, lift: bobbing && !opts.reducedMotion ? 0.04 + Math.sin(time * 3) * 0.03 : 0, flash: 0, depth: 0 })
    }
    for (const p of world.pins) list.push({ x: p.x, y: p.y, tex: art.sprites.pin, size: 0.22, lift: 0.4, flash: 0, depth: 0 })
    for (const s of list) {
      const rx = s.x - cam.x
      const ry = s.y - cam.y
      s.depth = invDet * (-planeY * rx + planeX * ry)
    }
    list.sort((a, b) => b.depth - a.depth)
    for (const s of list) {
      if (s.depth < 0.12) continue
      const rx = s.x - cam.x
      const ry = s.y - cam.y
      const tX = invDet * (dirY * rx - dirX * ry)
      const screenX = (FW / 2) * (1 + tX / s.depth)
      const hPx = (focal / s.depth) * s.size
      const wPx = hPx * (s.tex.w / s.tex.h)
      const floorY = horizon + (0.5 * focal) / s.depth
      const bottom = floorY - (s.lift * focal) / s.depth
      const top = bottom - hPx
      const left = screenX - wPx / 2
      const x0 = Math.max(0, Math.ceil(left))
      const x1 = Math.min(FW, Math.ceil(left + wPx))
      const y0 = Math.max(0, Math.ceil(top))
      const y1 = Math.min(viewH, Math.ceil(bottom))
      if (x0 >= x1 || y0 >= y1) continue
      sample(s.x, s.y, L, 0)
      const fog = 1 / (1 + s.depth * s.depth * fogK)
      const lr = Math.max(0.28, L[0]) * fog
      const lg = Math.max(0.28, L[1]) * fog
      const lb = Math.max(0.28, L[2]) * fog
      const tw = s.tex.w
      const th = s.tex.h
      const tpx = s.tex.px
      for (let x = x0; x < x1; x++) {
        if (zbuf[x] <= s.depth) continue
        const tx = Math.min(tw - 1, (((x - left) / wPx) * tw) | 0)
        for (let y = y0; y < y1; y++) {
          const ty = Math.min(th - 1, (((y - top) / hPx) * th) | 0)
          const c = tpx[ty * tw + tx]
          if (!c) continue
          let out = c >>> 24 === EMISSIVE ? shade(c, 1, 1, 1, Math.max(fog, 0.6)) : shade(c, lr, lg, lb, fog)
          if (s.flash > 0) out = blend(out, 0xffffffff, s.flash * 0.7)
          px[y * FW + x] = out
        }
      }
    }

    // ---- weapon
    const p = world.player
    if (!p.dead && opts.weapon !== false) {
      const tex = p.weapon === "punch" ? (p.fireAnim > 0.45 ? art.weapons.punchFire : art.weapons.punch) : p.fireAnim > 0.5 ? art.weapons.staplerFire : art.weapons.stapler
      const k = (viewH / 96) * 0.66
      const sway = opts.reducedMotion ? 0 : Math.sin(p.bob) * 5 * p.moving
      const lift = opts.reducedMotion ? 0 : Math.abs(Math.cos(p.bob)) * 4 * p.moving
      const kick = p.fireAnim * (opts.reducedMotion ? 2 : 6)
      const ww = tex.w * k
      const wh = tex.h * k
      const left = FW / 2 - ww / 2 + sway + (p.weapon === "punch" ? 0 : ww * 0.12)
      const top = viewH - wh + lift + kick
      sample(cam.x, cam.y, L, 0)
      const lr = Math.max(0.5, Math.min(1.15, L[0] + 0.15))
      const lg = Math.max(0.5, Math.min(1.15, L[1] + 0.15))
      const lb = Math.max(0.5, Math.min(1.15, L[2] + 0.15))
      for (let y = Math.max(0, Math.ceil(top)); y < viewH; y++) {
        const ty = Math.min(tex.h - 1, (((y - top) / wh) * tex.h) | 0)
        for (let x = Math.max(0, Math.ceil(left)); x < Math.min(FW, left + ww); x++) {
          const tx = Math.min(tex.w - 1, (((x - left) / ww) * tex.w) | 0)
          const c = tex.px[ty * tex.w + tx]
          if (!c) continue
          px[y * FW + x] = c >>> 24 === EMISSIVE ? c | 0xff000000 : shade(c, lr, lg, lb, 1)
        }
      }
    }
  }

  return {
    draw,
    light(x, y) {
      const out = new Float32Array(3)
      sample(x, y, out, 0)
      return [out[0], out[1], out[2]]
    },
  }
}

function packFog() {
  return (0xff000000 | (FOG[2] << 16) | (FOG[1] << 8) | FOG[0]) >>> 0
}

/** Texel times light, faded towards the fog colour by (1 - fog). */
function shade(c: number, r: number, g: number, b: number, fog: number): number {
  // Soft shoulder so bright pools don't burn out to flat colour.
  if (r > 0.9) r = 0.9 + (r - 0.9) * 0.35
  if (g > 0.9) g = 0.9 + (g - 0.9) * 0.35
  if (b > 0.9) b = 0.9 + (b - 0.9) * 0.35
  const f = 1 - fog
  let R = (c & 255) * r + FOG[0] * f
  let G = ((c >>> 8) & 255) * g + FOG[1] * f
  let B = ((c >>> 16) & 255) * b + FOG[2] * f
  if (R > 255) R = 255
  if (G > 255) G = 255
  if (B > 255) B = 255
  return (0xff000000 | (B << 16) | (G << 8) | R) >>> 0
}

export function blend(a: number, b: number, t: number): number {
  const u = 1 - t
  const R = (a & 255) * u + (b & 255) * t
  const G = ((a >>> 8) & 255) * u + ((b >>> 8) & 255) * t
  const B = ((a >>> 16) & 255) * u + ((b >>> 16) & 255) * t
  return (0xff000000 | (B << 16) | (G << 8) | R) >>> 0
}

export function actorFrame(a: Actor): string {
  const k = a.kind
  switch (a.state) {
    case "attack":
      return `${k}-attack`
    case "pain":
      return `${k}-pain`
    case "dying":
      return a.t > 0.25 ? `${k}-die1` : `${k}-die2`
    case "dead":
      return `${k}-dead`
    default: {
      const speed = k === "stray" ? 9 : a.state === "idle" ? 1.5 : 4
      return Math.floor(a.anim * speed) % 2 ? `${k}-b` : `${k}-a`
    }
  }
}
