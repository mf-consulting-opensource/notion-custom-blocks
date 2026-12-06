import { describe, expect, it } from "vitest"
import { cutList, type CutFacts } from "../blocks/scheduler/src/lib/cut-list.ts"

const cut = (key: string, fields: Partial<CutFacts> = {}): CutFacts => ({
  key, status: "Ready to Post", cutId: `ep1/${key}`, videoId: "yt1", finalSha: "f1", created: "2026-11-20T10:00:00.000Z", postIds: [], ...fields,
})

describe("cutList", () => {
  it("lists Ready to Post cuts, newest first", () => {
    const { items } = cutList([
      cut("a", { created: "2026-11-20T10:00:00.000Z" }),
      cut("b", { created: "2026-11-22T10:00:00.000Z" }),
      cut("c", { status: "Rendered", created: "2026-11-23T10:00:00.000Z" }),
      cut("d", { status: "Dropped" }),
      cut("e", { status: "Proposed" }),
    ])
    expect(items.map((c) => c.key)).toEqual(["b", "a"])
  })

  it("hides a cut that has a post, behind showUsed", () => {
    const cuts = [cut("a", { postIds: ["p1"] }), cut("b"), cut("c")]
    const hiddenView = cutList(cuts, { usedKeys: new Set(["c"]) })
    expect(hiddenView.items.map((c) => c.key)).toEqual(["b"])
    expect(hiddenView.hidden).toBe(2)
    const all = cutList(cuts, { usedKeys: new Set(["c"]), showUsed: true })
    expect(all.items.filter((c) => c.used).map((c) => c.key).sort()).toEqual(["a", "c"])
  })

  it("marks a cut stale when a newer row of the same video has another final", () => {
    const { items } = cutList([
      cut("old", { finalSha: "f1", created: "2026-11-20T10:00:00.000Z" }),
      cut("new", { finalSha: "f2", status: "Rendered", created: "2026-11-21T10:00:00.000Z" }),
      cut("same", { finalSha: "f2", created: "2026-11-21T09:00:00.000Z" }),
      cut("other", { videoId: "yt2", finalSha: "f9", created: "2026-11-19T10:00:00.000Z" }),
      cut("unknown", { finalSha: null, created: "2026-11-19T10:00:00.000Z" }),
    ])
    const stale = Object.fromEntries(items.map((c) => [c.key, c.stale]))
    expect(stale).toEqual({ old: true, same: false, other: false, unknown: false })
  })

  it("groups by the Cut ID slug when Video ID is empty", () => {
    const { items } = cutList([
      cut("x", { videoId: null, cutId: "ep2/x", finalSha: "f1", created: "2026-11-20T10:00:00.000Z" }),
      cut("y", { videoId: null, cutId: "ep2/y", finalSha: "f2", created: "2026-11-21T10:00:00.000Z" }),
      cut("z", { videoId: null, cutId: "ep3/z", finalSha: "f3", created: "2026-11-22T10:00:00.000Z" }),
    ])
    expect(items.find((c) => c.key === "x")!.stale).toBe(true)
    expect(items.find((c) => c.key === "z")!.stale).toBe(false)
  })

})
