// A simple bot that plays the level with ordinary input through the same simulation.
// Used by the tests (the level can be finished) and, labelled as such, for verification runs.

import { BLOCKING } from "./map.ts"
import { lineOfSight } from "./raycast.ts"
import { type Input, NO_INPUT, type World } from "./world.ts"

type Goal = { x: number; y: number; face?: number; use?: boolean; secret?: boolean }

const GOALS: Goal[] = [
  { x: 17, y: 16 }, // hole punch
  { x: 10, y: 20 }, // keycard
  { x: 22, y: 13, face: Math.PI, use: true, secret: true }, // in front of the shelf
  { x: 19, y: 13, secret: true }, // inside the stash
  { x: 30, y: 23 }, // lift lobby
  { x: 30, y: 24, face: Math.PI / 2, use: true }, // lift doors
]

const HEALTH = new Set(["coffee", "medkit", "overtime"])

export type Autopilot = { input(world: World): Input; goal(): number }

export function createAutopilot(): Autopilot {
  let goal = 0
  let usePulse = false
  let lastX = 0
  let lastY = 0
  let stuckT = 0
  let strafeT = 0
  let strafeDir = 1
  let sinceCheck = 0

  return {
    goal: () => goal,
    input(world) {
      const p = world.player
      const input: Input = { ...NO_INPUT }
      if (p.dead || world.finished) return input
      usePulse = !usePulse

      // 1. Fight whatever can be seen.
      const target = nearestThreat(world)
      if (target) {
        const want = Math.atan2(target.y - p.y, target.x - p.x)
        const diff = wrap(want - p.angle)
        steer(input, diff, 0.02)
        const dist = Math.hypot(target.x - p.x, target.y - p.y)
        input.weapon = p.hasPunch && p.staples >= 2 && dist < 3.5 ? 2 : 1
        const wantWeapon = input.weapon === 2 ? "punch" : "stapler"
        if (Math.abs(diff) < Math.min(0.06, 0.24 / Math.max(dist, 1)) + 0.01 && p.weapon === wantWeapon) input.fire = true
        if (dist < 1.7) input.back = true
        return input
      }

      // 2. Low on health: detour to the nearest reachable coffee or kit.
      let g: Goal | undefined = GOALS[goal]
      if (p.hp < 45) {
        const med = nearestItem(world, it => HEALTH.has(it.kind))
        if (med) g = med
      }
      if (p.staples < 30 && g === GOALS[goal]) {
        const box = nearestItem(world, it => it.kind === "staples")
        if (box) g = box
      }
      if (!g) return input

      const cx = Math.floor(p.x)
      const cy = Math.floor(p.y)
      if (cx === g.x && cy === g.y) {
        const centre = Math.hypot(g.x + 0.5 - p.x, g.y + 0.5 - p.y)
        if (g.face !== undefined) {
          const diff = wrap(g.face - p.angle)
          steer(input, diff, 0.05)
          if (Math.abs(diff) < 0.08 && g.use) input.use = usePulse
          if (g.secret && world.doors.some(d => d.kind === "secret" && d.open > 0)) goal++
          else if (!g.secret && world.finished) goal++
          return input
        }
        if (centre > 0.25) moveTowards(input, p, g.x + 0.5, g.y + 0.5)
        else if (g === GOALS[goal]) goal++
        return input
      }

      const path = findPath(world, cx, cy, g.x, g.y, g.secret === true)
      if (!path || path.length < 2) {
        if (g === GOALS[goal]) goal++
        return input
      }
      const [nx, ny] = path[1]
      const door = world.grid.door(nx, ny)
      if (door && door.open < 0.9) {
        const want = Math.atan2(ny + 0.5 - p.y, nx + 0.5 - p.x)
        const diff = wrap(want - p.angle)
        steer(input, diff, 0.05)
        if (Math.abs(diff) < 0.3) {
          input.use = usePulse
          if (Math.hypot(nx + 0.5 - p.x, ny + 0.5 - p.y) > 1.1) input.forward = true
        }
        return input
      }
      // Aim a little ahead along the path to cut corners less.
      const [tx, ty] = path.length > 2 && clear(world, p.x, p.y, path[2][0] + 0.5, path[2][1] + 0.5) ? path[2] : path[1]
      moveTowards(input, p, tx + 0.5, ty + 0.5)

      // Unstick: if hardly moving for a while, strafe briefly.
      sinceCheck += 1 / 120
      if (strafeT > 0) {
        strafeT -= 1 / 120
        if (strafeDir > 0) input.strafeRight = true
        else input.strafeLeft = true
      }
      if (sinceCheck > 0.8) {
        const moved = Math.hypot(p.x - lastX, p.y - lastY)
        if (moved < 0.1) {
          stuckT += sinceCheck
          strafeT = 0.35
          strafeDir = -strafeDir
        } else stuckT = 0
        lastX = p.x
        lastY = p.y
        sinceCheck = 0
      }
      return input
    },
  }
}

