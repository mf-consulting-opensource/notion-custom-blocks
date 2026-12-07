import assert from "node:assert/strict"
import { test } from "node:test"
import { curve, fitsNow, focusedMinutes, GAP, plan, stackHeight, WINDOWS, windowAt, windowAtX, xAt, type Level } from "../src/day.ts"
import { energyInput, fromPage, isOnToday, type Task } from "../src/task.ts"

const task = (key: string, energy: Level | null, extra: Partial<Task> = {}): Task => ({
  key, title: key, area: null, note: "", order: 1, status: "Not started", energy, focusedMinutes: 0, completed: null, session: null, ...extra,
})
const keys = (list: Task[]) => list.map((t) => t.key)

test("the windows cover the day and the picture without gaps", () => {
  WINDOWS.slice(1).forEach((w, i) => {
    assert.equal(w.from, WINDOWS[i].to)
    assert.equal(w.x0, WINDOWS[i].x1)
  })
})

test("a full window stays under the curve, one more task sticks out", () => {
  for (const width of [708, 1200, 1400]) {
    for (const w of WINDOWS) {
      const card = Math.min(250, (w.x1 - w.x0) * width - 12) / width
      const mid = (w.x0 + w.x1) / 2
      const under = Math.min(...Array.from({ length: 41 }, (_, i) => curve(mid - card / 2 + (card * i) / 40)))
      const full = stackHeight(w.level, w.room)
      assert.ok(under >= full, `${w.id} at ${width}: curve ${under.toFixed(0)}, stack ${full}`)
      // Extra light work always goes to the evening, so the dip is never overfull.
      if (w.id !== "dip") assert.ok(stackHeight(w.level, w.room + 1) > curve(mid) + 24, `${w.id}: an extra task must show above ${curve(mid).toFixed(0)}`)
    }
  }
})

test("time maps onto the picture and back, and is held at the edges", () => {
  for (const m of [420, 600, 719, 720, 900, 1100, 1319]) assert.equal(windowAtX(xAt(m)).id, windowAt(m)!.id)
  assert.equal(xAt(60), WINDOWS[0].x0)
  assert.equal(xAt(1400), WINDOWS[3].x1)
  assert.equal(windowAt(1320), null)
})

test("light work fills the dip first, then the evening, and skips a dip that is over", () => {
  const light = ["a", "b", "c"].map((k) => task(k, "Light"))
  const noon = plan(light, 600)
  assert.deepEqual([keys(noon.placed.dip), keys(noon.placed.evening)], [["a"], ["b", "c"]])
  const later = plan(light, 840)
  assert.deepEqual([keys(later.placed.dip), keys(later.placed.evening), later.over], [[], ["a", "b", "c"], [{ level: "Light", by: 1 }]])
  assert.equal(plan(light, 1380).placed.evening.length, 3)
})

test("moving the extra deep task to steady balances the day", () => {
  const tasks = [task("talk", "Deep"), task("homepage", "Deep"), task("workshop", "Deep"), task("budget", "Steady"), task("new", null), task("done", "Light", { status: "Done" })]
  const before = plan(tasks, 600)
  assert.deepEqual(before.over, [{ level: "Deep", by: 1 }])
  assert.deepEqual([keys(before.unplaced), keys(before.done)], [["new"], ["done"]])
  const after = plan(tasks.map((t) => (t.key === "workshop" ? { ...t, energy: "Steady" as const } : t)), 600)
  assert.deepEqual([after.over, keys(after.placed.afternoon)], [[], ["workshop", "budget"]])
})

test("what fits now needs this much energy or less, and a running session wins", () => {
  const tasks = [task("deep", "Deep"), task("light", "Light"), task("steady", "Steady")]
  assert.equal(fitsNow(tasks, 600, 0)?.key, "deep")
  assert.equal(fitsNow(tasks, 900, 0)?.key, "steady")
  assert.equal(fitsNow(tasks, 780, 0)?.key, "light")
  assert.equal(fitsNow(tasks.slice(0, 2), 900, 0)?.key, "light")
  assert.equal(fitsNow(tasks.slice(0, 1), 780, 0), null)
  assert.equal(fitsNow(tasks, 1350, 0), null)
  assert.equal(fitsNow(tasks, 300, 0)?.key, "deep")
  const running = task("run", "Deep", { session: { state: "Running", minutes: 25, seconds: 0, startedMs: 0 } })
  assert.equal(fitsNow([...tasks, running], 780, 60_000)?.key, "run")
  assert.equal(fitsNow([...tasks, running], 780, 26 * 60_000)?.key, "light")
})

test("energy survives the trip through the row, and an unknown option counts as not placed", () => {
  const read = (energy: { type: "select"; select: { name: string } | null }) =>
    fromPage("x", { getPropertyByKey: (k) => k === "energy" ? { ...energy, id: k } : null }).energy
  for (const l of ["Deep", "Steady", "Light"] as const) assert.equal(read(energyInput(l).energy), l)
  assert.equal(read(energyInput(null).energy), null)
  assert.equal(read({ type: "select", select: { name: "Heroic" } }), null)
})

test("today and focused minutes follow the Today block", () => {
  const done = task("d", "Light", { status: "Done", focusedMinutes: 10, completed: { day: "2026-12-04", time: "08:40" } })
  assert.equal(isOnToday(done, "2026-12-04"), true)
  assert.equal(isOnToday(done, "2026-12-05"), false)
  assert.equal(focusedMinutes([done, task("a", "Deep", { focusedMinutes: 0.8 })]), 10.8)
})

test("restricted task text uses placeholders and readable text keeps its formatting runs", () => {
  const hidden = fromPage("row-id", {
    getPropertyByKey: (key) => key === "title"
      ? { id: key, type: "title", restricted: true, title: null }
      : { id: key, type: "rich_text", restricted: true, richText: null },
  })
  assert.deepEqual([hidden.key, hidden.title, hidden.note], ["row-id", "Untitled", ""])

  const readable = fromPage("row-id", {
    getPropertyByKey: (key) => key === "note"
      ? { id: key, type: "rich_text", richText: [{ plainText: "Next " }, { plainText: "step" }] }
      : null,
  })
  assert.equal(readable.note, "Next step")
})
