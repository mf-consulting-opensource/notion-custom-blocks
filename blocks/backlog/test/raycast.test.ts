import assert from "node:assert/strict"
import { test } from "node:test"
import { castRay, type DoorView, type GridView, JAMB_TEX, lineOfSight } from "../blocks/backlog/src/game/raycast.ts"

// 5x5 room: walls around the edge (tex 1), open inside, optional door at (2,1).
function room(door?: DoorView): GridView {
  return {
    width: 5,
    height: 5,
    wall: (x, y) => (x <= 0 || y <= 0 || x >= 4 || y >= 4 ? 1 : 0),
    door: (x, y) => (door && x === 2 && y === 1 ? door : undefined),
  }
}

test("a ray along +x hits the east wall at the right distance and face", () => {
  const hit = castRay(room(), 1.5, 2.5, 1, 0)!
  assert.equal(hit.cellX, 4)
  assert.equal(hit.side, 0)
  assert.ok(Math.abs(hit.t - 2.5) < 1e-9)
  assert.ok(Math.abs(hit.u - 0.5) < 1e-9)
})

test("a ray along -y hits the north wall on a y face", () => {
  const hit = castRay(room(), 2.25, 2.5, 0, -1)!
  assert.equal(hit.cellY, 0)
  assert.equal(hit.side, 1)
  assert.ok(Math.abs(hit.t - 1.5) < 1e-9)
})

test("diagonal rays into a corner stop at the first wall", () => {
  const d = Math.SQRT1_2
  const hit = castRay(room(), 2.5, 2.5, d, d)!
  assert.ok(hit.cellX === 4 || hit.cellY === 4)
  assert.ok(Math.abs(hit.t - 1.5 / d) < 1e-9)
})

test("camera-plane rays return perpendicular distance, so a flat wall has no fisheye", () => {
  // Rays (1, k) for several k all reach the wall x = 4 at t = 2.5: same column height.
  for (const k of [-0.6, -0.2, 0, 0.3, 0.6]) {
    const hit = castRay(room(), 1.5, 2.5, 1, k)
    if (hit && hit.cellX === 4) assert.ok(Math.abs(hit.t - 2.5) < 1e-9)
  }
})

test("a closed door is hit at the middle of its cell; an open one lets the ray through", () => {
  const closed = castRay(room({ open: 0, axis: "x", tex: 10 }), 2.5, 3.5, 0, -1)!
  assert.equal(closed.door, true)
  assert.equal(closed.tex, 10)
  assert.ok(Math.abs(closed.t - 2) < 1e-9)
  const open = castRay(room({ open: 1, axis: "x", tex: 10 }), 2.5, 3.5, 0, -1)!
  assert.equal(open.door, false)
  assert.equal(open.cellY, 0)
})

test("a half-open door only blocks the part it still covers", () => {
  const door = { open: 0.5, axis: "x" as const, tex: 10 }
  assert.equal(castRay(room(door), 2.25, 3.5, 0, -1)!.door, false)
  assert.equal(castRay(room(door), 2.75, 3.5, 0, -1)!.door, true)
})

test("walls seen through an open doorway get the jamb texture", () => {
  const g: GridView = { width: 5, height: 5, wall: (x, y) => (x === 3 && y === 2 ? 1 : x <= 0 || y <= 0 || x >= 4 || y >= 4 ? 1 : 0), door: (x, y) => (x === 2 && y === 2 ? { open: 1, axis: "y", tex: 10 } : undefined) }
  const hit = castRay(g, 1.5, 2.5, 1, 0)!
  assert.equal(hit.cellX, 3)
  assert.equal(hit.tex, JAMB_TEX)
})

test("line of sight is blocked by walls and closed doors, not by open ones", () => {
  assert.equal(lineOfSight(room(), 1.5, 1.5, 3.5, 3.5), true)
  assert.equal(lineOfSight(room({ open: 0, axis: "y", tex: 10 }), 1.5, 1.5, 3.5, 1.5), false)
  assert.equal(lineOfSight(room({ open: 1, axis: "y", tex: 10 }), 1.5, 1.5, 3.5, 1.5), true)
  const pillar: GridView = { ...room(), wall: (x, y) => (x === 2 && y === 2 ? 1 : room().wall(x, y)) }
  assert.equal(lineOfSight(pillar, 1.5, 2.5, 3.5, 2.5), false)
})
