import assert from "node:assert/strict"
import { test } from "node:test"
import { greeting, overdueLabel, partOfDay, plan } from "../src/day.ts"
import type { Task } from "../src/task.ts"

const at = (iso: string) => new Date(iso)
const t = (key: string, over: Partial<Task> = {}): Task => ({
  key, title: key, area: null, note: "", order: 1, day: "2026-12-09", status: "Not started", focusedMinutes: 0, completed: null, session: null, ...over,
})
const TODAY = "2026-12-09" // a Wednesday

test("part of day follows Berlin wall time in winter (UTC+1)", () => {
  assert.equal(partOfDay(at("2026-12-09T03:59:00Z")), "evening") // 04:59
  assert.equal(partOfDay(at("2026-12-09T04:00:00Z")), "morning") // 05:00
  assert.equal(partOfDay(at("2026-12-09T10:59:00Z")), "morning") // 11:59
  assert.equal(partOfDay(at("2026-12-09T11:00:00Z")), "afternoon") // 12:00
  assert.equal(partOfDay(at("2026-12-09T16:59:00Z")), "afternoon") // 17:59
  assert.equal(partOfDay(at("2026-12-09T17:00:00Z")), "evening") // 18:00
  assert.equal(partOfDay(at("2026-12-09T23:30:00Z")), "evening") // 00:30 next day
})

test("part of day in summer (UTC+2) and on the clock-change morning", () => {
  assert.equal(partOfDay(at("2026-07-01T02:59:00Z")), "evening") // 04:59 CEST
  assert.equal(partOfDay(at("2026-07-01T03:00:00Z")), "morning") // 05:00 CEST
  assert.equal(partOfDay(at("2026-07-01T10:00:00Z")), "afternoon") // 12:00 CEST
  // 29 March 2026: 02:00 CET becomes 03:00 CEST at 01:00 UTC.
  assert.equal(partOfDay(at("2026-03-29T03:00:00Z")), "morning") // 05:00 CEST
  assert.equal(partOfDay(at("2026-03-29T02:59:00Z")), "evening") // 04:59 CEST
})

test("greeting uses the first name, or none", () => {
  const noon = at("2026-12-09T12:00:00Z")
  assert.equal(greeting(noon, "Ada Lovelace"), "Good afternoon, Ada")
  assert.equal(greeting(noon, "  Ada  "), "Good afternoon, Ada")
  assert.equal(greeting(noon, null), "Good afternoon")
  assert.equal(greeting(noon, ""), "Good afternoon")
})

test("today holds open tasks up to today and what was finished today; overdue first", () => {
  const p = plan(
    [
      t("today-b", { order: 2 }),
      t("today-a", { order: 1 }),
      t("late", { day: "2026-12-07", order: 9 }),
      t("done-today", { status: "Done", completed: { day: TODAY, time: "09:10" } }),
      t("done-yesterday", { status: "Done", completed: { day: "2026-12-08", time: "18:00" } }),
      t("no-day", { day: null, order: 5 }),
    ],
    TODAY,
  )
  assert.deepEqual(p.today.map((x) => x.key), ["late", "today-a", "today-b", "no-day", "done-today"])
  assert.equal(p.open, 4)
  assert.equal(p.today[0].overdueSince, "2026-12-07")
  assert.equal(p.today[1].overdueSince, null)
})

test("this week: the next six days, grouped by day, tomorrow named so", () => {
  const p = plan(
    [
      t("thu", { day: "2026-12-10" }),
      t("sat-2", { day: "2026-12-12", order: 2 }),
      t("sat-1", { day: "2026-12-12", order: 1 }),
      t("tue", { day: "2026-12-15" }), // today + 6: still in
      t("wed", { day: "2026-12-16" }), // today + 7: out
      t("done-later", { day: "2026-12-11", status: "Done", completed: { day: "2026-12-08", time: "10:00" } }),
    ],
    TODAY,
  )
  assert.deepEqual(p.week.map((g) => [g.label, g.tasks.map((x) => x.key)]), [
    ["Tomorrow", ["thu"]],
    ["Saturday", ["sat-1", "sat-2"]],
    ["Tuesday", ["tue"]],
  ])
  assert.equal(p.weekCount, 4)
  assert.equal(p.today.length, 0)
})

test("a future task finished today shows in Today as done, not in This week", () => {
  const p = plan([t("fri", { day: "2026-12-11", status: "Done", completed: { day: TODAY, time: "10:00" } })], TODAY)
  assert.deepEqual(p.today.map((x) => x.key), ["fri"])
  assert.equal(p.week.length, 0)
  assert.equal(p.open, 0)
})

test("overdue labels", () => {
  assert.equal(overdueLabel("2026-12-08", TODAY), "since yesterday")
  assert.equal(overdueLabel("2026-12-07", TODAY), "since Mon")
  assert.equal(overdueLabel("2026-11-30", TODAY), "since 30 Nov")
})
