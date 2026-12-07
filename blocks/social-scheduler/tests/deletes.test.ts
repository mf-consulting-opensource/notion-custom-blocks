import { describe, expect, it } from "vitest"
import type { Post } from "../blocks/scheduler/src/data.ts"
import { hide, NO_DELETES, restore, saved, savedText, settle, visible, type Deletes, type Snapshot } from "../blocks/scheduler/src/deletes.ts"

const T0 = "2026-11-26T10:00:00.000Z" // the rows' last edit before the delete
const T1 = "2026-11-26T10:01:00.000Z"
const T2 = "2026-11-26T10:02:00.000Z"

function post(key: string, fields: Partial<Post> = {}): Post {
  return {
    key, ref: null as never, title: key, text: `Post ${key}`, status: "draft", deferred: false, pendingAction: null,
    sendStatus: null, queueId: null, scheduledFor: null, scheduleMode: null, requestedTime: null,
    request: null, error: null, media: [], signalIds: [], socialCutIds: [], publishedAt: null, url: null,
    metrics: { impressions: null, reactions: null, comments: null, reach: null, engagementRate: null, videoViews: null },
    metricsAsOf: null, lastEdited: T0, created: null, account: "Personal", ...fields,
  }
}
const ready = (items: Post[], extra: { refreshing?: boolean; truncated?: boolean } = {}): Snapshot => ({ status: "ready", items, ...extra })
const keys = (ps: Post[]) => ps.map((p) => p.key)
const textOf = (ps: Post[], key: string) => ps.find((p) => p.key === key)?.text
/** One live-query delivery: settle against it, then show it (what App does on every snapshot). */
const deliver = (d: Deletes, ps: Post[]) => {
  const next = settle(d, ready(ps))
  return { d: next, shown: visible(next, ps) }
}

const a = post("a")
const b = post("b")
const c = post("c")

describe("a deleted draft", () => {
  it("leaves the list at once, while the live query still delivers its row", () => {
    // The bug this guards against: the row was archived in Notion, but the subscription kept delivering it.
    expect(keys(visible(hide(NO_DELETES, b), [a, b, c]))).toEqual(["a", "c"])
  })

  it("stays gone across later snapshots that still carry the stale row", () => {
    let d = hide(NO_DELETES, b)
    for (let i = 0; i < 3; i++) {
      const r = deliver(d, [a, b, c])
      d = r.d
      expect(keys(r.shown)).toEqual(["a", "c"])
    }
  })

  it("is forgotten once the query drops the row, so a later restore elsewhere shows again", () => {
    let d = hide(NO_DELETES, b)
    d = deliver(d, [a, c]).d // the query caught up
    expect(keys(deliver(d, [a, b, c]).shown)).toEqual(["a", "b", "c"]) // unarchived in Notion by hand
  })

  it("survives incomplete snapshots: loading, failed, refreshing or truncated queries don't show it's gone", () => {
    // Senior review: these deliver no rows (or not all), which isn't "gone"; the stale row may come back after.
    const d = hide(NO_DELETES, b)
    expect(settle(d, { status: "loading" })).toBe(d)
    expect(settle(d, { status: "error", message: "timeout" })).toBe(d)
    expect(settle(d, ready([], { refreshing: true }))).toBe(d)
    expect(settle(d, ready([a, c], { truncated: true }))).toBe(d) // the row sits past the limit
    expect(keys(deliver(d, [a, b, c]).shown)).toEqual(["a", "c"]) // back inside the window: still hidden
  })

  it("hides only its own row", () => {
    expect(keys(visible(hide(hide(NO_DELETES, a), c), [a, b, c]))).toEqual(["b"])
  })
})

describe("Undo (restore)", () => {
  const back = post("b", { text: "after the last save", lastEdited: T1 }) // the unarchive's snapshot

  it("brings the draft back at once while the query still delivers its row", () => {
    let d = deliver(hide(NO_DELETES, b), [a, b, c]).d
    d = restore(d, back)
    expect(keys(deliver(d, [a, b, c]).shown)).toEqual(["a", "b", "c"])
  })

  it("brings the draft back at once after the query dropped its row and doesn't redeliver it", () => {
    let d = deliver(hide(NO_DELETES, b), [a, c]).d
    d = restore(d, back)
    const r = deliver(d, [a, c])
    expect(keys(r.shown)).toEqual(["a", "c", "b"])
    expect(keys(deliver(r.d, [a, c]).shown)).toEqual(["a", "c", "b"]) // and stays back
  })

  it("keeps the unarchive's snapshot over the stale pre-delete row, through a delayed removal", () => {
    // Senior review: Undo → the query still carries the pre-delete row → the archive's removal lands late.
    const d = restore(hide(NO_DELETES, b), back)
    let r = deliver(d, [a, b, c])
    expect(textOf(r.shown, "b")).toBe("after the last save")
    r = deliver(r.d, [a, c]) // the delayed removal
    expect(keys(r.shown)).toEqual(["a", "c", "b"])
    r = deliver(r.d, [a, b, c])
    expect(keys(r.shown)).toEqual(["a", "b", "c"])
    expect(textOf(r.shown, "b")).toBe("after the last save") // in place, as the copy
  })

  it("gives way to the live row once it's edited after the delete, even in the unarchive's own tick", () => {
    // Senior review: an edit stamped like the unarchive must not be masked by the copy.
    const d = restore(hide(NO_DELETES, b), back)
    const live = post("b", { text: "edited elsewhere", lastEdited: T1 })
    const r = deliver(d, [a, c, live])
    expect(textOf(r.shown, "b")).toBe("edited elsewhere")
    expect(keys(visible(r.d, [a, c]))).toEqual(["a", "c"]) // the copy is gone: the live row owns it now
  })

  it("follows the block's own saves, so reopening never loads text older than what was saved", () => {
    let d = restore(hide(NO_DELETES, b), back)
    d = saved(d, post("b", { text: "typed after Undo", lastEdited: T0 })) // a coarse tick equal to the deleted row's
    expect(textOf(deliver(d, [a, b, c]).shown, "b")).toBe("typed after Undo")
    expect(textOf(deliver(d, [a, c]).shown, "b")).toBe("typed after Undo")
  })

  it("keeps the acknowledged text if the read after saving a restored draft fails", () => {
    const d = restore(hide(NO_DELETES, b), back)
    const changed = savedText(d, b.key, "saved while the read was unavailable", null)
    expect(textOf(deliver(changed, [a, c]).shown, "b")).toBe("saved while the read was unavailable")
  })

  it("can be deleted again", () => {
    let d = restore(hide(NO_DELETES, b), back)
    d = hide(d, back)
    expect(keys(visible(d, [a, c]))).toEqual(["a", "c"])
    expect(keys(visible(d, [a, b, c]))).toEqual(["a", "c"])
  })
})

describe("saved / settle identity", () => {
  it("returns the same state when nothing changed, so React bails out of the re-render", () => {
    const d = hide(NO_DELETES, b)
    expect(settle(d, ready([a, b, c]))).toBe(d)
    expect(settle(NO_DELETES, ready([a, b]))).toBe(NO_DELETES)
    expect(saved(d, post("a", { lastEdited: T2 }))).toBe(d)
  })
})
