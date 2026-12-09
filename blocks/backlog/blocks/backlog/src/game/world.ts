// The whole simulation: player, doors, enemies, projectiles, pickups. Pure and deterministic for a given input.

import { BLOCKING, buildLevel, ENEMIES, type DoorKind, type Level, type ThingKind, WALL } from "./map.ts"
import { slide } from "./move.ts"
import { castRay, type DoorView, type GridView, lineOfSight } from "./raycast.ts"

export const TEX = { door: 10, keyDoor: 11, secret: WALL.shelf } as const

export type Input = {
  forward: boolean
  back: boolean
  turnLeft: boolean
  turnRight: boolean
  strafeLeft: boolean
  strafeRight: boolean
  fire: boolean
  use: boolean
  weapon: 0 | 1 | 2
  /** Radians to turn this step from dragging (positive turns right). Consumed by the step. */
  look: number
}

export const NO_INPUT: Input = {
  forward: false, back: false, turnLeft: false, turnRight: false, strafeLeft: false, strafeRight: false,
  fire: false, use: false, weapon: 0, look: 0,
}

export type EnemyKind = "stray" | "overdue" | "blocker"
export type ActorState = "idle" | "chase" | "attack" | "pain" | "dying" | "dead"

export type Actor = {
  id: number
  kind: EnemyKind
  x: number
  y: number
  hp: number
  state: ActorState
  /** Time left in the current timed state (attack wind-up, pain, dying). */
  t: number
  cooldown: number
  /** Seconds since spawn, for animation. */
  anim: number
  /** 0..1 white flash after a hit. */
  flash: number
}

export type Door = DoorView & { x: number; y: number; kind: DoorKind; target: 0 | 1; timer: number }
export type Item = { kind: ThingKind; x: number; y: number; taken: boolean }
export type Pin = { x: number; y: number; dx: number; dy: number; alive: boolean; age: number }

export type Weapon = "stapler" | "punch"

export type Player = {
  x: number
  y: number
  angle: number
  hp: number
  staples: number
  weapon: Weapon
  hasPunch: boolean
  hasKey: boolean
  cooldown: number
  /** 0..1, counts down after a shot (weapon recoil sprite). */
  fireAnim: number
  bob: number
  moving: number
  hurt: number
  glow: number
  dead: boolean
}

export type GameEvent =
  | "fire" | "punch" | "empty" | "hit" | "enemyPain" | "enemyDie" | "enemyAttack" | "pin" | "hurt" | "pickup"
  | "key" | "door" | "locked" | "secret" | "exit" | "wake" | "death"

export type World = {
  level: Level
  player: Player
  actors: Actor[]
  items: Item[]
  doors: Door[]
  doorAt: Map<number, Door>
  pins: Pin[]
  time: number
  kills: number
  killsTotal: number
  secrets: number
  secretsTotal: number
  message: { text: string; t: number } | null
  finished: boolean
  events: GameEvent[]
  grid: GridView
  flow: Int16Array
  flowTimer: number
  prevUse: boolean
  rng: () => number
}

const ENEMY_STATS: Record<EnemyKind, { hp: number; speed: number; radius: number; reach: number; damage: number; windup: number; cooldown: number; pain: number }> = {
  stray: { hp: 20, speed: 2.3, radius: 0.28, reach: 0.95, damage: 6, windup: 0.3, cooldown: 0.9, pain: 0.8 },
  overdue: { hp: 40, speed: 1.4, radius: 0.32, reach: 10, damage: 9, windup: 0.45, cooldown: 1.9, pain: 0.6 },
  blocker: { hp: 120, speed: 1.05, radius: 0.42, reach: 1.25, damage: 16, windup: 0.5, cooldown: 1.5, pain: 0.25 },
}
export const enemyRadius = (kind: EnemyKind) => ENEMY_STATS[kind].radius

