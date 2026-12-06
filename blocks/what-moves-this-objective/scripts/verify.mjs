#!/usr/bin/env node
// Read-only. Compares the "Progress %" formulas in your databases with the block's own arithmetic (rollup.ts),
// key result by key result and objective by objective. Use it after mapping the block onto an existing OKR system.
import { DATA_SOURCES } from "../src/manifest.ts"
import { fail, ids, plainText, queryAll, sameId, slug } from "./lib.mjs"
import { COMPUTED, resolve } from "./schema.mjs"

if (!ids.dataSources) fail("Run `npm run setup` first: it records which databases to use in .notion-ids.json.")
const { rollup } = await import(new URL(`../blocks/${slug}/src/rollup.ts`, import.meta.url))
const n = resolve(DATA_SOURCES)
const k = n.keyResults.names
const [objectives, krs] = await Promise.all(["objectives", "keyResults"].map(key => queryAll(ids.dataSources[key])))
const formula = (row, name) => (row.properties[name]?.type === "formula" ? row.properties[name].formula.number : undefined)
const num = (row, name) => row.properties[name]?.number ?? null
let bad = 0
let compared = 0
for (const o of objectives) {
  const mine = krs.filter(kr => (kr.properties[k.objective]?.relation ?? []).some(x => sameId(x.id) === sameId(o.id)))
  const result = rollup(mine.map(kr => ({
    start: num(kr, k.start), actual: num(kr, k.actual), target: num(kr, k.target), weight: num(kr, k.weight),
    direction: kr.properties[k.direction]?.select?.name?.startsWith("Lower") ? "lower" : "higher",
  })))
  mine.forEach((kr, i) => {
    const native = formula(kr, COMPUTED.keyResultProgress)
    if (native === undefined) return
    compared++
    if (native !== result.shares[i].progress) {
      bad++
      console.log(`  differs: ${plainText(kr.properties[k.name])}: Notion ${native}, block ${result.shares[i].progress}`)
    }
  })
  const native = formula(o, COMPUTED.objectiveProgress)
  if (native !== undefined) {
    compared++
    if (native !== (result.progress ?? 0)) bad++
  }
  console.log(`${native === undefined ? "no formula" : native === (result.progress ?? 0) ? "same     " : "DIFFERS  "} ${plainText(o.properties[n.objectives.names.name])}: Notion ${native ?? "–"}, block ${result.progress ?? "–"} (${mine.length} key results)`)
}
console.log(`${compared} figures compared, ${bad} differences.`)
if (!compared) console.log(`No "${COMPUTED.keyResultProgress}" formulas found. See AGENTS.md for the formulas.`)
process.exitCode = bad ? 1 : 0
