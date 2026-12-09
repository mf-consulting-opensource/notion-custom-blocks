import assert from "node:assert/strict"
import { test } from "node:test"
import { focusFor, focusFromPage, focusProperties, focusView, type Focus } from "../src/focus.ts"
import type { Task } from "../src/task.ts"

const t = (key: string, over: Partial<Task> = {}): Task => ({
  key, title: key, area: null, note: "", order: 1, day: "2026-12-09", status: "Not started", focusedMinutes: 0, completed: null, session: null, ...over,
})
const f = (over: Partial<Focus> = {}): Focus => ({ page: "p1", day: "2026-12-09", task: "a", title: "a", setAt: "2026-12-09T08:00:00.000+01:00", ...over })

test("the focus row is written with its day key, so a second choice updates it", () => {
  const props = focusProperties("2026-12-09", { key: "abc", title: "Write the opening" }, new Date("2026-12-09T08:05:00Z"))
  assert.deepEqual(props.dayKey, { type: "rich_text", richText: [{ plainText: "2026-12-09" }] })
  assert.deepEqual(props.task, { type: "relation", relation: [{ id: "abc" }] })
  assert.deepEqual(props.setAt, { type: "date", date: { start: "2026-12-09T09:05:00", timeZone: "Europe/Berlin" } })
  assert.deepEqual(props.title, { type: "title", title: [{ plainText: "Write the opening" }] })
})

test("a row read back becomes the same focus; rows without a valid day key are ignored", () => {
  const props: Record<string, unknown> = {
    title: { type: "title", title: [{ plainText: "Write" }] },
    dayKey: { type: "rich_text", richText: [{ plainText: "2026-12-09" }] },
    task: { type: "relation", relation: [{ id: "abc" }] },
    setAt: { type: "date", date: { start: "2026-12-09T09:05:00.000+01:00" } },
  }
  const data = { getPropertyByKey: (k: string) => props[k] as never }
  assert.deepEqual(focusFromPage("row", data), { page: "row", day: "2026-12-09", task: "abc", title: "Write", setAt: "2026-12-09T09:05:00.000+01:00" })
  props.dayKey = { type: "rich_text", richText: [{ plainText: "today" }] }
  assert.equal(focusFromPage("row", data), null)
})

test("only today's row counts; of two, the latest choice wins", () => {
  const rows = [f({ page: "old", day: "2026-12-08" }), f({ page: "first", setAt: "2026-12-09T08:00" }), f({ page: "second", setAt: "2026-12-09T09:00" })]
  assert.equal(focusFor(rows, "2026-12-09")?.page, "second")
  assert.equal(focusFor(rows, "2026-12-10"), null)
})

test("focus line states", () => {
  const tasks = [t("a"), t("b"), t("c"), t("d"), t("x", { status: "Done", completed: { day: "2026-12-09", time: "08:00" } })]
  const none = focusView(null, tasks)
  assert.equal(none.kind, "none")
  assert.deepEqual(none.kind === "none" && none.suggestions.map((s) => s.key), ["a", "b", "c"])
  assert.equal(focusView(f({ task: "b" }), tasks).kind, "open")
  // Notion hands back dashed ids; our tasks may carry either form.
  assert.equal(focusView(f({ task: "1234-5678" }), [t("12345678")]).kind, "open")
  const done = focusView(f({ task: "x" }), tasks)
  assert.equal(done.kind, "done")
  assert.deepEqual(done.kind === "done" && done.next.map((s) => s.key), ["a", "b", "c"])
  assert.deepEqual(focusView(f({ task: "gone", title: "Old" }), tasks), { kind: "gone", title: "Old" })
})
