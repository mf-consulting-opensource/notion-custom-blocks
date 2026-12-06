import assert from "node:assert/strict"
import { test } from "node:test"
import {
  advance, BIRD_RADIUS, canRestart, circleHitsBox, GATE_WIDTH, GROUND_Y, gapFor, type Game,
  hitsGate, newGame, pause, press, STEP,
} from "../blocks/wick/src/game.ts"

/** A plain pilot: flaps when it sinks below the next gap's lower third. */
function autopilot(game: Game) {
  const x = game.birdX + game.distance
  const gate = game.gates.find(g => g.x + GATE_WIDTH + BIRD_RADIUS > x)!
  if (game.y > gate.gapBottom - BIRD_RADIUS - 22) press(game)
}

function fly(seed: number, seconds: number, frame = 1 / 60) {
  const game = newGame(seed)
  press(game)
  for (let t = 0; t < seconds && game.phase === "flying"; t += frame) {
    autopilot(game)
    advance(game, frame)
  }
  return game
}

test("every generated course can be flown: 200 seeds, 60+ seconds each", () => {
  for (let seed = 1; seed <= 200; seed++) {
    const game = fly(seed, 62)
    assert.equal(game.phase, "flying", `seed ${seed} crashed at ${game.score}`)
    assert.ok(game.score > 40, `seed ${seed} only reached ${game.score}`)
  }
})

test("same result at 30, 60, 120 and 144 Hz for the same timed flaps", () => {
  const flapTimes = [0.5, 0.95, 1.4, 1.85, 2.3]
  const runs = [30, 60, 120, 144].map(hz => {
    const game = newGame(7)
    press(game)
    let next = 0
    // Drive in whole steps per flap interval so only the frame slicing differs.
    let t = 0
    while (next < flapTimes.length) {
      const target = flapTimes[next]
      while (t < target - 1e-9) {
        const frame = Math.min(1 / hz, target - t)
        advance(game, frame)
        t += frame
      }
      press(game)
      next++
    }
    return game
  })
  for (const run of runs) {
    assert.ok(Math.abs(run.y - runs[0].y) < 4, `${run.y} vs ${runs[0].y}`)
    assert.ok(Math.abs(run.distance - runs[0].distance) < 2)
  }
})

test("the first ten seconds are gentle", () => {
  for (let seed = 1; seed <= 100; seed++) {
    const game = newGame(seed)
    assert.ok((game.gates[0].x - game.birdX) / 160 > 2.4, "first gate is over 2.4 s away")
    for (const gate of game.gates.slice(0, 4)) {
      assert.ok(gapFor(gate.index) >= 215)
      assert.ok(gate.gapTop >= 50 && gate.gapBottom <= GROUND_Y - 50)
    }
  }
})

test("doing nothing hits the ground, not a gate, and scores nothing", () => {
  const game = newGame(3)
  press(game)
  const events = []
  for (let i = 0; i < 240; i++) events.push(...advance(game, 1 / 60))
  assert.deepEqual(events, ["crash", "landed"])
  assert.equal(game.score, 0)
  assert.equal(game.phase, "over")
  assert.equal(game.y, GROUND_Y - BIRD_RADIUS)
})

test("collision edges: touching is safe, overlap is not, corners are round", () => {
  assert.equal(circleHitsBox(0, 0, 10, 10, -5, 20, 5), false)
  assert.equal(circleHitsBox(0.1, 0, 10, 10, -5, 20, 5), true)
  assert.equal(circleHitsBox(0, 0, 10, 8, 8, 20, 20), false)
  assert.equal(circleHitsBox(0, 0, 10, 7, 7, 20, 20), true)
  const gate = { index: 0, x: 100, gapTop: 100, gapBottom: 300, lit: false, litAt: 0 }
  assert.equal(hitsGate(120, 200, gate), false)
  assert.equal(hitsGate(120, 100 + BIRD_RADIUS - 1, gate), true)
  assert.equal(hitsGate(120, 300 - BIRD_RADIUS + 1, gate), true)
  assert.equal(hitsGate(120, -50, gate), true, "cannot fly over a lantern string")
})

test("each gate is lit and counted once", () => {
  const game = fly(11, 12)
  assert.ok(game.score > 3)
  const lit = game.gates.filter(g => g.lit)
  assert.equal(Math.max(...lit.map(g => g.index)) + 1, game.score)
})

test("pause freezes the world and the next press resumes it", () => {
  const game = fly(5, 1)
  assert.equal(pause(game), true)
  const { y, distance, time } = game
  for (let i = 0; i < 100; i++) assert.deepEqual(advance(game, 1 / 60), [])
  assert.deepEqual([game.y, game.distance, game.time], [y, distance, time])
  assert.equal(press(game), "flap")
  advance(game, 1 / 60)
  assert.ok(game.distance > distance)
})

test("a long stall simulates at most a tenth of a second", () => {
  const game = newGame(5)
  press(game)
  advance(game, 30)
  assert.ok(game.time <= 0.1 + STEP)
})

test("a panicked press right after the crash is ignored", () => {
  const game = newGame(3)
  press(game)
  while (game.phase !== "over") advance(game, 1 / 60)
  assert.equal(press(game), null)
  assert.equal(canRestart(game), false)
  for (let i = 0; i < 30; i++) advance(game, 1 / 60)
  assert.equal(canRestart(game), true)
})
