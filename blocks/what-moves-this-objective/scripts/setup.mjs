#!/usr/bin/env node
// Sets up the Objectives, Key results and Check-ins databases and binds the deployed block to them.
//
//   NOTION_PARENT_PAGE_ID=<page id> npm run setup
//       creates the three databases (with formulas and rollups) under that page
//   OBJECTIVES_DATA_SOURCE_ID=<id> KEY_RESULTS_DATA_SOURCE_ID=<id> CHECKINS_DATA_SOURCE_ID=<id> npm run setup
//       reuses your databases: checks every property src/manifest.ts declares, changes nothing in them
//   npm run setup -- --seed
//       also adds the invented sample rows (same as `npm run seed` afterwards)
//
// Deploy first (`ntn workers deploy`): binding needs the deployed block definition. Ids go to .notion-ids.json.
import { DATA_SOURCES } from "../src/manifest.ts"
import { api, fail, ids, ntn, sameId, saveIds, slug } from "./lib.mjs"
import { COMPUTED, RELATIONS, computed, creation, resolve } from "./schema.mjs"

const ENV = { objectives: "OBJECTIVES_DATA_SOURCE_ID", keyResults: "KEY_RESULTS_DATA_SOURCE_ID", checkins: "CHECKINS_DATA_SOURCE_ID" }
const KEYS = Object.keys(ENV)
const r = resolve(DATA_SOURCES)

// 1. The deployed definition this folder's block belongs to.
let caps
try {
  caps = JSON.parse(await ntn(["workers", "capabilities", "list", "--json"]))
} catch (e) {
  fail(`Could not list this worker's capabilities. Run \`ntn workers deploy\` in this folder first.\n${e.message}`)
}
const definitionId = (Array.isArray(caps) ? caps : caps.capabilities ?? []).find(c => c.key === slug)?.state?.definitionId
if (!definitionId) fail(`The worker in this folder has no deployed "${slug}" block yet. Run \`ntn workers deploy\` first.`)

// 2. Which data sources: yours (env), the ones an earlier run made, or new ones.
const given = KEYS.filter(k => process.env[ENV[k]])
if (given.length && given.length < KEYS.length) {
  fail(`Pass all three of ${Object.values(ENV).join(", ")}, or none of them.\nMissing: ${KEYS.filter(k => !given.includes(k)).map(k => ENV[k]).join(", ")}`)
}
if (given.length) {
  ids.dataSources = Object.fromEntries(KEYS.map(k => [k, process.env[ENV[k]]]))
  ids.createdBySetup = false
  delete ids.setupIncomplete
} else if (!KEYS.every(k => ids.dataSources?.[k]) || ids.setupIncomplete) {
  const parent = process.env.NOTION_PARENT_PAGE_ID ?? ids.parent
  if (!parent) fail("Tell setup where to work: NOTION_PARENT_PAGE_ID=<page id> to create the databases, or the three *_DATA_SOURCE_ID variables to reuse yours.")
  await create(parent)
} else {
  console.log("Using the databases from .notion-ids.json.")
}
saveIds()

// 3. Every property the block declares must exist with the right type, and relations must point the right way.
const problems = []
const schemas = {}
for (const key of KEYS) {
  const id = ids.dataSources[key]
  try {
    schemas[key] = await api(`v1/data_sources/${id}`)
  } catch (e) {
    problems.push(`${key}: cannot read data source ${id}. If that is a database id, get its data source id with \`ntn datasources resolve <database-id>\`. (${e.message.split("\n")[0]})`)
  }
}
if (problems.length) fail(problems.join("\n"))
for (const [key, decl] of Object.entries(DATA_SOURCES)) {
  const ds = schemas[key]
  const title = ds.title?.map(t => t.plain_text).join("") || key
  for (const [k, want] of Object.entries(decl.properties)) {
    const found = ds.properties[want.name]
    if (!found) problems.push(`"${title}" has no property "${want.name}" (${want.type}). The block reads it as \`${k}\`.`)
    else if (found.type !== want.type) problems.push(`"${title}" → "${want.name}" is ${found.type}; the block needs ${want.type}.`)
    else if (want.type === "relation") {
      const rel = RELATIONS[`${key}.${k}`]
      if (rel && !pointsTo(found, schemas[rel.to])) {
        problems.push(`"${title}" → "${want.name}" must relate to the ${rel.to} data source ${ids.dataSources[rel.to]}.`)
      }
    }
  }
}
if (problems.length) fail(`The databases do not match src/manifest.ts:\n- ${problems.join("\n- ")}\n\nAdd the properties, or point the names in src/manifest.ts at yours, then run setup again.`)
const direction = schemas.keyResults.properties[r.keyResults.names.direction]
if (direction?.type === "select" && !direction.select.options.some(o => o.name.startsWith("Lower"))) {
  console.log(`Note: "${r.keyResults.names.direction}" has no option starting with "Lower". Key results then count as lower-is-better only when the target is below the start.`)
}
const missing = [["keyResults", COMPUTED.keyResultProgress], ["objectives", COMPUTED.objectiveProgress]].filter(([k, n]) => !schemas[k].properties[n])
if (missing.length) console.log(`Note: no "Progress %" formula on ${missing.map(([k]) => k).join(" and ")}. The block does not need it; AGENTS.md has the formulas if you want Notion to show the same figures.`)

