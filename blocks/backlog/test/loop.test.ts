import assert from "node:assert/strict"
import { test } from "node:test"
import { createAutopilot } from "../blocks/backlog/src/game/autopilot.ts"
import { createStepper, DT, MAX_FRAME } from "../blocks/backlog/src/game/loop.ts"
import { createWorld, step } from "../blocks/backlog/src/game/world.ts"

function play(frameRate: number, seconds: number) {
  const world = createWorld(undefined, 3)
  const bot = createAutopilot()
  const stepper = createStepper(dt => step(world, bot.input(world), dt))
  for (let i = 0; i < Math.round(seconds * frameRate); i++) stepper.advance(1 / frameRate)
  return { world, steps: stepper.steps() }
}

test("60 Hz and 120 Hz frames run the same number of steps and give the same game", () => {
  const a = play(60, 20)
  const b = play(120, 20)
  assert.equal(a.steps, 20 / DT)
  assert.equal(b.steps, a.steps)
  assert.deepEqual([b.world.player.x, b.world.player.y, b.world.kills, b.world.player.hp], [a.world.player.x, a.world.player.y, a.world.kills, a.world.player.hp])
})

test("uneven frame times still add up to whole steps", () => {
  let n = 0
  const s = createStepper(() => n++)
  for (const f of [0.003, 0.021, 0.0167, 0.009, 0.0333]) s.advance(f)
  assert.equal(n, Math.floor((0.003 + 0.021 + 0.0167 + 0.009 + 0.0333) / DT))
})

test("a long pause is capped, so the game doesn't jump ahead", () => {
  let n = 0
  const s = createStepper(() => n++)
  s.advance(5)
  assert.equal(n, Math.floor(MAX_FRAME / DT + 1e-9))
})

test("the leftover fraction is between 0 and 1", () => {
  const s = createStepper(() => {})
  const alpha = s.advance(DT * 2.5)
  assert.ok(alpha >= 0.49 && alpha <= 0.51)
})
