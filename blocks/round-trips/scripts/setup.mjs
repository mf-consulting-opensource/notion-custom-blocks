#!/usr/bin/env node
// Sets up the Drivers and Stops databases for Round trips and binds the deployed block to them. Uses your own `ntn` login.
//
//   NOTION_PARENT_PAGE_ID=<page id> npm run setup     creates "Drivers" and "Stops" on that page
//   DRIVERS_DATA_SOURCE_ID=<id> STOPS_DATA_SOURCE_ID=<id> npm run setup
//                                                     reuses databases you already have (either one alone works
//                                                     too; the other is created on NOTION_PARENT_PAGE_ID)
//   npm run setup                                     re-runs with the ids saved in .notion-ids.json
//   add --seed (or use `npm run seed`)                 also adds the invented sample drivers and stops
//
// Safe to re-run. Ids go to .notion-ids.json (git-ignored).
import { execFileSync } from "node:child_process"
import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { BLOCK_KEY, DRIVERS_DATA_SOURCE, STOPS_DATA_SOURCE } from "../src/manifest.ts"
import { DRIVERS, STOPS } from "./sample-data.mjs"

const root = fileURLToPath(new URL("..", import.meta.url))
const idsFile = root + ".notion-ids.json"
const ids = existsSync(idsFile) ? JSON.parse(readFileSync(idsFile, "utf8")) : {}
const saveIds = () => writeFileSync(idsFile, JSON.stringify(ids, null, 2) + "\n")
const seed = process.argv.includes("--seed")
const D = DRIVERS_DATA_SOURCE.properties
const S = STOPS_DATA_SOURCE.properties

function ntn(args, input) {
  try {
    return execFileSync("ntn", args, { cwd: root, encoding: "utf8", input: input ?? "", maxBuffer: 1 << 26 })
  } catch (error) {
    if (error.code === "ENOENT") fail("`ntn` is not on your PATH. Install the Notion CLI and run `ntn login`.")
    throw error
  }
}
const api = (method, path, body) =>
  JSON.parse(ntn(["api", path, "-X", method, ...(body ? ["-d", "@-"] : [])], body ? JSON.stringify(body) : undefined))
function fail(message) {
  console.error(`\n${message}\n`)
  process.exit(1)
}
const text = s => [{ text: { content: s } }]
const plain = p => (p?.title ?? p?.rich_text ?? []).map(t => t.plain_text).join("")
const sameId = (a, b) => a?.replaceAll("-", "") === b?.replaceAll("-", "")
function allRows(dataSource) {
  const rows = []
  let start_cursor
  do {
    const page = api("POST", `v1/data_sources/${dataSource}/query`, { page_size: 100, start_cursor })
    rows.push(...page.results)
    start_cursor = page.has_more ? page.next_cursor : undefined
  } while (start_cursor)
  return rows
}

// 1. The databases: reuse the ones you name, reuse the saved ones, or create them. Stops needs Drivers first,
//    because its Driver property is a relation to the Drivers data source.
if (process.env.DRIVERS_DATA_SOURCE_ID) ids.drivers = process.env.DRIVERS_DATA_SOURCE_ID
if (process.env.STOPS_DATA_SOURCE_ID) ids.stops = process.env.STOPS_DATA_SOURCE_ID
saveIds()
const parent = process.env.NOTION_PARENT_PAGE_ID
function create(spec, properties) {
  if (!parent) {
    fail(
      "Tell me where the drivers and stops live:\n" +
        "  NOTION_PARENT_PAGE_ID=<page id> npm run setup     to create Drivers and Stops on that page, or\n" +
        "  DRIVERS_DATA_SOURCE_ID=<id> STOPS_DATA_SOURCE_ID=<id> npm run setup   to use databases you already have.",
    )
  }
  const db = api("POST", "v1/databases", {
    parent: { type: "page_id", page_id: parent },
    is_inline: true,
    icon: spec.icon,
    title: text(spec.name),
    initial_data_source: { title: text(spec.name), properties },
  })
  console.log(`created "${spec.name}" (data source ${db.data_sources[0].id})`)
  return { database: db.id, dataSource: db.data_sources[0].id }
}
if (!ids.drivers) {
  const made = create(DRIVERS_DATA_SOURCE, {
    [D.name.name]: { title: {} },
    [D.depot.name]: { rich_text: {} },
    [D.depotLat.name]: { number: { format: "number" } },
    [D.depotLng.name]: { number: { format: "number" } },
  })
  ids.drivers = made.dataSource
  saveIds()
}
if (!ids.stops) {
  const made = create(STOPS_DATA_SOURCE, {
    [S.name.name]: { title: {} },
    [S.driver.name]: { relation: { data_source_id: ids.drivers, single_property: {} } },
    [S.lat.name]: { number: { format: "number" } },
    [S.lng.name]: { number: { format: "number" } },
  })
  ids.stops = made.dataSource
  saveIds()
  // Group the stops table by driver, so each driver's stops sit together. Cosmetic: a failure is only a warning.
  try {
    const source = api("GET", `v1/data_sources/${ids.stops}`)
    const view = api("GET", `v1/views?database_id=${made.database}`).results[0].id
    api("PATCH", `v1/views/${view}`, {
      name: "Stops by driver",
      configuration: { type: "table", group_by: { type: "relation", property_id: source.properties[S.driver.name].id, sort: { type: "ascending" }, hide_empty_groups: false } },
    })
  } catch {
    console.warn("could not group the Stops table by driver; group it by hand if you like")
  }
}

