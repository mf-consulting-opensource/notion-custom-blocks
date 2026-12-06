import { describe, expect, it } from "vitest"
import type { Post } from "../blocks/scheduler/src/data.ts"
import { canDrag, HOLD_MS, inFlight, MAX_MOVES, planDrop, planned, stillValid, timeOf, type Moves } from "../blocks/scheduler/src/moves.ts"
import { dayInfo } from "../blocks/scheduler/src/time.ts"

// Tue 24 Nov 2026, 12:00 Berlin. Queue slots are 09:45 Berlin = 08:45Z.
const NOW = new Date("2026-11-24T11:00:00.000Z")
const WED = "2026-11-25T08:45:00.000Z"
const THU = "2026-11-26T08:45:00.000Z"
const FRI = "2026-11-27T08:45:00.000Z"
const MON2 = "2026-11-30T08:45:00.000Z"

function post(key: string, fields: Partial<Post> = {}): Post {
  return {
    key, ref: null as never, title: key, text: `Post ${key}`, status: "scheduled", deferred: false, pendingAction: null,
    sendStatus: "Scheduled", queueId: `b-${key}`, scheduledFor: WED, scheduleMode: "Next slot", requestedTime: null,
    request: null, error: null, media: [], signalIds: [], socialCutIds: [], publishedAt: null, url: null,
    metrics: { impressions: null, reactions: null, comments: null, reach: null, engagementRate: null, videoViews: null },
    metricsAsOf: null, lastEdited: "2026-11-24T10:00:00.000Z", created: null, ...fields,
  }
}
const ok = (r: Moves | { refused: string }): Moves => {
  if ("refused" in r) throw new Error(`refused: ${r.refused}`)
  return r
}
const same = (a: string | null, b: string) => a !== null && Date.parse(a) === Date.parse(b)

describe("canDrag", () => {
  it("allows a scheduled post that isn't due soon", () => {
    expect(canDrag(post("a"), NOW)).toBe(true)
  })
  it("refuses published, failed, draft, sending and pending posts", () => {
    expect(canDrag(post("a", { status: "published" }), NOW)).toBe(false)
    expect(canDrag(post("a", { status: "failed" }), NOW)).toBe(false)
    expect(canDrag(post("a", { status: "draft", queueId: null }), NOW)).toBe(false)
    expect(canDrag(post("a", { status: "sending", pendingAction: "reschedule" }), NOW)).toBe(false)
    expect(canDrag(post("a", { request: { action: "reschedule", id: "r", at: NOW.toISOString(), claim: null, tries: 0 } }), NOW)).toBe(false)
    expect(canDrag(post("a", { queueId: null }), NOW)).toBe(false)
  })
  it("refuses a post due within 10 minutes", () => {
    expect(canDrag(post("a", { scheduledFor: "2026-11-24T11:09:00.000Z" }), NOW)).toBe(false)
    expect(canDrag(post("a", { scheduledFor: "2026-11-24T11:11:00.000Z" }), NOW)).toBe(true)
  })
})

describe("timeOf", () => {
  it("is the requested time while a reschedule is pending", () => {
    expect(timeOf(post("a", { status: "sending", pendingAction: "reschedule", requestedTime: FRI }))).toBe(FRI)
  })
  it("is the scheduled time otherwise, the publish date for published posts, null for drafts", () => {
    expect(timeOf(post("a"))).toBe(WED)
    expect(timeOf(post("a", { status: "published", publishedAt: "2026-11-20T08:45:00.000Z" }))).toBe("2026-11-20T08:45:00.000Z")
    expect(timeOf(post("a", { status: "draft", scheduledFor: null }))).toBeNull()
  })
})

