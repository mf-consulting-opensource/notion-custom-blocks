import { describe, expect, it } from "vitest"
import { seed, weekdaySlot } from "../seed/seed.ts"

describe("seed", () => {
  it("counts weekday slots either side of now", () => {
    const thu = new Date("2026-12-03T16:00:00.000Z")
    expect(weekdaySlot(thu, 1)).toBe("2026-12-04T08:45:00.000Z")
    expect(weekdaySlot(thu, 2)).toBe("2026-12-07T08:45:00.000Z")
    expect(weekdaySlot(thu, -1)).toBe("2026-12-03T08:45:00.000Z")
    expect(weekdaySlot(thu, -4)).toBe("2026-11-30T08:45:00.000Z")
  })
  it("leaves the second slot open on any day, before and after 09:45", () => {
    for (let h = 0; h < 14 * 24; h += 5) {
      const now = new Date(Date.parse("2026-12-03T00:10:00.000Z") + h * 3600_000)
      const queued = seed(now).posts.filter((p) => p.state === "queued").map((p) => p.at)
      expect(queued).toContain(weekdaySlot(now, 1))
      expect(queued).not.toContain(weekdaySlot(now, 2))
      for (const p of seed(now).posts) if (p.at) expect(Date.parse(p.at) < +now).toBe(p.state === "published")
    }
  })
})
