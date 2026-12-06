import { describe, expect, it } from "vitest"
import { parseWhen } from "../blocks/scheduler/src/lib/parse-when.ts"

const weekdays = ["mon", "tue", "wed", "thu", "fri"].map((day) => ({ day, times: ["09:45"], paused: false }))
const schedule = [...weekdays, { day: "sat", times: ["09:45"], paused: true }, { day: "sun", times: ["09:45"], paused: true }]
const ctx = (now = "2026-11-23T09:15:00.000Z", taken: string[] = []) => ({ now, timezone: "Europe/Berlin", schedule, taken }) // Mon 10:15 Berlin
const at = (raw: string, c = ctx()) => {
  const r = parseWhen(raw, c)
  return r && "at" in r ? r.at : r
}

describe("parseWhen (Europe/Berlin)", () => {
  it.each([
    ["tue 9", "2026-11-24T08:00:00.000Z"],
    ["sat 11", "2026-11-28T10:00:00.000Z"],
    ["morgen 8:30", "2026-11-24T07:30:00.000Z"],
    ["fri 9:45", "2026-11-27T08:45:00.000Z"],
    ["Thursday 3pm", "2026-11-26T14:00:00.000Z"],
    ["heute 18 uhr", "2026-11-23T17:00:00.000Z"],
    ["2.12. 10:00", "2026-12-02T09:00:00.000Z"],
    ["übermorgen 7", "2026-11-25T06:00:00.000Z"],
    ["in 3 days", "2026-11-26T08:45:00.000Z"],
    ["mon 9", "2026-11-30T08:00:00.000Z"],
    ["9", "2026-11-24T08:00:00.000Z"],
    ["next fri 10", "2026-11-27T09:00:00.000Z"],
  ])("%s → %s", (raw, want) => {
    expect(at(raw)).toBe(want)
  })

  it("picks the first free queue slot when only a day is given", () => {
    expect(at("wed")).toBe("2026-11-25T08:45:00.000Z")
    expect(at("sat")).toBe("2026-11-28T09:00:00.000Z") // weekend default 10:00 Berlin
  })

  it("handles the day daylight saving starts", () => {
    expect(at("sun 9", ctx("2027-03-26T11:00:00.000Z"))).toBe("2027-03-28T07:00:00.000Z")
  })

  it("explains invalid or past input", () => {
    expect(parseWhen("", ctx())).toBeNull()
    expect(parseWhen("banana", ctx())).toEqual({ err: "Try “wed 9:45”, “sat 11” or “2.12. 10:00”" })
    expect(parseWhen("today 8", ctx())).toEqual({ err: "That time has already passed" })
    expect(parseWhen("31.12. 25:00", ctx())).toEqual({ err: "Try “wed 9:45”, “sat 11” or “2.12. 10:00”" })
  })
})