describe("planDrop", () => {
  const a = post("a", { scheduledFor: WED })
  const b = post("b", { scheduledFor: THU })

  it("moves a post to an open slot", () => {
    expect(ok(planDrop([], [a, b], "a", { kind: "slot", at: FRI }, NOW))).toEqual([{ key: "a", from: WED, to: FRI }])
  })

  it("swaps two posts when dropped on another post", () => {
    const moves = ok(planDrop([], [a, b], "a", { kind: "post", key: "b" }, NOW))
    expect(moves).toEqual(expect.arrayContaining([{ key: "a", from: WED, to: THU }, { key: "b", from: THU, to: WED }]))
    expect(moves).toHaveLength(2)
  })

  it("swaps using the other post's planned time", () => {
    const first = ok(planDrop([], [a, b], "b", { kind: "slot", at: MON2 }, NOW))
    const moves = ok(planDrop(first, [a, b], "a", { kind: "post", key: "b" }, NOW))
    expect(moves).toEqual(expect.arrayContaining([{ key: "a", from: WED, to: MON2 }, { key: "b", from: THU, to: WED }]))
  })

  it("dropping on a day keeps the time of day", () => {
    const sat = dayInfo(4, NOW) // Saturday 28 Nov
    const moves = ok(planDrop([], [post("a", { scheduledFor: "2026-11-25T14:30:00.000Z" })], "a", { kind: "day", day: sat }, NOW))
    expect(moves).toHaveLength(1)
    expect(same(moves[0]!.to, "2026-11-28T14:30:00.000Z")).toBe(true)
  })

  it("moving a post back to its original time removes its move", () => {
    const first = ok(planDrop([], [a, b], "a", { kind: "slot", at: FRI }, NOW))
    expect(ok(planDrop(first, [a, b], "a", { kind: "slot", at: WED }, NOW))).toEqual([])
  })

  it("moving a moved post again replaces its move", () => {
    const first = ok(planDrop([], [a, b], "a", { kind: "slot", at: FRI }, NOW))
    expect(ok(planDrop(first, [a, b], "a", { kind: "slot", at: MON2 }, NOW))).toEqual([{ key: "a", from: WED, to: MON2 }])
  })

  it("a swap that undoes an earlier swap clears both moves", () => {
    const first = ok(planDrop([], [a, b], "a", { kind: "post", key: "b" }, NOW))
    expect(ok(planDrop(first, [a, b], "a", { kind: "post", key: "b" }, NOW))).toEqual([])
  })

  it("dropping a post on its own place changes nothing", () => {
    expect(ok(planDrop([], [a, b], "a", { kind: "slot", at: WED }, NOW))).toEqual([])
    expect(ok(planDrop([], [a, b], "a", { kind: "post", key: "a" }, NOW))).toEqual([])
  })

  it("refuses posts that can't be dragged", () => {
    expect(planDrop([], [post("p", { status: "published" })], "p", { kind: "slot", at: FRI }, NOW)).toHaveProperty("refused")
    expect(planDrop([], [a], "missing", { kind: "slot", at: FRI }, NOW)).toHaveProperty("refused")
  })

  it("refuses a swap with a post that can't move", () => {
    const pub = post("p", { status: "published", scheduledFor: THU, publishedAt: THU })
    expect(planDrop([], [a, pub], "a", { kind: "post", key: "p" }, NOW)).toHaveProperty("refused")
  })

  it("refuses targets in the past or under 10 minutes ahead", () => {
    expect(planDrop([], [a], "a", { kind: "slot", at: "2026-11-24T08:45:00.000Z" }, NOW)).toHaveProperty("refused")
    expect(planDrop([], [a], "a", { kind: "slot", at: "2026-11-24T11:05:00.000Z" }, NOW)).toHaveProperty("refused")
    expect(planDrop([], [a], "a", { kind: "day", day: dayInfo(-1, NOW) }, NOW)).toHaveProperty("refused")
  })

  it("refuses a day drop onto a time another post holds", () => {
    // b sits at Thu 09:45; a (also 09:45) dropped on Thursday would double-book it.
    expect(planDrop([], [a, b], "a", { kind: "day", day: dayInfo(2, NOW) }, NOW)).toHaveProperty("refused")
  })

  it("holds at most MAX_MOVES moves", () => {
    const posts = Array.from({ length: MAX_MOVES + 1 }, (_, i) => post(`p${i}`, { scheduledFor: new Date(Date.parse(WED) + i * 3600_000).toISOString() }))
    let moves: Moves = []
    for (let i = 0; i < MAX_MOVES; i++) moves = ok(planDrop(moves, posts, `p${i}`, { kind: "slot", at: new Date(Date.parse(MON2) + i * 86400_000).toISOString() }, NOW))
    expect(moves).toHaveLength(MAX_MOVES)
    expect(planDrop(moves, posts, `p${MAX_MOVES}`, { kind: "slot", at: "2026-12-20T08:45:00.000Z" }, NOW)).toHaveProperty("refused")
  })
})

describe("planDrop with held (applied, not yet settled) moves", () => {
  const a = post("a", { scheduledFor: WED })
  const b = post("b", { scheduledFor: THU })
  const held = [{ key: "a", from: WED, to: FRI }]

  it("refuses a held post and a held swap target", () => {
    expect(planDrop([], [a, b], "a", { kind: "slot", at: MON2 }, NOW, held)).toHaveProperty("refused")
    expect(planDrop([], [a, b], "b", { kind: "post", key: "a" }, NOW, held)).toHaveProperty("refused")
  })
  it("counts a held post at its target when checking a day drop", () => {
    // a is held at Fri 09:45; b (09:45) dropped on Friday would double-book it.
    expect(planDrop([], [a, b], "b", { kind: "day", day: dayInfo(3, NOW) }, NOW, held)).toHaveProperty("refused")
    // ...and Wednesday is free again.
    expect(ok(planDrop([], [a, b], "b", { kind: "day", day: dayInfo(1, NOW) }, NOW, held))).toEqual([{ key: "b", from: THU, to: WED }])
  })
})

