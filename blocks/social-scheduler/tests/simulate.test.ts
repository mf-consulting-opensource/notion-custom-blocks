import { describe, expect, it, vi } from "vitest"

vi.mock("@notionhq/custom-blocks/react", () => ({}))
vi.mock("@notionhq/custom-blocks/data-sources", () => ({ NotionDataSource: {} }))
vi.mock("@notionhq/custom-blocks/pages", () => ({}))

import { newRequest, parseRequest, type RequestAction } from "../blocks/scheduler/src/lib/request.ts"
import { needsWork, receiptId, simulate, type Facts } from "../blocks/scheduler/src/simulate.ts"

// Thursday 3 Dec 2026, 17:00 in Berlin. The next slots: Fri 4, Mon 7, Tue 8 at 09:45 (08:45 UTC).
const NOW = "2026-12-03T16:00:00.000Z"
const FRI = "2026-12-04T08:45:00.000Z"
const MON = "2026-12-07T08:45:00.000Z"
const ID = "ab12cd34-0000-4000-8000-000000000000"
const ask = (action: RequestAction) => parseRequest(newRequest(action, NOW, ID))
const row = (f: Partial<Facts> = {}): Facts => ({ key: "p1", account: "Personal", sendStatus: null, queueId: null, scheduledFor: null, scheduleMode: null, requestedTime: null, request: null, ...f })
const queued = (f: Partial<Facts> = {}) => row({ sendStatus: "Scheduled", queueId: "SIM-OLD", scheduledFor: FRI, scheduleMode: "Next slot", ...f })

describe("queueing", () => {
  it("takes the next free weekday slot and skips taken ones and the weekend", () => {
    const send = row({ sendStatus: "Sending", scheduleMode: "Next slot", request: ask("send") })
    expect(simulate(send, [], NOW)).toMatchObject({ sendStatus: "Scheduled", linkedinStatus: "Scheduled", scheduledFor: FRI, sendRequest: "" })
    expect(simulate(send, [FRI], NOW)?.scheduledFor).toBe(MON)
  })
  it("keeps 09:45 in Berlin across the clock change", () => {
    const send = row({ sendStatus: "Sending", scheduleMode: "Next slot", request: ask("send") })
    expect(simulate(send, [], "2026-03-27T12:00:00.000Z")?.scheduledFor).toBe("2026-03-30T07:45:00.000Z")
  })
  it("uses the exact time asked for", () => {
    const p = simulate(row({ sendStatus: "Sending", scheduleMode: "Exact time", requestedTime: "2026-12-05T11:00:00+01:00", request: ask("send") }), [], NOW)
    expect(p?.scheduledFor).toBe("2026-12-05T10:00:00.000Z")
  })
  it("refuses a time that has passed and leaves the post a draft", () => {
    const p = simulate(row({ sendStatus: "Sending", scheduleMode: "Exact time", requestedTime: "2026-12-03T15:00:00.000Z", request: ask("send") }), [], NOW)
    expect(p).toMatchObject({ sendStatus: "Error", linkedinStatus: "Draft", sendRequest: "" })
    expect(p?.scheduledFor).toBeUndefined()
  })
})

describe("a queued post", () => {
  it("moves and keeps its receipt ID", () => {
    expect(simulate(queued({ scheduleMode: "Exact time", requestedTime: MON, request: ask("reschedule") }), [], NOW)).toMatchObject({ scheduledFor: MON, queueId: "SIM-OLD" })
  })
  it("stays where it was when the move is impossible", () => {
    const p = simulate(queued({ scheduleMode: "Exact time", requestedTime: "2026-12-01T08:45:00.000Z", request: ask("reschedule") }), [], NOW)
    expect(p).toEqual({ sendRequest: "", sendError: "That time has passed. Pick a later one." })
  })
  it("goes back to a draft with no receipt left", () => {
    expect(simulate(queued({ request: ask("unschedule") }), [], NOW)).toEqual({ sendStatus: "Unscheduled", linkedinStatus: "Draft", queueId: "", scheduledFor: null, sendRequest: "", sendError: "", receipt: "" })
  })
  it("keeps its time when only the text changes", () => {
    const p = simulate(queued({ request: ask("edit") }), [], NOW)
    expect(p?.scheduledFor).toBeUndefined()
    expect(p?.sendRequest).toBe("")
  })
  it("is published once its time has come, and not before", () => {
    expect(needsWork(queued(), NOW)).toBe(false)
    expect(simulate(queued(), [], "2026-12-04T08:46:00.000Z")).toMatchObject({ sendStatus: "Sent", linkedinStatus: "Published", date: FRI })
  })
})

describe("honesty", () => {
  it("labels every receipt it writes", () => {
    const cases: Facts[] = [
      row({ sendStatus: "Sending", scheduleMode: "Next slot", request: ask("send") }),
      row({ sendStatus: "Sending", scheduleMode: "Now", request: ask("send") }),
      row({ sendStatus: "Sending", scheduleMode: "Exact time", requestedTime: "2026-12-01T08:45:00.000Z", request: ask("send") }),
      row({ sendStatus: "Error", scheduleMode: "Next slot", request: ask("retry") }),
      queued({ request: ask("edit") }),
      queued({ scheduledFor: "2026-12-03T08:45:00.000Z" }),
    ]
    for (const c of cases) expect(simulate(c, [], NOW)?.receipt).toMatch(/^Simulated · /)
  })
  it("gives the same request the same ID, so two open copies agree", () => {
    expect(receiptId(ID)).toBe("SIM-AB12CD34")
  })
  it("leaves rows it doesn't own, finished rows and idle rows alone", () => {
    expect(simulate(row({ account: "Company", sendStatus: "Sending", request: ask("send") }), [], NOW)).toBeNull()
    expect(simulate(row(), [], NOW)).toBeNull()
    expect(simulate(row({ sendStatus: "Sent", queueId: "SIM-OLD", request: ask("unschedule") }), [], NOW)).toEqual({ sendRequest: "" })
  })
})