// 2. Check every property the manifest declares, and that Driver points at the Drivers data source.
function check(dataSource, spec) {
  const source = api("GET", `v1/data_sources/${dataSource}`)
  const problems = []
  const property_ids_by_key = {}
  for (const [key, want] of Object.entries(spec.properties)) {
    const found = source.properties[want.name]
    if (!found) problems.push(`missing property "${want.name}" (${want.type})`)
    else if (found.type !== want.type) problems.push(`"${want.name}" is ${found.type}, should be ${want.type}`)
    else property_ids_by_key[key] = found.id
  }
  return { source, problems, property_ids_by_key }
}
const drivers = check(ids.drivers, DRIVERS_DATA_SOURCE)
const stops = check(ids.stops, STOPS_DATA_SOURCE)
const relation = stops.source.properties[S.driver.name]?.relation
if (relation && !sameId(relation.data_source_id, ids.drivers)) {
  stops.problems.push(`"${S.driver.name}" relates to data source ${relation.data_source_id}, not to the Drivers data source ${ids.drivers}`)
}
for (const [label, c] of [["Drivers", drivers], ["Stops", stops]]) {
  if (c.problems.length) {
    fail(
      `The ${label} data source doesn't fit the block:\n  - ${c.problems.join("\n  - ")}\n` +
        "Add or retype those properties, or rename them in src/manifest.ts to match yours (then redeploy).",
    )
  }
}
console.log("checked all properties of Drivers and Stops: ok")

// 3. Sample rows with --seed, skipping names already there.
if (seed) {
  const driverIds = new Map(allRows(ids.drivers).map(r => [plain(r.properties[D.name.name]), r.id]))
  let added = 0
  for (const d of DRIVERS) {
    if (driverIds.has(d.name)) continue
    const row = api("POST", "v1/pages", {
      parent: { type: "data_source_id", data_source_id: ids.drivers },
      properties: {
        [D.name.name]: { title: text(d.name) },
        [D.depot.name]: { rich_text: text(d.depot) },
        [D.depotLat.name]: { number: d.lat },
        [D.depotLng.name]: { number: d.lng },
      },
    })
    driverIds.set(d.name, row.id)
    added++
  }
  const byKey = new Map(DRIVERS.map(d => [d.key, driverIds.get(d.name)]))
  const stopNames = new Set(allRows(ids.stops).map(r => plain(r.properties[S.name.name])))
  for (const s of STOPS) {
    if (stopNames.has(s.name)) continue
    api("POST", "v1/pages", {
      parent: { type: "data_source_id", data_source_id: ids.stops },
      properties: {
        [S.name.name]: { title: text(s.name) },
        [S.lat.name]: { number: s.lat },
        [S.lng.name]: { number: s.lng },
        [S.driver.name]: { relation: s.driver ? [{ id: byKey.get(s.driver) }] : [] },
      },
    })
    added++
  }
  console.log(`added ${added} sample row(s)`)
}

// 4. Bind the deployed block definition to both data sources.
if (!existsSync(root + "workers.json")) {
  fail("The databases are ready, but the Worker isn't deployed from this folder yet.\nRun `ntn workers deploy --name round-trips`, then `npm run setup` again to bind the block.")
}
const listed = JSON.parse(ntn(["workers", "capabilities", "list", "--json"]))
const definitionId = (Array.isArray(listed) ? listed : listed.capabilities).find(c => c.key === BLOCK_KEY)?.state?.definitionId
if (!definitionId) fail(`No deployed "${BLOCK_KEY}" block found. Run \`ntn workers deploy\` from this folder first.`)
api("PATCH", `v1/custom_block_definitions/${definitionId}`, {
  data_sources: [
    { key: "drivers", data_source_id: ids.drivers, property_ids_by_key: drivers.property_ids_by_key },
    { key: "stops", data_source_id: ids.stops, property_ids_by_key: stops.property_ids_by_key },
  ],
})

// Read the binding back where the API allows it: a success response alone doesn't prove it applied.
let definition
try {
  definition = api("GET", `v1/custom_block_definitions/${definitionId}`)
} catch {
  console.warn("could not read the definition back; open the block in Notion to confirm it shows the tours")
}
if (definition) {
  for (const [key, id] of [["drivers", ids.drivers], ["stops", ids.stops]]) {
    const bound = definition.data_sources?.find(d => d.key === key)
    if (!sameId(bound?.data_source_id, id)) fail(`Bound the definition, but reading it back shows ${JSON.stringify(definition.data_sources)}. Check it by hand.`)
  }
}
ids.definition = definitionId
saveIds()
console.log(`bound the "${BLOCK_KEY}" block to Drivers and Stops. Add it on a page with /${BLOCK_KEY}.`)