export const PLAYER = { radius: 0.24, speed: 3.3, turn: 2.7, maxHp: 100, overHp: 150, maxStaples: 200 }
const DOOR_SPEED = 1.8
const DOOR_HOLD = 4
const PIN_SPEED = 6.5
const WAKE_RANGE = 14
const NOISE_STEPS = 12

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function createWorld(level: Level = buildLevel(), seed = 7): World {
  const doors: Door[] = level.doors.map(d => {
    const floorNS = level.cells[(d.y - 1) * level.width + d.x] === 0 && level.cells[(d.y + 1) * level.width + d.x] === 0
    const tex = d.kind === "key" ? TEX.keyDoor : d.kind === "secret" ? TEX.secret : TEX.door
    return { ...d, axis: floorNS ? "x" : "y", open: 0, target: 0, timer: 0, tex }
  })
  const doorAt = new Map(doors.map(d => [d.y * level.width + d.x, d]))
  const actors: Actor[] = []
  const items: Item[] = []
  for (const th of level.things) {
    if (ENEMIES.has(th.kind)) {
      const kind = th.kind as EnemyKind
      actors.push({ id: actors.length, kind, x: th.x + 0.5, y: th.y + 0.5, hp: ENEMY_STATS[kind].hp, state: "idle", t: 0, cooldown: 0.5, anim: actors.length * 0.37, flash: 0 })
    } else items.push({ kind: th.kind, x: th.x + 0.5, y: th.y + 0.5, taken: false })
  }
  const grid: GridView = {
    width: level.width,
    height: level.height,
    wall: (x, y) => (x < 0 || y < 0 || x >= level.width || y >= level.height ? WALL.office : level.cells[y * level.width + x]),
    door: (x, y) => doorAt.get(y * level.width + x),
  }
  const world: World = {
    level, actors, items, doors, doorAt, grid,
    player: {
      x: level.start.x, y: level.start.y, angle: level.start.angle, hp: PLAYER.maxHp, staples: 50, weapon: "stapler",
      hasPunch: false, hasKey: false, cooldown: 0, fireAnim: 0, bob: 0, moving: 0, hurt: 0, glow: 0, dead: false,
    },
    pins: [], time: 0, kills: 0, killsTotal: actors.length, secrets: 0, secretsTotal: 1, message: null, finished: false,
    events: [], flow: new Int16Array(level.width * level.height), flowTimer: 0, prevUse: false, rng: mulberry32(seed),
  }
  computeFlow(world)
  return world
}

// ---------- Solidity ----------

function blockedByThing(world: World, cx: number, cy: number): boolean {
  for (const it of world.items) if (!it.taken && BLOCKING.has(it.kind) && Math.floor(it.x) === cx && Math.floor(it.y) === cy) return true
  return false
}

export function solidForPlayer(world: World, cx: number, cy: number): boolean {
  if (world.grid.wall(cx, cy) !== 0) return true
  const door = world.grid.door(cx, cy)
  if (door && door.open < 0.9) return true
  return blockedByThing(world, cx, cy)
}

// ---------- Flow field towards the player, used by enemies out of sight ----------

export function computeFlow(world: World) {
  const { level, flow } = world
  flow.fill(-1)
  const px = Math.floor(world.player.x)
  const py = Math.floor(world.player.y)
  const queue = [py * level.width + px]
  flow[queue[0]] = 0
  for (let head = 0; head < queue.length; head++) {
    const i = queue[head]
    const x = i % level.width
    const y = (i - x) / level.width
    for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
      if (nx < 0 || ny < 0 || nx >= level.width || ny >= level.height) continue
      const j = ny * level.width + nx
      if (flow[j] !== -1 || level.cells[j] !== 0) continue
      const door = world.doorAt.get(j)
      if (door && door.open < 0.5) continue
      flow[j] = flow[i] + 1
      queue.push(j)
    }
  }
}

// ---------- Step ----------

export function step(world: World, input: Input, dt: number) {
  world.events.length = 0
  const p = world.player
  if (world.finished) return
  world.time += dt
  if (world.message) {
    world.message.t -= dt
    if (world.message.t <= 0) world.message = null
  }
  p.hurt = Math.max(0, p.hurt - dt * 2.2)
  p.glow = Math.max(0, p.glow - dt * 2.5)
  p.fireAnim = Math.max(0, p.fireAnim - dt * 4)
  p.cooldown = Math.max(0, p.cooldown - dt)

  if (!p.dead) {
    stepPlayer(world, input, dt)
  }
  stepDoors(world, dt)
  world.flowTimer -= dt
  if (world.flowTimer <= 0) {
    computeFlow(world)
    world.flowTimer = 0.2
  }
  for (const a of world.actors) stepActor(world, a, dt)
  stepPins(world, dt)
  if (!p.dead) pickups(world)
  world.prevUse = input.use
}

function say(world: World, text: string, t = 2.2) {
  world.message = { text, t }
}

