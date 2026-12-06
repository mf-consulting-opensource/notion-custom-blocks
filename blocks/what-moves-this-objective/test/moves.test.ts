import { describe, expect, it } from "vitest"
import { OBJECTIVES, keyResults } from "../seed/okrs.mjs"
import { hold, leaders, openTotal, pace, rank } from "../blocks/what-moves-this-objective/src/moves"
import { rollup, type KrNumbers } from "../blocks/what-moves-this-objective/src/rollup"

const rows = (name: string) => keyResults().filter(k => k.objective === name).map(k => ({ ...k, direction: k.target < k.start ? "lower" : "higher" }) as KrNumbers & { name: string })
const kr = (actual: number, weight: number): KrNumbers => ({ start: 0, target: 100, actual, weight, direction: "higher" })

describe("what to push first", () => {
  it("ranks the commuter objective by points left to win", () => {
    const krs = rows("Win back the morning commuter")
    const r = rollup(krs)
    expect(r.progress).toBe(50.8)
    expect(rank(r).map(i => [krs[i].name, r.shares[i].points, r.shares[i].open])).toEqual([
      ["Weekday riders before 9 am", 13.65, 21.35],
      ["Commuter passes sold", 13.25, 11.75],
      ["Rating of the 6:40 boat", 8.25, 6.75],
      ["Refund requests per 1,000 trips", 9.6, 5.4],
      ["Bike spaces added", 6, 4],
    ])
  })
  it("puts a finished key result last and gives it nothing to win", () => {
    const krs = rows("Halve the fuel we burn per crossing")
    const r = rollup(krs)
    expect(r.progress).toBe(44.8)
    expect(krs[rank(r)[0]].name).toBe("Fuel per crossing")
    expect(krs[rank(r).at(-1)!].name).toBe("Hulls cleaned")
    expect(r.shares[rank(r).at(-1)!].open).toBe(0)
  })
  it("won and to win always add up to 100 on the seeded objectives", () => {
    for (const o of OBJECTIVES) {
      const r = rollup(rows(o.name))
      expect(openTotal(r) + r.sum).toBeCloseTo(100, 6)
    }
  })
  it("names everyone in a tie, heavier first, and nobody when all is done", () => {
    const tie = rollup([kr(50, 40), kr(0, 20), kr(100, 40)])
    expect(leaders(tie)).toEqual([0, 1])
    expect(leaders(rollup([kr(100, 60), kr(100, 40)]))).toEqual([])
  })
})

it("measures the gap to an even pace", () => {
  expect(pace(50.8, 71)).toBe(-20.2)
  expect(pace(80, 71)).toBe(9)
  expect(pace(71, 71)).toBe(0)
})

it("keeps rows in place while one is open", () => {
  expect(hold(["b", "a", "c"], null)).toEqual(["b", "a", "c"])
  expect(hold(["b", "c", "d"], ["a", "b", "c"])).toEqual(["b", "c", "d"])
  expect(hold(["c", "b", "a"], ["a", "b", "c"])).toEqual(["a", "b", "c"])
})
