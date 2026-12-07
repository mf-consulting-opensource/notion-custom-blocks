import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import { PDFDocument } from "pdf-lib"
import { seedRows } from "../seed/seed.ts"
import { layout, PAGE, textWidth, wrap, type Op } from "../src/shared/layout.ts"
import { buildModel, fillVariables, fingerprint, formatDate, invoiceTotals, type ContractModel, type InvoiceModel } from "../src/shared/model.ts"
import { renderPdf } from "../src/shared/pdf.ts"

import { plainRow, toValue } from "../src/shared/schema.ts"
import { properties } from "../scripts/lib/notion.ts"

test("the block and the exporter use their respective rich text formats", () => {
  const runs = [{ text: { content: "Harbour Lane" } }]
  assert.deepEqual(toValue("documents", "client", "Harbour Lane"), { type: "rich_text", richText: runs })
  assert.deepEqual(properties("documents", { client: "Harbour Lane" }), { Client: { type: "rich_text", rich_text: runs } })
  for (const cell of [
    { type: "rich_text", richText: [{ plainText: "Harbour Lane" }] },
    { type: "rich_text", rich_text: [{ plain_text: "Harbour Lane" }] },
  ]) {
    assert.equal(plainRow("documents", "id", k => k === "client" ? cell : null).client, "Harbour Lane")
  }
  assert.equal(plainRow("documents", "id", () => ({ type: "rich_text", richText: null, restricted: true })).client, "")
})

const [a, b, c] = seedRows().map((s) => buildModel(s.doc, s.lines, s.clauses)) as [InvoiceModel, InvoiceModel, ContractModel]
const texts = (pages: { ops: Op[] }[]) => pages.flatMap((p) => p.ops).flatMap((o) => (o.t === "text" ? [o] : []))
const fonts = Object.fromEntries(Object.entries({ display: "Display", sans: "Sans", bold: "SansBold", serif: "Serif" })
  .map(([k, f]) => [k, new Uint8Array(readFileSync(new URL(`../fonts/${f}.ttf`, import.meta.url)))])) as Parameters<typeof renderPdf>[1]

test("seed totals, and a changed quantity", () => {
  assert.deepEqual(invoiceTotals(a), { net: 551400, tax: 104766, total: 656166 })
  const changed = { ...a, lines: a.lines.map((l) => (l.item === "LED fixture hire" ? { ...l, qty: 3600 } : l)) }
  assert.deepEqual(invoiceTotals(changed), { net: 597600, tax: 113544, total: 711144 })
  assert.equal(texts(layout(changed)).find((o) => o.id === "total")!.text, "€7,111.44")
  assert.deepEqual(invoiceTotals(b), { net: 448268, tax: 85171, total: 533439 }) // 576.88 + 2725.80 + 1180.00
})

test("rows sort by position and tolerate empty values", () => {
  const { doc, lines } = seedRows()[0]!
  const m = buildModel({ ...doc, taxRate: null }, [{ ...lines[0]!, position: null, quantity: null }, ...lines.slice(1).reverse()], []) as InvoiceModel
  assert.deepEqual(m.lines.map((l) => l.id), ["line-1-2", "line-1-3", "line-1-4", "line-1-1"])
  assert.equal(m.lines[3]!.qty, 0)
  assert.equal(m.taxBp, 0)
})

test("variables fill, unknown ones stay visible", () => {
  assert.equal(fillVariables("{{fee}} {{ fee }} {{fees}} {{toString}}", { fee: "€1" }), "€1 €1 {{fees}} {{toString}}")
  const body = texts(layout(c)).map((o) => o.text).join(" ")
  assert.ok(body.includes("€18,500.00 plus VAT"))
  assert.ok(!body.includes("{{"))
  assert.ok(!body.includes("curtain"), "an excluded clause must not print")
  assert.ok(body.includes("Agreement"))
})

test("dates don't move with the machine's time zone", () => {
  assert.equal(formatDate("2026-12-08"), "8 December 2026")
  assert.equal(formatDate("2026-12-08T00:00:00.000+01:00"), "8 December 2026")
  assert.equal(formatDate(""), "not set")
})

test("fingerprint follows what is printed", () => {
  assert.equal(fingerprint(a), fingerprint(structuredClone(a)))
  assert.notEqual(fingerprint(a), fingerprint({ ...a, dueDate: "2026-12-23" }))
  const excluded = { ...c, clauses: c.clauses.map((x) => (x.included ? x : { ...x, text: "edited" })) }
  assert.equal(fingerprint(c), fingerprint(excluded))
  assert.notEqual(fingerprint(c), fingerprint({ ...c, clauses: c.clauses.map((x) => ({ ...x, included: true })) }))
})

test("nothing runs off the page or past its column, even with hostile input", () => {
  const long = { ...a, number: "INV-2026-0000041", client: { name: "W".repeat(120), address: "x ".repeat(200) }, lines: Array.from({ length: 60 }, (_, i) => ({ id: `${i}`, item: i % 7 ? "Cable" : "Very long item name ".repeat(9), qty: 9999999, unit: "hours", price: 999999999 })) }
  const many = { ...c, clauses: Array.from({ length: 40 }, (_, i) => ({ id: `${i}`, title: "Clause", text: "Word ".repeat(90), included: true })) }
  for (const m of [a, b, c, long, many]) {
    const pages = layout(m)
    for (const op of pages.flatMap((p) => p.ops)) {
      if (op.t !== "text") continue
      assert.ok(op.x >= 0 && op.x + textWidth(op.text, op.font, op.size) <= PAGE.width - 40, `"${op.text}" is too wide`)
      assert.ok(op.y <= PAGE.height - 36, `"${op.text}" is too low`)
    }
    for (const p of pages) assert.ok(p.ops.length > 3, "no empty pages")
  }
  assert.ok(layout(long).length > 2)
  assert.ok(wrap("a\n\nb", "sans", 12, 100).length === 3)
  assert.equal(wrap("ok 🎭", "sans", 12, 100)[0], "ok ?")
})

test("the PDF has one page per laid-out page", async () => {
  for (const m of [a, b, c]) {
    const pdf = await PDFDocument.load(await renderPdf(m, fonts))
    assert.equal(pdf.getPageCount(), layout(m).length)
    assert.equal(Math.round(pdf.getPage(0).getWidth()), 595)
  }
})