function stepPlayer(world: World, input: Input, dt: number) {
  const p = world.player
  let turn = 0
  if (input.turnLeft) turn -= PLAYER.turn * dt
  if (input.turnRight) turn += PLAYER.turn * dt
  p.angle += turn + input.look
  const cos = Math.cos(p.angle)
  const sin = Math.sin(p.angle)
  let fwd = 0
  let side = 0
  if (input.forward) fwd += 1
  if (input.back) fwd -= 1
  if (input.strafeLeft) side -= 1
  if (input.strafeRight) side += 1
  const len = Math.hypot(fwd, side) || 1
  const speed = (PLAYER.speed * dt) / len
  const dx = (cos * fwd - sin * side) * speed
  const dy = (sin * fwd + cos * side) * speed
  if (dx !== 0 || dy !== 0) {
    const moved = slide((cx, cy) => solidForPlayer(world, cx, cy), p.x, p.y, dx, dy, PLAYER.radius)
    p.x = moved.x
    p.y = moved.y
    p.moving = Math.min(1, p.moving + dt * 6)
  } else p.moving = Math.max(0, p.moving - dt * 6)
  p.bob += dt * 9 * p.moving

  for (const cell of world.level.secretCells) {
    if (Math.floor(p.x) === cell.x && Math.floor(p.y) === cell.y && world.secrets === 0) {
      world.secrets = 1
      say(world, "SECRET FOUND: THE OVERTIME STASH")
      world.events.push("secret")
    }
  }

  if (input.weapon === 1) p.weapon = "stapler"
  if (input.weapon === 2 && p.hasPunch) p.weapon = "punch"

  if (input.use && !world.prevUse) use(world)
  if (input.fire && p.cooldown <= 0) fire(world)
}

function use(world: World) {
  const p = world.player
  const hit = castRay(world.grid, p.x, p.y, Math.cos(p.angle), Math.sin(p.angle), 1.4)
  if (!hit) return
  if (hit.door) {
    const door = world.doorAt.get(hit.cellY * world.level.width + hit.cellX)!
    if (door.kind === "key" && !p.hasKey) {
      say(world, "LOCKED. NEEDS THE FACILITIES KEYCARD")
      world.events.push("locked")
      return
    }
    if (door.target === 0) {
      door.target = 1
      door.timer = DOOR_HOLD
      world.events.push("door")
    }
    return
  }
  if (hit.tex === WALL.lift) {
    world.finished = true
    world.events.push("exit")
  }
}

function stepDoors(world: World, dt: number) {
  const p = world.player
  for (const d of world.doors) {
    if (d.target === 1) {
      d.open = Math.min(1, d.open + DOOR_SPEED * dt)
      if (d.open >= 1 && d.kind !== "secret") {
        d.timer -= dt
        if (d.timer <= 0 && !occupied(world, d.x, d.y, p)) {
          d.target = 0
          world.events.push("door")
        }
      }
    } else if (d.open > 0) {
      if (occupied(world, d.x, d.y, p)) d.target = 1
      else d.open = Math.max(0, d.open - DOOR_SPEED * dt)
    }
  }
}

function occupied(world: World, cx: number, cy: number, p: Player): boolean {
  const near = (x: number, y: number, r: number) => x + r > cx && x - r < cx + 1 && y + r > cy && y - r < cy + 1
  if (near(p.x, p.y, PLAYER.radius)) return true
  return world.actors.some(a => a.state !== "dead" && a.state !== "dying" && near(a.x, a.y, ENEMY_STATS[a.kind].radius))
}

// ---------- Weapons ----------

function fire(world: World) {
  const p = world.player
  if (p.weapon === "punch") {
    if (p.staples < 2) {
      if (p.staples > 0) p.weapon = "stapler"
      else return empty(world)
    }
  }
  if (p.staples < 1) return empty(world)
  if (p.weapon === "punch") {
    p.staples -= 2
    p.cooldown = 0.75
    p.fireAnim = 1
    world.events.push("punch")
    for (let i = 0; i < 7; i++) hitscan(world, p.angle + (i - 3) * 0.035 + (world.rng() - 0.5) * 0.02, 7.5, 5 + Math.floor(world.rng() * 5))
  } else {
    p.staples -= 1
    p.cooldown = 0.26
    p.fireAnim = 1
    world.events.push("fire")
    hitscan(world, p.angle + (world.rng() - 0.5) * 0.012, 40, 7 + Math.floor(world.rng() * 7))
  }
  makeNoise(world)
}

