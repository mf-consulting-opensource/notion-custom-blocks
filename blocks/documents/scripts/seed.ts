// npm run seed   Adds the sample rows from seed/seed.ts (two invoices, one contract, all fictional) to the
// databases in .notion-ids.json. It only adds rows; it never changes or deletes existing ones.
import { SEED } from "../seed/seed.ts"
import { fromHundredths, lineAmount, toHundredths, totals } from "../src/shared/money.ts"
import type { Plain, SourceKey } from "../src/shared/schema.ts"
import { api, pool, properties, readIds } from "./lib/notion.ts"

const { dataSources } = readIds()
const create = (source: SourceKey, values: Record<string, Plain>) =>
  api("POST", "v1/pages", { parent: { type: "data_source_id", data_source_id: dataSources[source] }, properties: properties(source, values) })

for (const { doc, lines, clauses } of [...SEED].reverse()) {
  const sums = doc.type === "Invoice"
    ? totals(lines.map((l) => ({ qty: toHundredths(l.quantity)!, price: toHundredths(l.unitPrice)! })), toHundredths(doc.taxRate)!)
    : null
  const { id } = await create("documents", {
    ...doc, pdfStatus: "Not exported",
    ...(sums ? { net: fromHundredths(sums.net), tax: fromHundredths(sums.tax), total: fromHundredths(sums.total) } : {}),
  })
  await pool(lines.map((l, i) => ({ l, i })), 3, ({ l, i }) => create("lines", {
    ...l, document: id, position: i + 1, amount: fromHundredths(lineAmount(toHundredths(l.quantity)!, toHundredths(l.unitPrice)!)),
  }))
  await pool(clauses.map((c, i) => ({ c, i })), 3, ({ c, i }) => create("clauses", { ...c, document: id, position: i + 1 }))
  console.log(`added ${doc.number}`)
}
