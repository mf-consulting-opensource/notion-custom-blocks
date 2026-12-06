// Adds the invented tree history (seed/history.mjs) to the Grove data source, dated back from today:
// five weeks of finished trees and a streak up to yesterday. Safe to re-run: trees are found by Plant key.
import { seedTrees as sampleTrees } from "../seed/trees.mjs"
import { allRows, api, localDay, plain, text } from "./notion.mjs"

export function seedTrees(dataSourceId, declared) {
  const name = (k) => declared.properties[k].name
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
  const have = new Set(allRows(dataSourceId).map((r) => plain(r.properties[name("key")]?.rich_text)))
  let created = 0
  for (const t of sampleTrees(localDay())) {
    if (have.has(t.key)) continue
    api("POST", "v1/pages", {
      parent: { type: "data_source_id", data_source_id: dataSourceId },
      properties: {
        [name("name")]: { title: text(t.name) },
        [name("planted")]: { date: { start: `${t.day}T${t.time}:00`, time_zone: zone } },
        [name("minutes")]: { number: t.minutes },
        [name("species")]: { select: { name: t.species } },
        [name("finished")]: { checkbox: true },
        [name("growth")]: { number: t.growth },
        [name("waterings")]: { number: t.waterings },
        [name("wateredOn")]: { date: t.wateredOn ? { start: t.wateredOn } : null },
        [name("seed")]: { number: t.seed },
        [name("key")]: { rich_text: text(t.key) },
      },
    })
    created++
  }
  console.log(`Grove: ${created} sample tree(s) added.`)
}