function empty(world: World) {
  const p = world.player
  p.cooldown = 0.4
  world.events.push("empty")
  say(world, "OUT OF STAPLES", 1.4)
}

function makeNoise(world: World) {
  for (const a of world.actors) {
    if (a.state !== "idle") continue
    const f = world.flow[Math.floor(a.y) * world.level.width + Math.floor(a.x)]
    if (f >= 0 && f <= NOISE_STEPS) wake(world, a)
  }
}

function wake(world: World, a: Actor) {
  a.state = "chase"
  a.cooldown = Math.max(a.cooldown, 0.4)
  world.events.push("wake")
}

/** Returns the actor hit, if any. */
export function hitscan(world: World, angle: number, range: number, damage: number): Actor | null {
  const p = world.player
  const dx = Math.cos(angle)
  const dy = Math.sin(angle)
  const wall = castRay(world.grid, p.x, p.y, dx, dy, range)
  const limit = wall ? wall.t : range
  let best: Actor | null = null
  let bestAlong = limit
  for (const a of world.actors) {
    if (a.state === "dying" || a.state === "dead") continue
    const ox = a.x - p.x
    const oy = a.y - p.y
    const along = ox * dx + oy * dy
    if (along <= 0 || along >= bestAlong) continue
    const perp = Math.abs(ox * dy - oy * dx)
    if (perp < ENEMY_STATS[a.kind].radius) {
      best = a
      bestAlong = along
    }
  }
  if (best) damageActor(world, best, damage)
  return best
}

export function damageActor(world: World, a: Actor, damage: number) {
  a.hp -= damage
  a.flash = 1
  world.events.push("hit")
  if (a.hp <= 0) {
    a.state = "dying"
    a.t = 0.5
    world.kills++
    world.events.push("enemyDie")
    return
  }
  if (a.state === "idle") wake(world, a)
  if (world.rng() < ENEMY_STATS[a.kind].pain) {
    a.state = "pain"
    a.t = 0.22
    world.events.push("enemyPain")
  }
}

// ---------- Enemies ----------

function stepActor(world: World, a: Actor, dt: number) {
  const s = ENEMY_STATS[a.kind]
  const p = world.player
  a.anim += dt
  a.flash = Math.max(0, a.flash - dt * 6)
  a.cooldown = Math.max(0, a.cooldown - dt)
  if (a.state === "dead") return
  if (a.state === "dying") {
    a.t -= dt
    if (a.t <= 0) a.state = "dead"
    return
  }
  const dx = p.x - a.x
  const dy = p.y - a.y
  const dist = Math.hypot(dx, dy)
  const sees = !p.dead && dist < WAKE_RANGE && lineOfSight(world.grid, a.x, a.y, p.x, p.y)
  if (a.state === "idle") {
    if (sees) wake(world, a)
    return
  }
  if (a.state === "pain") {
    a.t -= dt
    if (a.t <= 0) a.state = "chase"
    return
  }
  if (a.state === "attack") {
    a.t -= dt
    if (a.t > 0) return
    a.state = "chase"
    a.cooldown = s.cooldown
    if (p.dead) return
    if (a.kind === "overdue") {
      if (sees) {
        const len = dist || 1
        world.pins.push({ x: a.x, y: a.y, dx: (dx / len) * PIN_SPEED, dy: (dy / len) * PIN_SPEED, alive: true, age: 0 })
        world.events.push("pin")
      }
    } else if (dist < s.reach + 0.25 && sees) {
      hurtPlayer(world, s.damage)
    }
    return
  }
  // chase
  if (p.dead) return
  const canAttack = a.kind === "overdue" ? sees && dist < s.reach : sees && dist < s.reach
  if (canAttack && a.cooldown <= 0) {
    a.state = "attack"
    a.t = s.windup
    world.events.push("enemyAttack")
    return
  }
  const keepAway = a.kind === "overdue" && sees && dist < 4.5
  if (keepAway) return
  let tx: number
  let ty: number
  if (sees) {
    tx = p.x
    ty = p.y
  } else {
    const next = downhill(world, a)
    if (!next) return
    tx = next.x
    ty = next.y
  }
  const len = Math.hypot(tx - a.x, ty - a.y)
  const minGap = s.radius + PLAYER.radius + 0.05
  if (len < 1e-3 || (sees && dist <= minGap)) return
  const sp = s.speed * dt
  const mx = ((tx - a.x) / len) * sp
  const my = ((ty - a.y) / len) * sp
  const moved = slide((cx, cy) => solidForActor(world, cx, cy), a.x, a.y, mx, my, s.radius)
  // Don't walk into the player or another enemy.
  if (Math.hypot(p.x - moved.x, p.y - moved.y) < minGap) return
  for (const o of world.actors) {
    if (o === a || o.state === "dead" || o.state === "dying") continue
    const gap = s.radius + ENEMY_STATS[o.kind].radius
    const before = Math.hypot(o.x - a.x, o.y - a.y)
    const after = Math.hypot(o.x - moved.x, o.y - moved.y)
    if (after < gap && after < before) return
  }
  a.x = moved.x
  a.y = moved.y
}