function steer(input: Input, diff: number, dead: number) {
  if (diff > dead) input.turnRight = true
  else if (diff < -dead) input.turnLeft = true
}

function moveTowards(input: Input, p: World["player"], x: number, y: number) {
  const diff = wrap(Math.atan2(y - p.y, x - p.x) - p.angle)
  steer(input, diff, 0.04)
  if (Math.abs(diff) < 0.6) input.forward = true
}

export const wrap = (a: number) => {
  while (a > Math.PI) a -= 2 * Math.PI
  while (a < -Math.PI) a += 2 * Math.PI
  return a
}

function clear(world: World, ax: number, ay: number, bx: number, by: number): boolean {
  // Walkable straight line: sample the segment with the player's width.
  const steps = Math.ceil(Math.hypot(bx - ax, by - ay) / 0.1)
  for (let i = 0; i <= steps; i++) {
    const x = ax + ((bx - ax) * i) / steps
    const y = ay + ((by - ay) * i) / steps
    for (const [ox, oy] of [[0.26, 0.26], [-0.26, 0.26], [0.26, -0.26], [-0.26, -0.26]]) {
      if (blocked(world, Math.floor(x + ox), Math.floor(y + oy), false)) return false
    }
  }
  return true
}

function blocked(world: World, x: number, y: number, allowSecret: boolean): boolean {
  if (world.grid.wall(x, y) !== 0) return true
  const door = world.doorAt.get(y * world.level.width + x)
  if (door) {
    if (door.kind === "key" && !world.player.hasKey) return true
    if (door.kind === "secret" && !allowSecret && door.open < 0.9) return true
  }
  return world.items.some(it => !it.taken && BLOCKING.has(it.kind) && Math.floor(it.x) === x && Math.floor(it.y) === y)
}

export function findPath(world: World, sx: number, sy: number, gx: number, gy: number, allowSecret: boolean): [number, number][] | null {
  const w = world.level.width
  const prev = new Int32Array(w * world.level.height).fill(-1)
  const start = sy * w + sx
  const goal = gy * w + gx
  prev[start] = start
  const queue = [start]
  for (let head = 0; head < queue.length; head++) {
    const i = queue[head]
    if (i === goal) break
    const x = i % w
    const y = (i - x) / w
    for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
      const j = ny * w + nx
      if (nx < 0 || ny < 0 || nx >= w || ny >= world.level.height || prev[j] !== -1) continue
      if (blocked(world, nx, ny, allowSecret)) continue
      prev[j] = i
      queue.push(j)
    }
  }
  if (prev[goal] === -1) return null
  const out: [number, number][] = []
  for (let i = goal; ; i = prev[i]) {
    out.push([i % w, Math.floor(i / w)])
    if (i === start) break
  }
  return out.reverse()
}

function nearestThreat(world: World) {
  const p = world.player
  let best: World["actors"][number] | null = null
  let bestD = Infinity
  for (const a of world.actors) {
    if (a.state === "dead" || a.state === "dying") continue
    const d = Math.hypot(a.x - p.x, a.y - p.y)
    if (d > 11 || d >= bestD) continue
    if (!lineOfSight(world.grid, p.x, p.y, a.x, a.y)) continue
    best = a
    bestD = d
  }
  return best
}

function nearestItem(world: World, test: (it: World["items"][number]) => boolean): Goal | undefined {
  const p = world.player
  let best: Goal | undefined
  let bestLen = 30
  for (const it of world.items) {
    if (it.taken || !test(it)) continue
    const path = findPath(world, Math.floor(p.x), Math.floor(p.y), Math.floor(it.x), Math.floor(it.y), false)
    if (path && path.length < bestLen) {
      bestLen = path.length
      best = { x: Math.floor(it.x), y: Math.floor(it.y) }
    }
  }
  return best
}
