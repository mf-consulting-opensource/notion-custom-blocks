#!/usr/bin/env node
// Writes data/worker_*.json for the local dev shell (`npm run dev`) from the same sample data as `npm run seed`.
// Nothing here talks to Notion.
import { mkdirSync, writeFileSync } from "node:fs"
import { DATA_SOURCES } from "../src/manifest.ts"
import { OBJECTIVES, QUARTER, keyResults } from "../seed/okrs.mjs"
import { progressOf, root } from "./lib.mjs"

const id = (kind, n) => `${kind}0000000-0000-4000-8000-${String(n).padStart(12, "0")}`
const rel = v => [{ id: v, table: "block" }]
const krs = keyResults()
const rows = {
  objectives: OBJECTIVES.map((o, i) => ({ id: id("a", i), name: o.name, owner: o.owner, quarter: QUARTER, weight: o.weight, order: i + 1 })),
  keyResults: krs.map((k, i) => ({ id: id("b", i), name: k.name, objective: rel(id("a", k.oi)), owner: k.owner, unit: k.unit, direction: k.direction, start: k.start, actual: k.actual, target: k.target, weight: k.weight, order: k.oi * 10 + k.order, lastCheckin: { start: k.checkins.at(-1).date } })),
  checkins: krs.flatMap((k, i) => k.checkins.map((c, n) => ({ id: id("c", i * 100 + n), name: k.name, keyResult: rel(id("b", i)), date: { start: c.date }, value: c.value, target: k.target, progress: progressOf(k.start, k.target, c.value), note: c.note }))),
}
const options = { quarter: [QUARTER], direction: ["Higher is better", "Lower is better"] }
mkdirSync(`${root}data`, { recursive: true })
for (const [key, ds] of Object.entries(DATA_SOURCES)) {
  const schema = Object.fromEntries(Object.entries(ds.properties).map(([k, v]) => [k, { ...v, ...(v.type === "select" ? { options: options[k].map((name, i) => ({ id: `${k}${i}`, name, color: "blue" })) } : {}) }]))
  // Keep only the properties this block declares.
  const keep = rows[key].map(row => Object.fromEntries(Object.entries(row).filter(([k]) => k === "id" || k in schema)))
  writeFileSync(`${root}data/worker_${key}.json`, JSON.stringify({ type: "worker", name: ds.name, schema, rows: keep }))
}
console.log("Wrote data/worker_objectives.json, data/worker_keyResults.json, data/worker_checkins.json")
