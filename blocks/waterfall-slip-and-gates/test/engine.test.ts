import assert from "node:assert/strict"
import { test } from "node:test"
import { buildProject, seedRows, weeksUntil } from "../seed/project.ts"
import { addWorkdays, duration, easter, isWorkday, toDay, toIso, workdaysBetween } from "../shared/calendar.ts"
import { type Batch, chunkLines, decodeChanges, encodeChanges, inverse, reconcile, type RowIO, writeChanges } from "../shared/changes.ts"
import { analyse, type Dates, slip, type Task } from "../shared/schedule.ts"

const D = toDay
const t = (id: string, start: string, end: string, dependsOn: string[] = [], extra: Partial<Task> = {}): Task => ({
  id, ref: id, title: id, phase: "1", owner: "", status: "Not started", milestone: false, dependsOn, notes: "", start: D(start), end: D(end), ...extra,
})
const dates = (tasks: Task[], id: string) => {
  const x = tasks.find((y) => y.id === id)!
  return [toIso(x.start), toIso(x.end)]
}

test("working days skip weekends and holidays", () => {
  assert.equal(toIso(addWorkdays(D("2026-12-04"), 1)), "2026-12-07")
  assert.equal(toIso(addWorkdays(D("2026-12-23"), 1)), "2026-12-28")
  assert.equal(toIso(addWorkdays(D("2026-12-28"), -1)), "2026-12-23")
  assert.equal(toIso(addWorkdays(D("2026-12-30"), 1)), "2027-01-04")
  assert.equal(duration(D("2026-12-21"), D("2026-12-28")), 4)
  assert.equal(workdaysBetween(D("2026-12-04"), D("2026-12-07")), 1)
  assert.equal(workdaysBetween(D("2026-12-07"), D("2026-12-04")), -1)
  assert.equal(duration(D("2026-12-05"), D("2026-12-05")), 1, "a weekend day still counts as a one-day task")
})

test("timestamps are read as their Berlin day", () => {
  assert.equal(toIso(D("2026-12-03T23:30:00.000Z")), "2026-12-04")
  assert.equal(toIso(D("2026-12-04T00:30:00.000+01:00")), "2026-12-04")
})

test("a slip pushes successors by what they need, across a weekend", () => {
  const plan = [t("a", "2026-12-07", "2026-12-09"), t("b", "2026-12-10", "2026-12-11", ["a"]), t("c", "2026-12-14", "2026-12-14", ["b"], { milestone: true })]
  const r = slip(plan, "a", 3)
  assert.deepEqual(dates(r.tasks, "a"), ["2026-12-10", "2026-12-14"])
  assert.deepEqual(dates(r.tasks, "b"), ["2026-12-15", "2026-12-16"])
  assert.deepEqual(dates(r.tasks, "c"), ["2026-12-17", "2026-12-17"])
  assert.equal(workdaysBetween(r.before.end, r.after.end), 3)
  assert.deepEqual(r.changes.map((c) => c.id), ["a", "b", "c"])
})

test("a gap absorbs the slip, then passes on only the rest", () => {
  const plan = [t("a", "2026-12-07", "2026-12-08"), t("b", "2026-12-11", "2026-12-11", ["a"]), t("c", "2026-12-14", "2026-12-14", ["b"])]
  assert.equal(analyse(plan).slack.get("a"), 2)
  const small = slip(plan, "a", 2)
  assert.deepEqual(small.changes.map((c) => c.id), ["a"])
  assert.deepEqual(small.absorbed, ["b"])
  assert.equal(small.after.end, small.before.end)
  const big = slip(plan, "a", 3)
  assert.deepEqual(dates(big.tasks, "b"), ["2026-12-14", "2026-12-14"])
  assert.equal(workdaysBetween(big.before.end, big.after.end), 1)
})

test("the later of two prerequisites decides", () => {
  const plan = [t("a", "2026-12-07", "2026-12-07"), t("b", "2026-12-07", "2026-12-10"), t("c", "2026-12-11", "2026-12-11", ["a", "b"])]
  const an = analyse(plan)
  assert.equal(an.slack.get("a"), 3)
  assert.deepEqual([...an.critical].sort(), ["b", "c"])
  const after = slip(plan, "a", 4)
  assert.deepEqual(dates(after.tasks, "c"), ["2026-12-14", "2026-12-14"])
  assert.deepEqual([...after.after.critical].sort(), ["a", "c"], "the critical path switches")
})

