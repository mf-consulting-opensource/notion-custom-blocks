import assert from "node:assert/strict"
import { test } from "node:test"
import { fits, slide } from "../blocks/backlog/src/game/move.ts"

const box = (x: number, y: number) => x <= 0 || y <= 0 || x >= 9 || y >= 9 // 10x10 room, walls on the edge

test("a free move goes the whole way", () => {
  const r = slide(box, 5, 5, 1, 0.5, 0.25)
  assert.ok(Math.abs(r.x - 6) < 1e-9 && Math.abs(r.y - 5.5) < 1e-9)
})

test("moving diagonally into a wall slides along it", () => {
  const r = slide(box, 8.6, 5, 1, 1, 0.25)
  assert.ok(r.blockedX)
  assert.ok(r.x <= 9 - 0.25 + 1e-9)
  assert.ok(Math.abs(r.y - 6) < 1e-9, "keeps the y movement")
})

test("never ends inside a wall, even with a long step", () => {
  const r = slide(box, 5, 5, 40, 0, 0.25)
  assert.ok(fits(box, r.x, r.y, 0.25))
  assert.ok(r.x > 8.6 && r.x <= 8.75 + 1e-9)
})

test("can't squeeze through a gap smaller than the body", () => {
  const pillars = (x: number, y: number) => box(x, y) || (y === 5 && x !== 4)
  const blocked = slide(pillars, 3.5, 6.5, 0, -3, 0.6)
  assert.ok(blocked.y > 5.9, "a 1-cell gap is too narrow for a body 1.2 wide")
  const through = slide(pillars, 4.5, 6.5, 0, -3, 0.3)
  assert.ok(through.y < 4.5, "a 0.6-wide body walks through the gap")
})
