import assert from "node:assert/strict"
import test from "node:test"
import { Draft, nextNumber } from "../blocks/documents/src/draft.ts"

const row = { id: "a", quantity: 24, unit: "units" }

test("an edit shows at once and survives an older snapshot", () => {
  const d = new Draft()
  d.set("lines", "a", "quantity", 36)
  assert.equal(d.apply("lines", row).quantity, 36)
  const [u] = d.take()
  assert.deepEqual(u, { source: "lines", id: "a", values: { quantity: 36 } })
  d.settle(u!, true, 1000)
  d.prune("lines", [row], 1500) // snapshot still says 24
  assert.equal(d.apply("lines", row).quantity, 36)
  d.prune("lines", [{ ...row, quantity: 36 }], 1600)
  assert.equal(d.apply("lines", { ...row, quantity: 40 }).quantity, 40, "a later native edit comes through")
})

test("typing again while saving keeps the newer value unsaved", () => {
  const d = new Draft()
  d.set("lines", "a", "quantity", 3)
  const [u] = d.take()
  d.set("lines", "a", "quantity", 36)
  d.settle(u!, true, 0)
  assert.equal(d.dirty, true)
  assert.deepEqual(d.take()[0]!.values, { quantity: 36 })
})

test("a failed save stays unsaved", () => {
  const d = new Draft()
  d.set("lines", "a", "quantity", 3)
  d.settle(d.take()[0]!, false, 0)
  assert.equal(d.dirty, true)
  assert.equal(d.apply("lines", row).quantity, 3)
})

test("an edit someone else overrode is let go after the hold", () => {
  const d = new Draft()
  d.set("lines", "a", "quantity", 3)
  d.settle(d.take()[0]!, true, 0)
  d.prune("lines", [{ ...row, quantity: 9 }], 5001)
  assert.equal(d.apply("lines", { ...row, quantity: 9 }).quantity, 9)
})

test("next number", () => {
  assert.equal(nextNumber("INV-2026-041", ["INV-2026-041", "INV-2026-042", "AGR-2026-007"]), "INV-2026-043")
  assert.equal(nextNumber("AGR-2026-009", []), "AGR-2026-010")
  assert.equal(nextNumber("Offer", []), "Offer-2")
})
