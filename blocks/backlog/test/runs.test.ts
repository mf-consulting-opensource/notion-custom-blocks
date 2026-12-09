import assert from "node:assert/strict"
import { test } from "node:test"
import { alreadySaved, boardFrom, explain, playerTitle, type RunRow, runProperties } from "../blocks/backlog/src/runs.ts"

const row = (runKey: string, time: number | null, extra: Partial<RunRow> = {}): RunRow => ({ pageId: `p-${runKey}`, runKey, player: runKey.toUpperCase(), time, finished: true, autopilot: false, ...extra })

test("the board keeps finished human runs, fastest first", () => {
  const rows = [row("c", 180), row("a", 120), row("dnf", 90, { finished: false }), row("bot", 60, { autopilot: true }), row("b", 150), row("none", null)]
  const b = boardFrom(rows, null)
  assert.deepEqual(b.rows.map(r => [r.rank, r.name]), [[1, "A"], [2, "B"], [3, "C"]])
  assert.equal(b.total, 3)
  assert.equal(b.place, undefined)
})

test("your run is highlighted with its place", () => {
  const b = boardFrom([row("a", 120), row("you", 130), row("c", 140)], "you")
  assert.deepEqual(b.place, { rank: 2, of: 3 })
  assert.equal(b.rows.find(r => r.you)?.rank, 2)
})

test("a slow run below the top rows still shows, with its real rank", () => {
  const rows = [...Array.from({ length: 8 }, (_, i) => row(`r${i}`, 100 + i)), row("you", 500)]
  const b = boardFrom(rows, "you", 6)
  assert.equal(b.rows.length, 6)
  assert.deepEqual(b.rows[5], { rank: 9, name: "YOU", time: 500, you: true })
  assert.deepEqual(b.place, { rank: 9, of: 9 })
})

test("equal times keep a stable order", () => {
  const b = boardFrom([row("b", 100), row("a", 100)], null)
  assert.deepEqual(b.rows.map(r => r.name), ["A", "B"])
})

test("a retry finds the run already saved by its key", () => {
  assert.equal(alreadySaved([row("x", 10)], "x"), true)
  assert.equal(alreadySaved([row("x", 10)], "y"), false)
})

test("the row title falls back to Player", () => {
  assert.equal(playerTitle(null), "Player")
  assert.equal(playerTitle("  "), "Player")
  assert.equal(playerTitle(" Ada "), "Ada")
})

test("a saved run writes every property by key", () => {
  const p = runProperties({ key: "k1", time: 150.2, kills: 12, killsTotal: 13, secrets: 1, secretsTotal: 1, finished: true, autopilot: false }, "Ada", new Date("2026-12-09T10:00:00Z"))
  assert.equal(p.time.number, 150.2)
  assert.equal(p.finished.checkbox, true)
  assert.equal(p.autopilot.checkbox, false)
  assert.equal(p.runKey.richText[0].plainText, "k1")
  assert.equal(p.player.title[0].plainText, "Ada")
  assert.equal(p.playedAt.date.start, "2026-12-09T10:00:00.000Z")
})

test("errors become short readable reasons", () => {
  assert.match(explain("grant_required"), /APPROVE/)
  assert.match(explain("permission_denied"), /NOT ADD/)
  assert.equal(explain(undefined), "NOTION DID NOT CONFIRM THE SAVE")
})
