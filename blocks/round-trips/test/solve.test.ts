import assert from "node:assert/strict"
import { test } from "node:test"
import { approxTour, nearestNeighbour, tourLength } from "../blocks/round-trips/src/solve/approx.ts"
import { project } from "../blocks/round-trips/src/solve/draw.ts"
import { exactTour } from "../blocks/round-trips/src/solve/exact.ts"
import { distanceMatrix, haversineKm, locationProblem, type Point } from "../blocks/round-trips/src/solve/geo.ts"
import { EXACT_MAX_STOPS, planRoutes, type DriverInput, type StopInput } from "../blocks/round-trips/src/solve/plan.ts"

const rng = (seed: number) => () => ((seed = (seed + 0x6d2b79f5) | 0), (((seed ^ (seed >>> 15)) * (1 | seed)) >>> 0) / 4294967296)
const randomPoints = (r: () => number, n: number): Point[] => Array.from({ length: n }, () => ({ lat: 52.4 + r() * 0.2, lng: 13.2 + r() * 0.3 }))

function bruteForce(d: number[][]): number {
  const n = d.length - 1
  let best = Infinity
  const perm = Array.from({ length: n }, (_, i) => i + 1)
  const go = (k: number) => {
    if (k === n) { best = Math.min(best, tourLength(d, perm)); return }
    for (let i = k; i < n; i++) { [perm[k], perm[i]] = [perm[i], perm[k]]; go(k + 1); [perm[k], perm[i]] = [perm[i], perm[k]] }
  }
  go(0)
  return best
}

const sameCycle = (a: number[], b: number[]) => a.join() === b.join() || a.join() === [...b].reverse().join()

test("haversine: known distances and the antimeridian", () => {
  assert.equal(haversineKm({ lat: 0, lng: 0 }, { lat: 0, lng: 0 }), 0)
  // One degree of latitude ≈ 111.195 km on the mean sphere.
  assert.ok(Math.abs(haversineKm({ lat: 0, lng: 0 }, { lat: 1, lng: 0 }) - 111.195) < 0.01)
  const across = haversineKm({ lat: 0, lng: 179.9 }, { lat: 0, lng: -179.9 })
  assert.ok(Math.abs(across - 22.239) < 0.01, `got ${across}`)
})

test("convex polygon: the exact tour is the hull order with the known perimeter", () => {
  // Octagon of radius 0.01° around the equator at lng 0 (small enough to be near-planar, but measured on the sphere).
  const pts = Array.from({ length: 8 }, (_, i) => ({ lat: 0.01 * Math.sin((i * Math.PI) / 4), lng: 0.01 * Math.cos((i * Math.PI) / 4) }))
  const d = distanceMatrix(pts) // depot = vertex 0, stops = vertices 1..7
  const { order, length } = exactTour(d)
  assert.ok(sameCycle(order, [1, 2, 3, 4, 5, 6, 7]), `order ${order}`)
  const hull = pts.reduce((sum, p, i) => sum + haversineKm(p, pts[(i + 1) % 8]), 0)
  assert.ok(Math.abs(length - hull) < 1e-9)
  // Shuffled input still gives the hull order.
  const shuffled = [pts[0], pts[5], pts[2], pts[7], pts[1], pts[4], pts[6], pts[3]]
  const r = exactTour(distanceMatrix(shuffled))
  assert.ok(Math.abs(r.length - hull) < 1e-9)
})

test("exact equals brute force on random sets up to 8 stops", () => {
  const r = rng(7)
  for (let n = 0; n <= 8; n++) for (let t = 0; t < 6; t++) {
    const d = distanceMatrix(randomPoints(r, n + 1))
    const ex = exactTour(d)
    assert.equal(ex.order.length, n)
    assert.deepEqual([...ex.order].sort((a, b) => a - b), Array.from({ length: n }, (_, i) => i + 1))
    assert.ok(Math.abs(ex.length - tourLength(d, ex.order)) < 1e-9)
    assert.ok(Math.abs(ex.length - (n === 0 ? 0 : bruteForce(d))) < 1e-9, `n=${n}`)
  }
})

