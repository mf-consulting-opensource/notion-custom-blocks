import { describe, expect, it } from "vitest"
import { nextSlot, zonedToUtc } from "../blocks/scheduler/src/lib/next-slot.ts"

const BERLIN = "Europe/Berlin"
const weekdays = ["mon", "tue", "wed", "thu", "fri"].map((day) => ({ day, times: ["09:45"], paused: false }))
const schedule = [...weekdays, { day: "sat", times: ["09:45"], paused: true }, { day: "sun", times: ["09:45"], paused: true }]

describe("zonedToUtc", () => {
  it("converts Berlin winter time (UTC+1)", () => {
    expect(zonedToUtc({ year: 2026, month: 11, day: 24, hour: 9, minute: 45 }, BERLIN)).toBe("2026-11-24T08:45:00.000Z")
  })
  it("converts Berlin summer time (UTC+2)", () => {
    expect(zonedToUtc({ year: 2026, month: 7, day: 1, hour: 9, minute: 45 }, BERLIN)).toBe("2026-07-01T07:45:00.000Z")
  })
  it("handles the day DST starts", () => {
    expect(zonedToUtc({ year: 2027, month: 3, day: 28, hour: 9, minute: 45 }, BERLIN)).toBe("2027-03-28T07:45:00.000Z")
  })
})

describe("nextSlot", () => {
  it("returns today's slot when it is still ahead", () => {
    // Monday 2026-11-23 08:00 Berlin
    expect(nextSlot({ schedule, timezone: BERLIN, now: "2026-11-23T07:00:00.000Z" })).toBe("2026-11-23T08:45:00.000Z")
  })
  it("skips a slot that has passed", () => {
    expect(nextSlot({ schedule, timezone: BERLIN, now: "2026-11-23T09:00:00.000Z" })).toBe("2026-11-24T08:45:00.000Z")
  })
  it("skips paused weekend days", () => {
    // Friday 2026-11-27 12:00 Berlin → Monday
    expect(nextSlot({ schedule, timezone: BERLIN, now: "2026-11-27T11:00:00.000Z" })).toBe("2026-11-30T08:45:00.000Z")
  })
  it("skips slots already taken", () => {
    const taken = ["2026-11-24T08:45:00.000Z", "2026-11-25T08:45:00.000Z"]
    expect(nextSlot({ schedule, timezone: BERLIN, now: "2026-11-23T09:00:00.000Z", taken })).toBe("2026-11-26T08:45:00.000Z")
  })
  it("returns null when every day is paused", () => {
    const off = schedule.map((d) => ({ ...d, paused: true }))
    expect(nextSlot({ schedule: off, timezone: BERLIN, now: "2026-11-23T07:00:00.000Z" })).toBeNull()
  })
  it("orders multiple times in a day", () => {
    const two = [{ day: "mon", times: ["17:00", "09:45"], paused: false }]
    expect(nextSlot({ schedule: two, timezone: BERLIN, now: "2026-11-23T09:00:00.000Z" })).toBe("2026-11-23T16:00:00.000Z")
  })
})
