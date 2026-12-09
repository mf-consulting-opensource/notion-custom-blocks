import assert from "node:assert/strict"
import { test } from "node:test"
import { createAutopilot, findPath } from "../blocks/backlog/src/game/autopilot.ts"
import { buildLevel } from "../blocks/backlog/src/game/map.ts"
import { lineOfSight } from "../blocks/backlog/src/game/raycast.ts"
import { createWorld, damageActor, hitscan, type Input, NO_INPUT, step, type World } from "../blocks/backlog/src/game/world.ts"

const DT = 1 / 120
const run = (w: World, input: Partial<Input>, seconds: number) => {
  for (let i = 0; i < Math.round(seconds / DT); i++) step(w, { ...NO_INPUT, ...input }, DT)
}
const place = (w: World, x: number, y: number, angle: number) => Object.assign(w.player, { x, y, angle })
const quiet = (w: World) => { for (const a of w.actors) a.state = "dead" }
const door = (w: World, x: number, y: number) => w.doors.find(d => d.x === x && d.y === y)!

test("use opens a normal door, it waits, then closes again by itself", () => {
  const w = createWorld()
  quiet(w)
  place(w, 5.5, 20.5, -Math.PI / 2)
  run(w, { use: true }, DT)
  run(w, {}, 1)
  assert.equal(door(w, 5, 19).open, 1)
  run(w, {}, 6)
  assert.equal(door(w, 5, 19).open, 0)
})

test("a door doesn't close on the player standing in it", () => {
  const w = createWorld()
  quiet(w)
  place(w, 5.5, 20.5, -Math.PI / 2)
  run(w, { use: true }, DT)
  run(w, {}, 1)
  place(w, 5.5, 19.5, -Math.PI / 2)
  run(w, {}, 8)
  assert.equal(door(w, 5, 19).open, 1)
})

test("the keycard door stays locked without the key and opens with it", () => {
  const w = createWorld()
  quiet(w)
  place(w, 30.5, 20.5, Math.PI / 2)
  run(w, { use: true }, DT)
  run(w, {}, 1)
  assert.equal(door(w, 30, 21).open, 0)
  assert.match(w.message!.text, /LOCKED/)
  w.player.hasKey = true
  run(w, {}, DT)
  run(w, { use: true }, DT)
  run(w, {}, 1)
  assert.equal(door(w, 30, 21).open, 1)
})

test("picking up the keycard sets the key", () => {
  const w = createWorld()
  quiet(w)
  place(w, 10.5, 20.5, 0)
  run(w, {}, DT)
  assert.equal(w.player.hasKey, true)
})

test("the secret shelf opens once, stays open, and counts the secret when you step in", () => {
  const w = createWorld()
  quiet(w)
  place(w, 22.5, 13.5, Math.PI)
  run(w, { use: true }, DT)
  run(w, {}, 8)
  assert.equal(door(w, 21, 13).open, 1)
  assert.equal(w.secrets, 0)
  run(w, { forward: true }, 1.2)
  assert.equal(w.secrets, 1)
  run(w, { back: true }, 3)
  run(w, {}, 8)
  assert.equal(door(w, 21, 13).open, 1, "never closes")
  assert.equal(w.secrets, 1, "counted once")
})

test("the lift ends the level when used", () => {
  const w = createWorld()
  quiet(w)
  w.player.hasKey = true
  place(w, 30.5, 24.5, Math.PI / 2)
  run(w, { use: true }, DT)
  assert.equal(w.finished, true)
})

test("enemies can't see through the closed break-room door, and can once it is open", () => {
  const w = createWorld()
  assert.equal(lineOfSight(w.grid, 5.5, 22.5, 5.5, 15.5), false)
  door(w, 5, 19).open = 1
  assert.equal(lineOfSight(w.grid, 5.5, 22.5, 5.5, 15.5), true)
})

test("an idle enemy wakes when it sees the player, then chases, attacks and hurts", () => {
  const w = createWorld()
  quiet(w)
  const a = w.actors.find(x => x.kind === "stray")!
  Object.assign(a, { state: "idle", x: 5.5, y: 12.5, hp: 20 })
  place(w, 5.5, 16.5, -Math.PI / 2)
  run(w, {}, DT)
  assert.equal(a.state, "chase")
  run(w, {}, 3)
  assert.ok(w.player.hp < 100, "it reached the player and hit")
})

test("enemies take pain, die and are counted once", () => {
  const w = createWorld()
  const a = w.actors[0]
  damageActor(w, a, 5)
  assert.ok(a.state === "pain" || a.state === "chase")
  damageActor(w, a, 100)
  assert.equal(a.state, "dying")
  run(w, {}, 1)
  assert.equal(a.state, "dead")
  assert.equal(w.kills, 1)
})

test("hitscan hits the nearest enemy in line and not one behind a wall", () => {
  const w = createWorld()
  quiet(w)
  const [front, back] = w.actors
  Object.assign(front, { state: "idle", x: 5.5, y: 14.5, hp: 50 })
  Object.assign(back, { state: "idle", x: 5.5, y: 12.5, hp: 50 })
  place(w, 5.5, 17.5, -Math.PI / 2)
  assert.equal(hitscan(w, -Math.PI / 2, 40, 10), front)
  assert.equal(hitscan(w, 0, 40, 10), null, "only wall to the east")
})

test("an overdue throws a pin that travels and hurts", () => {
  const w = createWorld()
  quiet(w)
  const a = w.actors.find(x => x.kind === "overdue")!
  Object.assign(a, { state: "chase", x: 5.5, y: 11.5, hp: 40, cooldown: 0 })
  place(w, 5.5, 17.5, -Math.PI / 2)
  run(w, {}, 0.5)
  assert.ok(w.pins.length === 1 || w.player.hp < 100)
  run(w, {}, 1.5)
  assert.ok(w.player.hp < 100)
})

test("level: the lift needs the key; every enemy, pickup and the stash can be reached", () => {
  const w = createWorld()
  const start = [Math.floor(w.level.start.x), Math.floor(w.level.start.y)] as const
  assert.equal(findPath(w, ...start, 30, 24, true), null, "no way to the lift without the keycard")
  w.player.hasKey = true
  assert.ok(findPath(w, ...start, 30, 24, true))
  for (const th of buildLevel().things) {
    if (["plant", "cooler", "lamp"].includes(th.kind)) continue
    assert.ok(findPath(w, ...start, th.x, th.y, true), `${th.kind} at ${th.x},${th.y} is reachable`)
  }
  w.player.hasKey = false
  assert.equal(findPath(w, ...start, 19, 13, false), null, "the stash is hidden behind the shelf")
})

test("level: the autopilot finishes with all kills and the secret, on several seeds", () => {
  for (const seed of [1, 2, 3]) {
    const w = createWorld(undefined, seed)
    const bot = createAutopilot()
    for (let i = 0; i < 120 * 300 && !w.finished && !w.player.dead; i++) step(w, bot.input(w), DT)
    assert.equal(w.finished, true, `seed ${seed} finished`)
    assert.equal(w.kills, w.killsTotal)
    assert.equal(w.secrets, 1)
    assert.ok(w.time > 30 && w.time < 300)
  }
})
