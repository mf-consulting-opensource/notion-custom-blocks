import { describe, expect, it } from "vitest"
import { keyResults, OBJECTIVES } from "../seed/okrs.mjs"
import { actualAt, apportion, zonedNow, parseNumber, progressOf, quarterElapsed, rollup, rollupObjectives, stepFor, type KrNumbers } from "../blocks/okr-visualiser/src/rollup"

const kr = (start: number | null, target: number | null, actual: number | null, weight: number | null = 10, direction: "higher" | "lower" = "higher"): KrNumbers => ({ start, target, actual, weight, direction })

describe("key result progress", () => {
  it("counts up", () => expect(progressOf(kr(3200, 5000, 3900)).progress).toBe(39))
  it("counts down when lower is better", () => expect(progressOf(kr(19, 12, 14, 10, "lower")).progress).toBe(71))
  it("reaches a target of zero", () => {
    expect(progressOf(kr(14, 0, 5, 10, "lower")).progress).toBe(64)
    expect(progressOf(kr(14, 0, 0, 10, "lower")).progress).toBe(100)
  })
  it("starts from zero", () => expect(progressOf(kr(0, 120, 72)).progress).toBe(60))
  it("holds at 0 and 100 but reports the raw figure", () => {
    expect(progressOf(kr(0, 6, 7))).toEqual({ progress: 100, raw: 117, state: "past-target" })
    expect(progressOf(kr(19, 12, 21, 10, "lower"))).toMatchObject({ progress: 0, state: "below-start" })
  })
  it("treats start = target as met or not met", () => {
    expect(progressOf(kr(0, 0, 0, 10, "lower")).progress).toBe(100)
    expect(progressOf(kr(0, 0, 2, 10, "lower")).progress).toBe(0)
    expect(progressOf(kr(99, 99, 99)).progress).toBe(100)
  })
  it("tells an empty actual from zero", () => {
    expect(progressOf(kr(14, 0, null, 10, "lower")).state).toBe("no-actual")
    expect(progressOf(kr(null, 5, 2)).state).toBe("incomplete")
  })
})

describe("weighted rollup", () => {
  it("weights each key result", () => {
    const r = rollup([kr(0, 100, 100, 75), kr(0, 100, 0, 25)])
    expect(r.progress).toBe(75)
    expect(r.shares.map(s => s.points)).toEqual([75, 0])
    expect(r.shares[1].open).toBe(25)
  })
  it("works when weights do not add up to 100", () => expect(rollup([kr(0, 10, 10, 1), kr(0, 10, 0, 2)]).progress).toBe(33.3))
  it("has no figure without weight", () => {
    expect(rollup([]).progress).toBeNull()
    expect(rollup([kr(0, 1, 1, 0), kr(0, 1, 1, null)]).progress).toBeNull()
  })
  it("shows points that add up to the shown total", () => {
    expect(apportion([33.333, 33.333, 33.333], 100).reduce((a, b) => a + b, 0)).toBeCloseTo(100)
    for (const o of OBJECTIVES) {
      const r = rollup(keyResults().filter(k => k.objective === o.name).map(k => ({ ...k, direction: k.target < k.start ? "lower" : "higher" }) as KrNumbers))
      expect(r.shares.reduce((a, s) => a + Math.round(s.points * 100), 0)).toBe(Math.round(r.sum * 100))
      r.shares.forEach(s => expect(s.points).toBeCloseTo((s.share * s.progress) / 100, 6))
    }
  })
  it("raising one actual moves the objective by weight times progress", () => {
    const rows = keyResults().filter(k => k.oi === 0).map(k => ({ ...k, direction: "higher" }) as KrNumbers)
    const before = rollup(rows).progress!
    const after = rollup(rows.map((r, i) => (i === 0 ? { ...r, actual: 4700 } : r))).progress!
    expect(before).toBe(50.8)
    expect(after).toBe(66.2)
  })
  it("rolls objectives up by their own weight and leaves out empty ones", () => {
    expect(rollupObjectives([{ weight: 30, progress: 60 }, { weight: 10, progress: 20 }, { weight: 60, progress: null }])).toBe(50)
    expect(rollupObjectives([])).toBeNull()
  })
})

describe("input and dates", () => {
  it("parses numbers", () => {
    expect(["1,180", "1180", "4.2", "4,2", "0", "-3", "", "abc", "1.2.3", "0,125"].map(parseNumber)).toEqual([1180, 1180, 4.2, 4.2, 0, -3, null, null, null, 0.125])
  })
  it("turns a level into an actual in both directions", () => {
    expect(actualAt(50, kr(0, 120, 0))).toBe(60)
    expect(actualAt(100, kr(14, 0, 5, 10, "lower"))).toBe(0)
    expect(actualAt(140, kr(3.4, 4.5, 4))).toBe(4.5)
    expect(stepFor(kr(3200, 5000, 3900))).toBe(50)
    expect(stepFor(kr(3.4, 4.5, 4))).toBe(0.1)
    expect(actualAt(83, kr(3200, 5000, 3900))).toBe(4700)
  })
  it("uses the day in the chosen time zone", () => expect(zonedNow(new Date("2026-12-03T23:30:00Z"), "Europe/Berlin").date).toBe("2026-12-04"))
  it("measures the quarter", () => {
    expect(quarterElapsed("Q4 2026", "2026-12-03")).toBe(70)
    expect(quarterElapsed("Q4 2026", "2027-02-01")).toBe(100)
    expect(quarterElapsed("H2", "2026-12-03")).toBeNull()
  })
})

it("seeds more key results than the default query limit", () => {
  const rows = keyResults()
  expect(rows.length).toBe(26)
  for (const o of OBJECTIVES) expect(o.krs.reduce((s, k) => s + (k[5] as number), 0)).toBe(100)
})
