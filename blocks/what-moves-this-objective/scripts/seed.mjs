#!/usr/bin/env node
// Adds the invented sample rows from seed/okrs.mjs: 5 objectives, 26 key results, about 180 check-ins.
// Run after `npm run setup`. Safe to run again: rows that already exist (same title) are left alone.
// Writes only properties that exist in your databases, so it also works on reused databases.
import { DATA_SOURCES } from "../src/manifest.ts"
import { OBJECTIVES, QUARTER, keyResults } from "../seed/okrs.mjs"
import { api, fail, ids, p, plainText, pool, progressOf, queryAll, sameId } from "./lib.mjs"
import { resolve } from "./schema.mjs"

if (!ids.dataSources) fail("Run `npm run setup` first: it records which databases to use in .notion-ids.json.")
const r = resolve(DATA_SOURCES)
let created = 0
let skipped = 0

/** Creates the rows in `entries` that are not there yet. `entries`: [{ id, values: { key: value } }]. Returns id → page id. */
async function fill(ds, entries, identify) {
  const dataSourceId = ids.dataSources[ds]
  const schema = await api(`v1/data_sources/${dataSourceId}`)
  const existing = new Map()
  for (const row of await queryAll(dataSourceId)) existing.set(identify(row), row.id)
  const out = {}
  await pool(entries, 3, async ({ id, values }) => {
    if (existing.has(id)) {
      out[id] = existing.get(id)
      skipped++
      return
    }
    const properties = {}
    for (const [key, value] of Object.entries(values)) {
      const name = r[ds].names[key]
      if (schema.properties[name]) properties[name] = p[r[ds].types[key]](value)
    }
    out[id] = (await api("v1/pages", "POST", { parent: { type: "data_source_id", data_source_id: dataSourceId }, properties })).id
    created++
  })
  return out
}
const titleOf = ds => row => plainText(Object.values(row.properties).find(v => v.type === "title"))

const objectiveIds = await fill("objectives", OBJECTIVES.map((o, i) => ({
  id: o.name,
  values: { name: o.name, owner: o.owner, quarter: QUARTER, weight: o.weight, order: i + 1 },
})), titleOf("objectives"))

const krs = keyResults()
const krIds = await fill("keyResults", krs.map(k => ({
  id: k.name,
  values: {
    name: k.name, objective: objectiveIds[k.objective], owner: k.owner, unit: k.unit, direction: k.direction,
    start: k.start, actual: k.actual, target: k.target, weight: k.weight, order: k.oi * 10 + k.order, lastCheckin: k.checkins.at(-1).date,
  },
})), titleOf("keyResults"))

const relation = r.checkins.names.keyResult
const date = r.checkins.names.date
await fill("checkins", krs.flatMap(k => k.checkins.map(c => ({
  id: `${sameId(krIds[k.name])} ${c.date}`,
  values: {
    name: `${k.name}, ${c.date.slice(5)}`, keyResult: krIds[k.name], date: c.date,
    value: c.value, target: k.target, progress: progressOf(k.start, k.target, c.value), note: c.note,
  },
}))), row => `${sameId(row.properties[relation]?.relation?.[0]?.id)} ${row.properties[date]?.date?.start?.slice(0, 10)}`)

console.log(`Sample rows: ${created} created, ${skipped} already there.`)