test("approximate is never shorter than exact (n = 12) and never longer than its nearest-neighbour start", () => {
  const r = rng(12)
  for (let t = 0; t < 25; t++) {
    const d = distanceMatrix(randomPoints(r, 13))
    const ex = exactTour(d)
    const ap = approxTour(d)
    assert.ok(ap.length >= ex.length - 1e-9, `approx ${ap.length} < exact ${ex.length}`)
    assert.ok(ap.length <= ap.startLength + 1e-9)
    assert.equal(ap.startLength, tourLength(d, nearestNeighbour(d)))
  }
  for (const n of [13, 20, 40]) for (let t = 0; t < 5; t++) {
    const ap = approxTour(distanceMatrix(randomPoints(r, n + 1)))
    assert.ok(ap.length <= ap.startLength + 1e-9)
    assert.equal(new Set(ap.order).size, n)
  }
})

// ---- planRoutes ----
const depotA = { lat: 52.5, lng: 13.4 }
const driver = (id: string, at = depotA): DriverInput => ({ id, name: `Driver ${id}`, depotName: `Depot ${id}`, ...at })
const stop = (id: string, lat: number | null, lng: number | null, ...driverIds: string[]): StopInput => ({ id, name: `Stop ${id}`, lat, lng, driverIds })

function demo(): { drivers: DriverInput[]; stops: StopInput[] } {
  const r = rng(3)
  const drivers = [driver("a"), driver("b", { lat: 52.52, lng: 13.35 })]
  const stops = [
    ...randomPoints(r, 6).map((p, i) => stop(`a${i}`, p.lat, p.lng, "a")),
    ...randomPoints(r, 7).map((p, i) => stop(`b${i}`, p.lat, p.lng, "b")),
  ]
  return { drivers, stops }
}

test("assignment isolation: changing B never changes A; no stop in two tours", () => {
  const { drivers, stops } = demo()
  const cache = new Map()
  const before = planRoutes(drivers, stops, cache)
  const a = before.tours[0]
  const moved = stops.map(s => (s.id === "b2" ? { ...s, lat: s.lat! + 0.05 } : s))
  const added = [...moved, stop("b-new", 52.45, 13.3, "b")]
  const after = planRoutes(drivers, added, cache)
  assert.equal(after.tours[0], a, "same tour object from the cache")
  assert.deepEqual(planRoutes(drivers, added).tours[0], a, "and equal when solved from scratch")
  assert.notEqual(after.tours[1].totalKm, before.tours[1].totalKm)
  assert.equal(after.tours[1].stops.length, 8)
  const ids = after.tours.flatMap(t => t.stops.map(s => s.id))
  assert.equal(new Set(ids).size, ids.length)
  assert.ok(after.tours[0].stops.every(s => s.id.startsWith("a")) && after.tours[1].stops.every(s => s.id.startsWith("b")))
  assert.equal(ids.length + after.notRouted.length, added.length)
})

test("query order does not change the result", () => {
  const { drivers, stops } = demo()
  const p1 = planRoutes(drivers, stops)
  const p2 = planRoutes([...drivers].reverse(), [...stops].reverse())
  assert.deepEqual(p1.tours[0].stops, p2.tours[1].stops)
  assert.equal(p1.tours[0].totalKm, p2.tours[1].totalKm)
})

test("small tours: 0 stops is 0 km, 1 stop is out and back, 2 stops", () => {
  const p = planRoutes([driver("a")], [])
  assert.deepEqual([p.tours[0].stops.length, p.tours[0].totalKm, p.tours[0].legsKm.length], [0, 0, 0])
  const one = planRoutes([driver("a")], [stop("x", 52.51, 13.4, "a")]).tours[0]
  const leg = haversineKm(depotA, { lat: 52.51, lng: 13.4 })
  assert.deepEqual(one.legsKm, [leg, leg])
  assert.ok(Math.abs(one.totalKm - 2 * leg) < 1e-12)
  const two = planRoutes([driver("a")], [stop("x", 52.51, 13.4, "a"), stop("y", 52.51, 13.41, "a")]).tours[0]
  assert.equal(two.stops.length, 2)
  assert.equal(two.legsKm.length, 3)
  assert.ok(Math.abs(two.totalKm - two.legsKm.reduce((s, x) => s + x, 0)) < 1e-12)
})