test("work under way finishes later but keeps its start; started successors are held", () => {
  const plan = [
    t("a", "2026-12-07", "2026-12-09", [], { status: "In progress" }),
    t("b", "2026-12-10", "2026-12-11", ["a"], { status: "In progress" }),
    t("c", "2026-12-10", "2026-12-10", ["a"]),
  ]
  const r = slip(plan, "a", 2)
  assert.deepEqual(dates(r.tasks, "a"), ["2026-12-07", "2026-12-11"])
  assert.deepEqual(r.held, ["b"])
  assert.deepEqual(dates(r.tasks, "b"), ["2026-12-10", "2026-12-11"])
  assert.deepEqual(dates(r.tasks, "c"), ["2026-12-14", "2026-12-14"])
  assert.throws(() => slip([t("x", "2026-12-07", "2026-12-07", [], { status: "Done" })], "x", 1), /finished/)
})

test("loops are named and block the calculation; unknown links are reported", () => {
  const plan = [t("a", "2026-12-07", "2026-12-07", ["c"]), t("b", "2026-12-08", "2026-12-08", ["a"]), t("c", "2026-12-09", "2026-12-09", ["b"]), t("d", "2026-12-10", "2026-12-10", ["c", "gone"])]
  const an = analyse(plan)
  assert.equal(an.cycle!.length, 3)
  for (const [i, id] of an.cycle!.entries()) assert.ok(an.byId.get(an.cycle![(i + 1) % 3])!.dependsOn.includes(id), "each step really leads to the next")
  assert.deepEqual(an.missing, [{ id: "d", dependsOn: "gone" }])
  assert.throws(() => slip(plan, "a", 1), /loop/)
  assert.deepEqual(analyse([t("s", "2026-12-07", "2026-12-07", ["s"])]).cycle, ["s"])
})

test("existing overlaps are reported and untouched by an unrelated slip", () => {
  const plan = [t("a", "2026-12-07", "2026-12-09"), t("b", "2026-12-08", "2026-12-08", ["a"]), t("z", "2026-12-07", "2026-12-07")]
  assert.deepEqual(analyse(plan).conflicts, [{ id: "b", dependsOn: "a" }])
  assert.deepEqual(slip(plan, "z", 1).changes.map((c) => c.id), ["z"])
})

test("property: slack is exactly the slip that leaves the end alone", () => {
  let seed = 7
  const rnd = (n: number) => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) % n
  for (let round = 0; round < 60; round++) {
    const plan: Task[] = []
    for (let i = 0; i < 14; i++) {
      const deps = plan.filter(() => rnd(4) === 0).map((p) => p.id)
      const ready = Math.max(D("2026-12-01"), ...deps.map((d) => plan.find((p) => p.id === d)!.end + 1))
      const start = addWorkdays(ready - 1, 1 + rnd(3))
      plan.push({ ...t(`t${i}`, "2026-12-01", "2026-12-01", deps), start, end: addWorkdays(start, rnd(5)) })
    }
    const an = analyse(plan)
    for (const x of plan) {
      const room = an.slack.get(x.id)!
      assert.equal(slip(plan, x.id, room).after.end, an.end)
      assert.equal(workdaysBetween(an.end, slip(plan, x.id, room + 1).after.end), 1)
    }
  }
})

test("the sample project is consistent and the main example slip moves opening day", () => {
  const plan = buildProject()
  const an = analyse(plan)
  assert.ok(plan.length >= 25 && plan.length <= 40)
  assert.equal(new Set(plan.map((p) => p.phase)).size, 6)
  assert.equal(an.cycle, null)
  assert.deepEqual([an.missing, an.conflicts], [[], []])
  assert.ok(plan.every((p) => isWorkday(p.start) && isWorkday(p.end)))
  assert.equal(an.delivery!.title, "Opening day")
  const r = slip(plan, "3.4", 3)
  assert.equal(workdaysBetween(r.before.end, r.after.end), 3)
  assert.ok(r.absorbed.includes("5.5") && r.absorbed.includes("6.1"))
  console.log("3.4 +3:", toIso(r.before.end), "->", toIso(r.after.end), r.changes.length, "moved, critical", [...an.critical].join(" "), "| slack", plan.filter((p) => p.status !== "Done").map((p) => `${p.ref}:${an.slack.get(p.id)}`).join(" "))
})