// 4. Bind the block definition to the data sources, property by property.
const data_sources = KEYS.map(key => ({
  key,
  data_source_id: ids.dataSources[key],
  property_ids_by_key: Object.fromEntries(Object.entries(DATA_SOURCES[key].properties).map(([k, want]) => [k, schemas[key].properties[want.name].id])),
}))
const bound = await api(`v1/custom_block_definitions/${definitionId}`, "PATCH", { data_sources })
const back = bound.data_sources ?? []
const wrong = data_sources.filter(d => !back.some(b => b.key === d.key && sameId(b.data_source_id) === sameId(d.data_source_id)))
if (back.length && wrong.length) fail(`Notion answered, but the binding does not show ${wrong.map(d => d.key).join(", ")}. Run setup again.`)
ids.definition = definitionId
saveIds()
console.log(`Bound "${slug}": ${data_sources.map(d => `${d.key} → ${d.data_source_id}`).join(", ")}`)

if (process.argv.includes("--seed")) await import("./seed.mjs")

/** True if a relation property points at the data source `target` (by data source id, or by its database id). */
function pointsTo(prop, target) {
  if (prop?.type !== "relation") return false
  const { data_source_id, database_id } = prop.relation ?? {}
  return data_source_id ? sameId(data_source_id) === sameId(target.id) : sameId(database_id) === sameId(target.parent?.database_id)
}

async function create(parent) {
  // An interrupted run picks up where it stopped instead of making a second set of databases.
  const made = ids.setupIncomplete ? { ...ids.dataSources } : {}
  Object.assign(ids, { parent, dataSources: made, createdBySetup: true, setupIncomplete: true })
  for (const key of KEYS) {
    if (made[key]) continue
    const db = await api("v1/databases", "POST", {
      parent: { type: "page_id", page_id: parent },
      title: [{ text: { content: r[key].title } }],
      is_inline: true,
      initial_data_source: { title: [{ text: { content: r[key].title } }], properties: creation(r, key, made) },
    })
    made[key] = db.data_sources[0].id
    saveIds()
    console.log(`Created "${r[key].title}": data source ${made[key]}`)
  }

  // Notion may give the relation back a default name; rename it to the one the formulas use.
  for (const [path, rel] of Object.entries(RELATIONS)) {
    const from = await api(`v1/data_sources/${made[path.split(".")[0]]}`)
    const schema = await api(`v1/data_sources/${made[rel.to]}`)
    const found = Object.entries(schema.properties).find(([, v]) => pointsTo(v, from))
    if (!found) fail(`No relation back from ${rel.to} to ${path.split(".")[0]}. Check the databases in Notion.`)
    if (found[0] !== rel.back) await api(`v1/data_sources/${made[rel.to]}`, "PATCH", { properties: { [found[0]]: { name: rel.back } } })
  }
  // Formulas and rollups, one PATCH at a time: each refers to the one before.
  const steps = computed(r)
  for (const key of ["keyResults", "objectives"]) {
    for (const properties of steps[key]) await api(`v1/data_sources/${made[key]}`, "PATCH", { properties })
  }
  delete ids.setupIncomplete
  saveIds()
  console.log("Formulas and rollups set.")
}