function solidForActor(world: World, cx: number, cy: number): boolean {
  if (world.grid.wall(cx, cy) !== 0) return true
  const door = world.grid.door(cx, cy)
  if (door && door.open < 0.9) return true
  return blockedByThing(world, cx, cy)
}

function downhill(world: World, a: Actor): { x: number; y: number } | null {
  const w = world.level.width
  const cx = Math.floor(a.x)
  const cy = Math.floor(a.y)
  const here = world.flow[cy * w + cx]
  if (here < 0) return null
  let best: { x: number; y: number } | null = null
  let bestF = here
  for (const [nx, ny] of [[cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]]) {
    const f = world.flow[ny * w + nx]
    if (f >= 0 && f < bestF) {
      bestF = f
      best = { x: nx + 0.5, y: ny + 0.5 }
    }
  }
  return best
}

function stepPins(world: World, dt: number) {
  const p = world.player
  for (const pin of world.pins) {
    if (!pin.alive) continue
    pin.age += dt
    pin.x += pin.dx * dt
    pin.y += pin.dy * dt
    if (solidForActor(world, Math.floor(pin.x), Math.floor(pin.y)) && !blockedByThing(world, Math.floor(pin.x), Math.floor(pin.y))) {
      pin.alive = false
      continue
    }
    if (!p.dead && Math.hypot(pin.x - p.x, pin.y - p.y) < PLAYER.radius + 0.12) {
      pin.alive = false
      hurtPlayer(world, ENEMY_STATS.overdue.damage)
    }
    if (pin.age > 4) pin.alive = false
  }
  world.pins = world.pins.filter(x => x.alive)
}

export function hurtPlayer(world: World, damage: number) {
  const p = world.player
  if (p.dead) return
  p.hp = Math.max(0, p.hp - damage)
  p.hurt = Math.min(1, p.hurt + 0.5 + damage / 40)
  world.events.push("hurt")
  if (p.hp <= 0) {
    p.dead = true
    world.events.push("death")
  }
}

// ---------- Pickups ----------

const PICKUP_TEXT: Partial<Record<ThingKind, string>> = {
  coffee: "COFFEE. +10",
  medkit: "FIRST-AID KIT. +25",
  overtime: "OVERTIME POT. +50",
  staples: "BOX OF STAPLES",
  punch: "THE HOLE PUNCH! PRESS 2",
  keycard: "FACILITIES KEYCARD",
}

function pickups(world: World) {
  const p = world.player
  for (const it of world.items) {
    if (it.taken || !(it.kind in PICKUP_TEXT)) continue
    if (Math.hypot(it.x - p.x, it.y - p.y) > 0.55) continue
    if (!apply(p, it.kind)) continue
    it.taken = true
    p.glow = 1
    say(world, PICKUP_TEXT[it.kind]!)
    world.events.push(it.kind === "keycard" ? "key" : "pickup")
  }
}

function apply(p: Player, kind: ThingKind): boolean {
  switch (kind) {
    case "coffee":
      if (p.hp >= PLAYER.maxHp) return false
      p.hp = Math.min(PLAYER.maxHp, p.hp + 10)
      return true
    case "medkit":
      if (p.hp >= PLAYER.maxHp) return false
      p.hp = Math.min(PLAYER.maxHp, p.hp + 25)
      return true
    case "overtime":
      p.hp = Math.min(PLAYER.overHp, p.hp + 50)
      return true
    case "staples":
      if (p.staples >= PLAYER.maxStaples) return false
      p.staples = Math.min(PLAYER.maxStaples, p.staples + 25)
      return true
    case "punch":
      p.hasPunch = true
      p.weapon = "punch"
      p.staples = Math.min(PLAYER.maxStaples, p.staples + 10)
      return true
    case "keycard":
      p.hasKey = true
      return true
    default:
      return false
  }
}