describe("a staged move keeps its first origin", () => {
  it("re-dragging keeps from, so stillValid still sees an external change", () => {
    const a = post("a", { scheduledFor: WED })
    const first = ok(planDrop([], [a], "a", { kind: "slot", at: FRI }, NOW))
    const changed = post("a", { scheduledFor: MON2 }) // someone moved the row meanwhile
    const again = ok(planDrop(first, [changed], "a", { kind: "slot", at: "2026-12-01T08:45:00.000Z" }, NOW))
    expect(again).toEqual([{ key: "a", from: WED, to: "2026-12-01T08:45:00.000Z" }])
    expect(stillValid(again, [changed], NOW).apply).toEqual([])
  })
  it("moving back to the first origin removes the move even if the row changed", () => {
    const a = post("a", { scheduledFor: WED })
    const first = ok(planDrop([], [a], "a", { kind: "slot", at: FRI }, NOW))
    expect(ok(planDrop(first, [post("a", { scheduledFor: THU })], "a", { kind: "slot", at: WED }, NOW))).toEqual([])
  })
})

describe("planned", () => {
  it("puts moved posts at their target and remembers where they came from", () => {
    const a = post("a", { scheduledFor: WED })
    const b = post("b", { scheduledFor: THU })
    const out = planned([a, b], [{ key: "a", from: WED, to: FRI }])
    expect(out.find((p) => p.key === "a")).toMatchObject({ at: FRI, movedFrom: WED })
    expect(out.find((p) => p.key === "b")).toMatchObject({ at: THU, movedFrom: null })
  })
})

describe("stillValid", () => {
  it("keeps moves whose post is still where the move started", () => {
    const a = post("a", { scheduledFor: WED })
    expect(stillValid([{ key: "a", from: WED, to: FRI }], [a], NOW)).toEqual({ apply: [{ key: "a", from: WED, to: FRI }], dropped: [] })
  })

  it("drops moves whose post changed, vanished or is now pending", () => {
    const moves = [
      { key: "moved", from: WED, to: FRI },
      { key: "gone", from: WED, to: FRI },
      { key: "pub", from: WED, to: FRI },
      { key: "late", from: WED, to: "2026-11-24T11:05:00.000Z" },
    ]
    const posts = [post("moved", { scheduledFor: THU }), post("pub", { status: "published" }), post("late")]
    const out = stillValid(moves, posts, NOW)
    expect(out.apply).toEqual([])
    expect(out.dropped.map((d) => d.move.key)).toEqual(["moved", "gone", "pub", "late"])
    for (const d of out.dropped) expect(d.why).toMatch(/\w/)
  })
})

describe("inFlight", () => {
  const move = { key: "a", from: WED, to: FRI }
  const at = Date.parse("2026-11-24T11:00:00.000Z")

  it("holds an applied move until the row shows it", () => {
    expect(inFlight([{ move, at }], [post("a")], NOW)).toEqual({ holding: [{ move, at }], done: [] })
  })
  it("keeps tracking while the request is pending, and lets go once the new time lands", () => {
    const pending = post("a", { status: "sending", pendingAction: "reschedule", requestedTime: FRI, request: { action: "reschedule", id: "r", at: NOW.toISOString(), claim: null, tries: 0 } })
    expect(inFlight([{ move, at }], [pending], NOW)).toEqual({ holding: [{ move, at }], done: [] })
    expect(inFlight([{ move, at }], [post("a", { scheduledFor: FRI })], NOW)).toEqual({ holding: [], done: [{ move, error: null }] })
  })
  it("reports the publisher's error when the reschedule failed", () => {
    const failed = post("a", { error: "Couldn't reschedule: the queue said no", lastEdited: "2026-11-24T11:00:00.000Z" })
    expect(inFlight([{ move, at }], [failed], NOW).done).toEqual([{ move, error: "Couldn't reschedule: the queue said no" }])
  })
  it("ignores an error the row already had before the move", () => {
    const stale = post("a", { error: "old problem", lastEdited: "2026-11-24T09:00:00.000Z" })
    expect(inFlight([{ move, at }], [stale], NOW).holding).toEqual([{ move, at }])
  })
  it("gives up after the hold time or when the post is gone", () => {
    expect(inFlight([{ move, at: at - HOLD_MS - 1 }], [post("a")], NOW)).toEqual({ holding: [], done: [{ move, error: null }] })
    expect(inFlight([{ move, at }], [], NOW).holding).toEqual([])
  })
})
