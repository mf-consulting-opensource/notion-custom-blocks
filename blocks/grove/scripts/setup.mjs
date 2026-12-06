#!/usr/bin/env node
// Creates or checks the Tasks and Grove databases, then binds the deployed Grove block to them. Safe to re-run.
//
//   NOTION_PARENT_PAGE_ID=<page id> npm run setup     create both databases on that page
//   TASKS_DATA_SOURCE_ID=<id> NOTION_PARENT_PAGE_ID=<page id> npm run setup
//                                                     use your Tasks database, create Grove on the page
//   TASKS_DATA_SOURCE_ID=<id> GROVE_DATA_SOURCE_ID=<id> npm run setup
//                                                     use both existing databases
//   npm run setup                                     re-run with the ids saved in .notion-ids.json
//   npm run setup -- --check                          change nothing, report what is missing
//   npm run setup -- --seed                           also add the invented sample tasks and trees
import { GROVE_DATA_SOURCE, TASKS_DATA_SOURCE } from "../src/manifest.ts"
import { GROVE_WRITTEN_OPTIONS, groveProperties } from "./grove-schema.mjs"
import { bind, createDatabase, definitionId, flag, ids, prepareDataSource, resolveDataSource, saveIds } from "./notion.mjs"
import { seedTrees } from "./seed-trees.mjs"
import { seedTasks } from "./seed-tasks.mjs"
import { TASKS_PROPERTIES, TASKS_STATUS_OPTIONS, TASKS_WRITTEN_OPTIONS } from "./tasks-schema.mjs"

const CAPABILITY = "grove"
const check = flag("check")
const parent = process.env.NOTION_PARENT_PAGE_ID
const needParent = (what) => {
  if (!parent || check) throw new Error(`Set NOTION_PARENT_PAGE_ID=<page id> to create ${what}, or ${what === "a Tasks database" ? "TASKS" : "GROVE"}_DATA_SOURCE_ID=<id> to use one you have.`)
  return parent
}

// Tasks: the database the Today and Energy blocks use too.
let tasksId = process.env.TASKS_DATA_SOURCE_ID || ids.tasksDataSource
if (!tasksId) {
  // The full shared schema, so Today, Energy and Grove can all use this one database.
  const properties = Object.fromEntries(Object.entries(TASKS_PROPERTIES).map(([k, p]) => [TASKS_DATA_SOURCE.properties[k]?.name ?? p.name, { [p.type]: p.config }]))
  tasksId = createDatabase(needParent("a Tasks database"), TASKS_DATA_SOURCE.name, properties).dataSource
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
tasksId = tasks.binding.data_source_id

// Grove: one row per planted tree, with a one-way relation to Tasks.
const groveDefaults = groveProperties(tasksId)
let groveId = process.env.GROVE_DATA_SOURCE_ID || ids.groveDataSource
if (!groveId) {
  const properties = Object.fromEntries(Object.entries(GROVE_DATA_SOURCE.properties).map(([k, p]) => [p.name, { [p.type]: groveDefaults[k].config }]))
  groveId = createDatabase(needParent("a Grove database"), GROVE_DATA_SOURCE.name, properties).dataSource
  console.log(`Created the ${GROVE_DATA_SOURCE.name} database on page ${parent}.`)
}
const grove = prepareDataSource({
  key: "grove",
  source: resolveDataSource(groveId, "GROVE_DATA_SOURCE_ID"),
  declared: GROVE_DATA_SOURCE,
  defaults: groveDefaults,
  check,
  options: { written: GROVE_WRITTEN_OPTIONS, relations: { task: tasksId } },
})
groveId = grove.binding.data_source_id

if (!check) {
  Object.assign(ids, { tasksDataSource: tasksId, groveDataSource: groveId })
  saveIds()
}
for (const [d, b] of [[TASKS_DATA_SOURCE, tasks.binding], [GROVE_DATA_SOURCE, grove.binding]])
  console.log(`${d.name}: all ${Object.keys(b.property_ids_by_key).length} properties found (data source ${b.data_source_id}).`)

if (flag("seed") && !check) {
  seedTasks(tasksId, TASKS_DATA_SOURCE)
  seedTrees(groveId, GROVE_DATA_SOURCE)
}

const definition = definitionId(CAPABILITY)
if (!definition) {
  console.log(`Not bound yet: deploy first (ntn workers deploy --name ${CAPABILITY}), then run npm run setup again.`)
  process.exitCode = 1
} else if (check) {
  console.log(`Would bind definition ${definition}. Nothing changed (--check).`)
} else {
  bind(definition, [tasks.binding, grove.binding])
  ids.definition = definition
  saveIds()
  console.log(`Bound the ${CAPABILITY} block (definition ${definition}). In Notion, type /custom on a page, choose Custom page, then pick Grove.`)
}
