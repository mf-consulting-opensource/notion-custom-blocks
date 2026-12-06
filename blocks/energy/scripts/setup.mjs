#!/usr/bin/env node
// Creates or checks the Tasks database, then binds the deployed Energy block to it. Safe to re-run.
//
//   NOTION_PARENT_PAGE_ID=<page id> npm run setup     create a new Tasks database on that page
//   TASKS_DATA_SOURCE_ID=<id> npm run setup           use an existing Tasks database (data source or database id)
//   npm run setup                                     re-run with the ids saved in .notion-ids.json
//   npm run setup -- --check                          change nothing, report what is missing
//   npm run setup -- --seed                           also add the invented sample tasks
import { TASKS_DATA_SOURCE } from "../src/manifest.ts"
import { bind, createDatabase, definitionId, flag, ids, prepareDataSource, resolveDataSource, saveIds } from "./notion.mjs"
import { seedTasks } from "./seed-tasks.mjs"
import { TASKS_PROPERTIES, TASKS_STATUS_OPTIONS, TASKS_WRITTEN_OPTIONS } from "./tasks-schema.mjs"

const CAPABILITY = "energy"
const check = flag("check")

let tasksId = process.env.TASKS_DATA_SOURCE_ID || ids.tasksDataSource
if (!tasksId) {
  const parent = process.env.NOTION_PARENT_PAGE_ID
  if (!parent || check) throw new Error("Set NOTION_PARENT_PAGE_ID=<page id> to create a Tasks database, or TASKS_DATA_SOURCE_ID=<id> to use one you have.")
  // The full shared schema, so Today, Energy and Grove can all use this one database.
  const properties = Object.fromEntries(Object.entries(TASKS_PROPERTIES).map(([k, p]) => [TASKS_DATA_SOURCE.properties[k]?.name ?? p.name, { [p.type]: p.config }]))
  tasksId = createDatabase(parent, TASKS_DATA_SOURCE.name, properties).dataSource
  console.log(`Created the ${TASKS_DATA_SOURCE.name} database on page ${parent}.`)
}

const tasks = prepareDataSource({
  key: "tasks",
  source: resolveDataSource(tasksId, "TASKS_DATA_SOURCE_ID"),
  declared: TASKS_DATA_SOURCE,
  defaults: TASKS_PROPERTIES,
  check,
  options: { written: TASKS_WRITTEN_OPTIONS, status: TASKS_STATUS_OPTIONS },
})
if (!check) {
  ids.tasksDataSource = tasks.binding.data_source_id
  saveIds()
}
console.log(`${TASKS_DATA_SOURCE.name}: all ${Object.keys(tasks.binding.property_ids_by_key).length} properties found (data source ${tasks.binding.data_source_id}).`)

if (flag("seed") && !check) seedTasks(tasks.binding.data_source_id, TASKS_DATA_SOURCE)

const definition = definitionId(CAPABILITY)
if (!definition) {
  console.log(`Not bound yet: deploy first (ntn workers deploy --name ${CAPABILITY}), then run npm run setup again.`)
  process.exitCode = 1
} else if (check) {
  console.log(`Would bind definition ${definition}. Nothing changed (--check).`)
} else {
  bind(definition, [tasks.binding])
  ids.definition = definition
  saveIds()
  console.log(`Bound the ${CAPABILITY} block (definition ${definition}) to ${TASKS_DATA_SOURCE.name}. In Notion, open the Tasks database, add a view, choose Custom, then pick Energy.`)
}