test("holidays repeat every year, Easter included", () => {
  assert.deepEqual([2026, 2027, 2028].map((y) => toIso(easter(y))), ["2026-04-05", "2027-03-28", "2028-04-16"])
  for (const day of ["2027-03-26", "2027-03-29", "2028-04-14", "2028-04-17", "2029-12-24", "2030-01-01"]) assert.equal(isWorkday(D(day)), false, day)
  assert.equal(isWorkday(D("2028-04-13")), true)
})

test("the sample moves by whole weeks to the current week and stays consistent", () => {
  assert.equal(weeksUntil(D("2026-12-04")), 0)
  assert.equal(weeksUntil(D("2026-12-06")), 0, "Sunday still belongs to the plan's week")
  assert.equal(weeksUntil(D("2027-01-11")), 6)
  for (const weeks of [0, 3, 30, 52, 70]) {
    const plan = buildProject(weeks)
    const an = analyse(plan)
    assert.deepEqual([an.cycle, an.missing, an.conflicts], [null, [], []], `${weeks} weeks`)
    assert.ok(plan.every((p) => isWorkday(p.start) && isWorkday(p.end)), `${weeks} weeks`)
  }
  const rows = seedRows(D("2026-12-04"))
  const gas = rows.find((r) => r.ref === "3.4")!
  assert.deepEqual([gas.start, gas.end, gas.dependsOn], ["2026-12-08", "2026-12-16", ["3.1"]])
  assert.equal(rows.find((r) => r.ref === "6.5")!.end, null, "one-day rows have no end date")
})

// --- writing ---

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`
const changes = Array.from({ length: 6 }, (_, i) => ({ id: uuid(i), from: { start: 100 + i, end: 101 + i }, to: { start: 103 + i, end: 104 + i } }))
function rows(fail: (id: string, attempt: number) => "lost" | "saved anyway" | null = () => null) {
  const data = new Map<string, Dates>(changes.map((c) => [c.id, c.from]))
  const tries = new Map<string, number>()
  const io: RowIO = {
    readDates: async (id) => data.get(id) ?? null,
    writeDates: async (id, d) => {
      const n = (tries.get(id) ?? 0) + 1
      tries.set(id, n)
      const how = fail(id, n)
      if (how !== "lost") data.set(id, d)
      if (how) throw new Error("Save not confirmed")
    },
  }
  return { data, io }
}
const batch = (): Batch => ({ id: "b", title: "", state: "Applied", loggedAt: "", deliveryBefore: 0, deliveryAfter: 0, changes })

test("apply then undo restores every row", async () => {
  const { data, io } = rows()
  assert.equal((await writeChanges(changes, io)).saved.length, 6)
  assert.deepEqual(reconcile(batch(), (id) => data.get(id)!), { new: 6, old: 0, other: 0 })
  assert.equal((await writeChanges(inverse(changes), io)).saved.length, 6)
  for (const c of changes) assert.deepEqual(data.get(c.id), c.from)
})

test("a partial failure is reported from the rows, and a second run finishes it", async () => {
  const { data, io } = rows((id, n) => (n > 1 ? null : id === uuid(2) ? "lost" : id === uuid(4) ? "saved anyway" : null))
  const r = await writeChanges(changes, io)
  assert.deepEqual(r.failed.map((f) => f.id), [uuid(2)], "a write that landed despite its error counts as saved")
  assert.equal(r.saved.length, 5)
  assert.deepEqual(reconcile(batch(), (id) => data.get(id)!), { new: 5, old: 1, other: 0 })
  assert.equal((await writeChanges(changes, io)).saved.length, 6)
})

test("rows edited by someone else are never overwritten", async () => {
  const { data, io } = rows()
  data.set(uuid(1), { start: 500, end: 501 })
  const r = await writeChanges(changes, io)
  assert.deepEqual(r.drifted, [uuid(1)])
  assert.deepEqual(data.get(uuid(1)), { start: 500, end: 501 })
})

test("the change log round-trips and ignores junk", () => {
  assert.deepEqual(decodeChanges(encodeChanges(changes)), changes)
  assert.deepEqual(decodeChanges("hello\n"), [])
})

test("a long change log is split at line ends and joins back to the same changes", () => {
  const many = Array.from({ length: 120 }, (_, i) => ({ id: uuid(i), from: { start: 100, end: 101 }, to: { start: 103 + i, end: 104 + i } }))
  const text = encodeChanges(many)
  const pieces = chunkLines(text)
  assert.ok(pieces.length > 1 && pieces.every((p) => p.length <= 2000))
  assert.equal(pieces.join(""), text)
  assert.deepEqual(decodeChanges(pieces.join("")), many)
  assert.deepEqual(chunkLines(""), [""])
})
