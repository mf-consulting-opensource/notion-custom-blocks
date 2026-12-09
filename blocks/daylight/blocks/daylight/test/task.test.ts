import type { NotionPagePropertyValue, NotionPagePropertyWrites } from "@notionhq/custom-blocks/pages"
import assert from "node:assert/strict"
import { test } from "node:test"
import { berlinDay, readDateTime, yesterday } from "../src/dates.ts"
import { changes, fromPage, isOnToday, reflects, toProperties, type Patch, type Task } from "../src/task.ts"

const NOW = Date.parse("2026-12-03T22:30:00Z") // 23:30 in Berlin
const task: Task = {
  key: "a", title: "Write", area: "Writing", note: "", order: 1, day: "2026-12-03", status: "Not started",
  focusedMinutes: 10, completed: null, session: null,
}
/** Plays a patch through Notion's property shapes and back, as a saved row would. */
const roundTrip = (t: Task, patch: Patch) => {
  const props: NotionPagePropertyWrites = {
    title: { type: "title", title: [{ plainText: t.title }] },
    area: { type: "select", select: t.area ? { name: t.area } : null },
    order: { type: "number", number: t.order },
    ...toProperties({ status: t.status, focusedMinutes: t.focusedMinutes, completed: t.completed, session: t.session }),
    ...toProperties(patch),
  }
  return fromPage(t.key, {
    getPropertyByKey: (key) => {
      const value = props[key]
      if (!value) return null
      assert.ok(value.type !== "relation", "Tasks has no relation properties")
      return { ...value, id: key }
    },
  })
}

test("start, pause, resume and complete survive the trip through the row", () => {
  let t = roundTrip(task, changes.start(task, 25, NOW))
  assert.equal(t.status, "In progress")
  assert.equal(t.session?.startedMs, NOW)
  t = roundTrip(t, changes.pause(t, NOW + 65_000))
  assert.deepEqual(t.session, { state: "Paused", minutes: 25, seconds: 65, startedMs: null })
  t = roundTrip(t, changes.resume(t, NOW + 600_000))
  t = roundTrip(t, changes.complete(t, NOW + 655_000))
  assert.equal(t.status, "Done")
  assert.equal(t.session, null)
  assert.equal(t.focusedMinutes, 12) // 10 before + 120 s now
  assert.deepEqual(t.completed, { day: "2026-12-03", time: "23:40" })
})

test("starting another session keeps the minutes of the finished one", () => {
  const t = roundTrip(task, changes.start(task, 1, NOW))
  assert.equal(changes.start(t, 25, NOW + 90_000).focusedMinutes, 11)
})

test("reopening clears the completion and keeps the focus time", () => {
  const done = roundTrip(task, changes.complete(task, NOW))
  const t = roundTrip(done, changes.reopen(done))
  assert.deepEqual([t.status, t.completed, t.focusedMinutes], ["Not started", null, 10])
})

test("a row only counts as caught up when every changed field matches", () => {
  const patch = changes.complete(task, NOW)
  assert.equal(reflects(task, patch), false)
  assert.equal(reflects(roundTrip(task, patch), patch), true)
})

test("a half-edited session on the row is ignored", () => {
  const props: Record<string, NotionPagePropertyValue> = { sessionState: { id: "sessionState", type: "select", select: { name: "Running" } }, sessionMinutes: { id: "sessionMinutes", type: "number", number: 25 } }
  assert.equal(fromPage("x", { getPropertyByKey: (k: string) => props[k] ?? null }).session, null)
})

test("days are Berlin days, near midnight and across both date formats", () => {
  assert.equal(berlinDay(new Date("2026-12-03T23:30:00Z")), "2026-12-04")
  assert.deepEqual(readDateTime("2026-12-03T23:30:00.000Z"), { day: "2026-12-04", time: "00:30" })
  assert.deepEqual(readDateTime("2026-12-03T23:30:00.000+01:00"), { day: "2026-12-03", time: "23:30" })
  assert.deepEqual(readDateTime("2026-12-03T08:40:00"), { day: "2026-12-03", time: "08:40" })
  assert.equal(yesterday("2026-03-01"), "2026-02-28")
})

test("Today keeps open tasks and drops ones finished on another day", () => {
  assert.equal(isOnToday(task, "2026-12-03"), true)
  const done = { ...task, status: "Done" as const, completed: { day: "2026-12-02", time: "10:00" } }
  assert.equal(isOnToday(done, "2026-12-03"), false)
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
