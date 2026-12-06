import assert from "node:assert/strict"
import test from "node:test"
import { formatHundredths, formatMoney, lineAmount, taxAmount, toHundredths, totals } from "../src/shared/money.ts"

test("parses money without float drift", () => {
  assert.equal(toHundredths(38.5), 3850)
  assert.equal(toHundredths(1.005), 101) // 1.005 * 100 is 100.49999999999999 as a float
  assert.equal(toHundredths(0.1 + 0.2), 30)
  assert.equal(toHundredths("1,234.50"), 123450)
  assert.equal(toHundredths(".5"), 50)
  assert.equal(toHundredths("-2.345"), -235)
  for (const bad of ["", "-", ".", "abc", "1.2.3", null, undefined, NaN, Infinity]) assert.equal(toHundredths(bad), null)
})

test("rounds half a cent away from zero", () => {
  assert.equal(lineAmount(50, 1), 1) // 0.5 x 0.01
  assert.equal(lineAmount(49, 1), 0)
  assert.equal(lineAmount(-50, 1), -1)
  assert.equal(lineAmount(650, 8875), 57688) // 6.5 x 88.75 = 576.875
  assert.equal(taxAmount(50, 100), 1) // 1% of 0.50
  assert.equal(taxAmount(49, 100), 0)
})

test("taxes the rounded net once, not line by line", () => {
  const lines = [{ qty: 100, price: 3 }, { qty: 100, price: 3 }, { qty: 100, price: 3 }]
  assert.deepEqual(totals(lines, 1900), { net: 9, tax: 2, total: 11 }) // per line it would be 1+1+1
  assert.deepEqual(totals([], 1900), { net: 0, tax: 0, total: 0 })
})

test("stays exact for very large invoices", () => {
  assert.equal(lineAmount(9999999, 999999999), 99999989900000) // 99,999.99 x 9,999,999.99, rounded
})

test("formats", () => {
  assert.equal(formatMoney(656166, "EUR"), "€6,561.66")
  assert.equal(formatMoney(-5, "USD"), "-$0.05")
  assert.equal(formatMoney(123456789, "CHF"), "CHF 1,234,567.89")
  assert.equal(formatHundredths(2400), "24")
  assert.equal(formatHundredths(650), "6.5")
  assert.equal(formatHundredths(125), "1.25")
})
