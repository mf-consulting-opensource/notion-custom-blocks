import assert from "node:assert/strict"
import { existsSync, readFileSync } from "node:fs"
import { test } from "node:test"
import { toDay as D, toIso } from "../shared/calendar.ts"
import { fromToday, readGates } from "../shared/gates.ts"
import { impact } from "../shared/impact.ts"
import { analyse, slip, type Task } from "../shared/schedule.ts"
import { buildProject } from "../seed/project.ts"

const seed = buildProject()
const gate = (tasks: Task[], ref: string, today = "2026-12-04") => readGates(tasks, D(today)).gates.find((g) => g.task.ref === ref)!
const finish = (tasks: Task[], ...refs: string[]) => tasks.map((t) => (refs.includes(t.ref) ? { ...t, status: "Done" as const } : t))
const refs = (list: { task: Task }[]) => list.map((m) => m.task.ref)

// Only when the Waterfall page block sits next to this folder, as in the repository.
const sibling = new URL("../../waterfall/blocks/waterfall/src/", import.meta.url)
test("the engine files are the page block's, byte for byte", { skip: !existsSync(sibling) && "../waterfall isn't next to this folder" }, () => {
  for (const f of ["calendar", "schedule", "changes", "format"])
    assert.equal(readFileSync(new URL(`../shared/${f}.ts`, import.meta.url), "utf8"), readFileSync(new URL(`${f}.ts`, sibling), "utf8"), f)
})

test("3.4 three days late moves 14 rows, four phases, four milestones and opening day", () => {
  const s = slip(seed, "3.4", 3)
  const i = impact(s)
  assert.equal(s.changes.length, 14)
  assert.equal(i.delivery, 3)
  assert.deepEqual(refs(i.milestones), ["3.7", "4.6", "5.6", "6.5"])
  assert.equal(1 + i.milestones.length + i.phases.flatMap((p) => p.tasks).length, 14, "every row is listed once")
  assert.equal(toIso(i.self!.to.end), "2026-12-21")
  assert.equal(toIso(i.milestones.at(-1)!.to.end), "2027-02-26")
  assert.deepEqual(i.phases.map((p) => p.phase[0]), ["3", "4", "5", "6"])
})

test("a task with slack holds opening day until the slack is used up", () => {
  assert.equal(analyse(seed).slack.get("3.3"), 3)
  const three = impact(slip(seed, "3.3", 3))
  assert.equal(three.delivery, 0)
  assert.deepEqual([three.milestones.length, three.phases.flatMap((p) => p.tasks).length], [0, 0])
  assert.deepEqual(three.absorbed.map((t) => t.ref), ["3.5"])
  assert.equal(impact(slip(seed, "3.3", 4)).delivery, 1)
})

test("a milestone, and a task nothing depends on", () => {
  assert.deepEqual(refs(impact(slip(seed, "4.6", 2)).milestones), ["5.6", "6.5"])
  const last = impact(slip(seed, "6.5", 2))
  assert.deepEqual([last.delivery, last.milestones.length, last.phases.flatMap((p) => p.tasks).length], [2, 0, 0])
  const loose: Task = { ...seed[0], id: "x", ref: "7.1", title: "Loose end", milestone: false, dependsOn: [], status: "Not started", start: D("2026-12-14"), end: D("2026-12-15") }
  const alone = slip([...seed, loose], "x", 2)
  assert.equal(alone.changes.length, 1)
  assert.equal(impact(alone).delivery, 0)
})

test("gates come in date order and count every task upstream once", () => {
  const { gates } = readGates(seed, D("2026-12-04"))
  assert.deepEqual(refs(gates), ["1.1", "1.4", "2.5", "3.7", "4.6", "5.6", "6.5"])
  assert.deepEqual(gates.map((g) => g.passed), [true, true, true, false, false, false, false])
  const all = seed.filter((t) => !t.milestone)
  assert.equal(gates.at(-1)!.done + gates.at(-1)!.open, all.length, "everything leads to opening day")
  assert.deepEqual([gates[3].done, gates[3].open], [6, 6])
  for (const g of gates) assert.equal(g.late, 0, `${g.task.ref} is on track on 4 December`)
})

test("finishing the holding task brings up the next one", () => {
  assert.equal(gate(seed, "3.7").holding!.task.ref, "3.1")
  const a = gate(finish(seed, "3.1"), "3.7")
  assert.equal(a.holding!.task.ref, "3.4", "the one with no room, not the first in the list")
  assert.deepEqual([a.done, a.open], [7, 5])
  assert.equal(gate(finish(seed, "3.1", "3.4"), "3.7").holding!.task.ref, "3.2")
  const ready = gate(finish(seed, "3.1", "3.2", "3.3", "3.4", "3.5", "3.6"), "3.7")
  assert.deepEqual([ready.open, ready.holding], [0, null])
  assert.equal(gate(finish(seed, "3.1", "3.2", "3.3", "3.4", "3.5", "3.6"), "4.6").holding!.task.ref, "3.7", "an unpassed gate holds the next one")
})

test("buffer is the days a gate can slip before opening day moves", () => {
  const plan = seed.map((t) => (["6.1", "6.2", "6.3", "6.4", "6.5"].includes(t.ref) ? { ...t, start: t.start + 14, end: t.end + 14 } : t))
  const g = gate(plan, "5.6")
  assert.ok(g.buffer > 0)
  const end = analyse(plan).end
  assert.equal(slip(plan, "5.6", g.buffer).after.end, end)
  assert.ok(slip(plan, "5.6", g.buffer + 1).after.end > end)
})

test("room is measured against the gate, not against opening day", () => {
  const steps = gate(seed, "3.7").steps
  for (const s of steps.filter((x) => x.state !== "done")) {
    const end = seed.find((t) => t.ref === "3.7")!.end
    const gateEnd = (n: number) => slip(seed, s.task.id, n).tasks.find((t) => t.ref === "3.7")!.end
    assert.equal(gateEnd(s.room), end, s.task.ref)
    assert.ok(gateEnd(s.room + 1) > end, s.task.ref)
  }
})

test("overdue work pushes the gates behind it, and finishing it puts them back", () => {
  const late = gate(seed, "6.5", "2026-12-09")
  assert.equal(late.late, 2, "3.1 was due on 7 December")
  assert.equal(gate(finish(seed, "3.1"), "6.5", "2026-12-08").late, 0)
  assert.equal(gate(finish(seed, "3.1"), "6.5", "2026-12-09").late, 1, "3.4 should have started on the 8th")
  assert.deepEqual(fromToday(seed, D("2026-12-05")), seed, "a weekend isn't late")
})

test("a loop is reported instead of guessed at", () => {
  const loop = seed.map((t) => (t.ref === "3.5" ? { ...t, dependsOn: [...t.dependsOn, "3.7"] } : t))
  const r = readGates(loop, D("2026-12-04"))
  assert.equal(r.gates.length, 0)
  assert.ok(r.cycle!.includes("3.7"))
})
