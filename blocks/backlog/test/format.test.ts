import assert from "node:assert/strict"
import { test } from "node:test"
import { fontSafe, formatTime, ordinal, ratio, tenths } from "../blocks/backlog/src/game/format.ts"

test("times read minutes, seconds and tenths", () => {
  assert.equal(formatTime(127.44), "2:07.4")
  assert.equal(formatTime(59.99), "0:59.9")
  assert.equal(formatTime(0), "0:00.0")
  assert.equal(formatTime(600), "10:00.0")
  assert.equal(formatTime(-1), "-:--.-")
})

test("the stored time is truncated to tenths, never rounded up", () => {
  assert.equal(tenths(63.79), 63.7)
  assert.equal(tenths(0.1), 0.1)
})

test("ratios and places", () => {
  assert.equal(ratio(12, 13), "12/13")
  assert.deepEqual([1, 2, 3, 4, 11, 12, 13, 21, 22].map(ordinal), ["1ST", "2ND", "3RD", "4TH", "11TH", "12TH", "13TH", "21ST", "22ND"])
})

test("names become safe for the bitmap font", () => {
  assert.equal(fontSafe("Jürgen Weiß"), "JURGEN WEISS")
  assert.equal(fontSafe("  émile 😀 "), "EMILE")
  assert.equal(fontSafe("A very long player name indeed", 10), "A VERY LO.")
})
