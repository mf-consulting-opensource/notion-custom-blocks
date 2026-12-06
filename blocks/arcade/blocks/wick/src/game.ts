// The whole game as plain data and fixed steps: no canvas, no DOM, no clock.
// World units: the stage is always 480 high; its width follows the block's shape.

export const WORLD_HEIGHT = 480
export const GROUND_Y = 444
export const GATE_WIDTH = 58
export const BIRD_RADIUS = 12
export const STEP = 1 / 120

const GRAVITY = 1350
const FLAP_SPEED = -392
const MAX_FALL = 560
const START_Y = 214
const FIRST_GATE_AHEAD = 430
const GATE_SPACING = 290
/** After a crash the stage ignores input this long, so a late flap can't skip the result. */
const RESULT_LOCK = 0.45
/** A slow frame (or a tab that just woke up) never simulates more than this. */
const MAX_FRAME = 0.1

export type Phase = "ready" | "flying" | "falling" | "over"
export type GameEvent = "flap" | "lit" | "crash" | "landed"

export type Gate = {
  index: number
  x: number
  gapTop: number
  gapBottom: number
  lit: boolean
  /** Game time when it was lit, for the glow. */
  litAt: number
}

export type Game = {
  phase: Phase
  paused: boolean
  time: number
  distance: number
  previousDistance: number
  y: number
  previousY: number
  velocity: number
  birdX: number
  gates: Gate[]
  score: number
  phaseTime: number
  leftover: number
  random: () => number
}

export function seededRandom(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export const gapFor = (index: number) => Math.max(144, 236 - index * 6)
export const speedFor = (score: number) => Math.min(224, 160 + score * 3)
const driftFor = (index: number) => Math.min(150, 20 + index * 11)

export function newGame(seed: number, birdX = 190): Game {
  const game: Game = {
    phase: "ready",
    paused: false,
    time: 0,
    distance: 0,
    previousDistance: 0,
    y: START_Y,
    previousY: START_Y,
    velocity: 0,
    birdX,
    gates: [],
    score: 0,
    phaseTime: 0,
    leftover: 0,
    random: seededRandom(seed),
  }
  for (let i = 0; i < 6; i++) addGate(game)
  return game
}

function addGate(game: Game) {
  const last = game.gates.at(-1)
  const index = last ? last.index + 1 : 0
  const gap = gapFor(index)
  const lowest = 58 + gap / 2
  const highest = GROUND_Y - 62 - gap / 2
  const from = last ? (last.gapTop + last.gapBottom) / 2 : START_Y
  const wanted = from + (game.random() * 2 - 1) * driftFor(index)
  const centre = Math.min(highest, Math.max(lowest, wanted))
  game.gates.push({
    index,
    x: last ? last.x + GATE_SPACING : game.birdX + FIRST_GATE_AHEAD,
    gapTop: centre - gap / 2,
    gapBottom: centre + gap / 2,
    lit: false,
    litAt: 0,
  })
}

/** Circle against an axis-aligned box. Touching counts only when they overlap. */
export function circleHitsBox(
  cx: number, cy: number, r: number,
  left: number, top: number, right: number, bottom: number,
): boolean {
  const dx = cx - Math.min(right, Math.max(left, cx))
  const dy = cy - Math.min(bottom, Math.max(top, cy))
  return dx * dx + dy * dy < r * r
}

export function hitsGate(x: number, y: number, gate: Gate): boolean {
  const right = gate.x + GATE_WIDTH
  return (
    circleHitsBox(x, y, BIRD_RADIUS, gate.x, -1000, right, gate.gapTop) ||
    circleHitsBox(x, y, BIRD_RADIUS, gate.x, gate.gapBottom, right, GROUND_Y + 100)
  )
}

/** One tap or key press. Starts, flaps or resumes. Returns what happened, or null when ignored. */
export function press(game: Game): GameEvent | null {
  if (game.phase === "ready") {
    game.phase = "flying"
    game.phaseTime = 0
  } else if (game.phase !== "flying") {
    return null
  }
  game.paused = false
  game.velocity = FLAP_SPEED
  return "flap"
}

export function pause(game: Game): boolean {
  if (game.phase !== "flying" || game.paused) return false
  game.paused = true
  game.leftover = 0
  return true
}

export const canRestart = (game: Game) => game.phase === "over" && game.phaseTime >= RESULT_LOCK

/** Runs as many fixed steps as the elapsed time needs, whatever the screen's refresh rate. */
export function advance(game: Game, elapsed: number): GameEvent[] {
  if (game.paused) return []
  const events: GameEvent[] = []
  game.leftover += Math.min(MAX_FRAME, Math.max(0, elapsed))
  while (game.leftover >= STEP - 1e-9) {
    game.leftover -= STEP
    step(game, events)
  }
  return events
}

function step(game: Game, events: GameEvent[]) {
  game.time += STEP
  game.phaseTime += STEP
  game.previousY = game.y
  game.previousDistance = game.distance

  if (game.phase === "ready") {
    game.y = START_Y + Math.sin(game.time * 2.6) * 7
    return
  }
  if (game.phase === "over") return

  game.velocity = Math.min(MAX_FALL, game.velocity + GRAVITY * STEP)
  game.y += game.velocity * STEP

  if (game.phase === "falling") {
    if (game.y >= GROUND_Y - BIRD_RADIUS) {
      game.y = GROUND_Y - BIRD_RADIUS
      game.phase = "over"
      game.phaseTime = 0
      events.push("landed")
    }
    return
  }

  // The top of the sky is a soft ceiling, not a trap.
  if (game.y < BIRD_RADIUS) {
    game.y = BIRD_RADIUS
    game.velocity = Math.max(0, game.velocity)
  }

  game.distance += speedFor(game.score) * STEP
  const x = game.birdX + game.distance
  for (const gate of game.gates) {
    if (!gate.lit && x > gate.x + GATE_WIDTH / 2 && !hitsGate(x, game.y, gate)) {
      gate.lit = true
      gate.litAt = game.time
      game.score += 1
      events.push("lit")
    }
  }

  if (game.y >= GROUND_Y - BIRD_RADIUS || game.gates.some(gate => hitsGate(x, game.y, gate))) {
    game.phase = "falling"
    game.phaseTime = 0
    game.velocity = Math.min(game.velocity, -210)
    game.y = Math.min(game.y, GROUND_Y - BIRD_RADIUS)
    events.push("crash")
  }

  while (game.gates[0].x + GATE_WIDTH < game.distance - 120) game.gates.shift()
  while (game.gates.at(-1)!.x < game.distance + 1500) addGate(game)
}