test("duplicate locations and a stop at the depot", () => {
  const t = planRoutes([driver("a")], [stop("x", 52.51, 13.4, "a"), stop("y", 52.51, 13.4, "a"), stop("z", depotA.lat, depotA.lng, "a")]).tours[0]
  assert.equal(t.stops.length, 3)
  const leg = haversineKm(depotA, { lat: 52.51, lng: 13.4 })
  assert.ok(Math.abs(t.totalKm - 2 * leg) < 1e-9)
})

test("stops that can't be routed are listed with their reasons, never dropped", () => {
  const drivers = [driver("a"), { ...driver("c"), lat: null }]
  const stops = [
    stop("ok", 52.51, 13.4, "a"),
    stop("none", 52.51, 13.4),
    stop("noloc", null, null, "a"),
    stop("half", 52.5, null, "a"),
    stop("far", 95, 13.4, "a"),
    stop("wide", 52.5, 181, "a"),
    stop("nan", Number.NaN, 13.4, "a"),
    stop("gone", 52.51, 13.4, "deleted-driver"),
    stop("both", 52.51, 13.4, "a", "c"),
    stop("depotless", 52.51, 13.4, "c"),
    stop("loose", null, null),
  ]
  const p = planRoutes(drivers, stops)
  const why = Object.fromEntries(p.notRouted.map(n => [n.id, n.reasons.join("+")]))
  assert.deepEqual(why, {
    none: "unassigned",
    noloc: "missing_location",
    half: "missing_location",
    far: "location_out_of_range",
    wide: "location_out_of_range",
    nan: "location_out_of_range",
    gone: "unknown_driver",
    both: "several_drivers",
    depotless: "depot_unusable",
    loose: "unassigned+missing_location",
  })
  assert.deepEqual(p.tours[0].stops.map(s => s.id), ["ok"])
  assert.equal(p.tours[1].depotProblem, "missing")
  assert.equal(p.tours.flatMap(t => t.stops).length + p.notRouted.length, stops.length)
})

test("dashed and undashed ids match", () => {
  const p = planRoutes([driver("1234-abcd")], [stop("x", 52.51, 13.4, "1234ABCD")])
  assert.equal(p.tours[0].stops.length, 1)
})

test("threshold: exact up to 12 stops, approximate from 13", () => {
  const r = rng(99)
  const mk = (n: number) => randomPoints(r, n).map((p, i) => stop(`s${i}`, p.lat, p.lng, "a"))
  assert.equal(EXACT_MAX_STOPS, 12)
  assert.equal(planRoutes([driver("a")], mk(12)).tours[0].method, "exact")
  const big = planRoutes([driver("a")], mk(13)).tours[0]
  assert.equal(big.method, "approximate")
  assert.equal(big.stops.length, 13)
})

test("location validation", () => {
  assert.equal(locationProblem(52.5, 13.4), null)
  assert.equal(locationProblem(-90, 180), null)
  assert.equal(locationProblem(null, 13.4), "missing")
  assert.equal(locationProblem(90.0001, 0), "out_of_range")
  assert.equal(locationProblem(0, Infinity), "out_of_range")
})

test("drawing: fits the box and keeps a tour across the antimeridian together", () => {
  const xy = project([{ lat: 0, lng: 179.95 }, { lat: 0.05, lng: -179.95 }, { lat: -0.05, lng: 179.9 }], 200, 120, 10)
  for (const p of xy) assert.ok(p.x >= 9.99 && p.x <= 190.01 && p.y >= 9.99 && p.y <= 110.01)
  // -179.95 is just east of 179.95, so it must be drawn to its right, not 359° away.
  assert.ok(xy[1].x > xy[0].x && xy[1].x - xy[2].x < 200)
  assert.deepEqual(project([{ lat: 1, lng: 1 }, { lat: 1, lng: 1 }], 100, 50, 5), [{ x: 50, y: 25 }, { x: 50, y: 25 }])
})
