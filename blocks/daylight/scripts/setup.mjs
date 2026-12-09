#!/usr/bin/env node
// Creates or checks the Tasks and Focus databases, then binds the deployed Daylight block to them. Safe to re-run.
//
//   NOTION_PARENT_PAGE_ID=<page id> npm run setup     create both databases on that page
//   TASKS_DATA_SOURCE_ID=<id> NOTION_PARENT_PAGE_ID=<page id> npm run setup
//                                                     use your Tasks database, create Focus on the page
//   TASKS_DATA_SOURCE_ID=<id> FOCUS_DATA_SOURCE_ID=<id> npm run setup
//                                                     use both existing databases
//   npm run setup                                     re-run with the ids saved in .notion-ids.json
//   npm run setup -- --check                          change nothing, report what is missing
//   npm run setup -- --seed                           also add the invented sample tasks
import { FOCUS_DATA_SOURCE, TASKS_DATA_SOURCE } from "../src/manifest.ts"
import { focusProperties } from "./focus-schema.mjs"
import { bind, createDatabase, definitionId, flag, ids, prepareDataSource, resolveDataSource, saveIds } from "./notion.mjs"
import { seedTasks } from "./seed-tasks.mjs"
import { seedWeek } from "./seed-week.mjs"
import { TASKS_PROPERTIES, TASKS_STATUS_OPTIONS, TASKS_WRITTEN_OPTIONS } from "./tasks-schema.mjs"

const CAPABILITY = "daylight"
const check = flag("check")
const parent = process.env.NOTION_PARENT_PAGE_ID
const needParent = (what) => {
  if (!parent || check) throw new Error(`Set NOTION_PARENT_PAGE_ID=<page id> to create ${what}, or ${what === "a Tasks database" ? "TASKS" : "FOCUS"}_DATA_SOURCE_ID=<id> to use one you have.`)
  return parent
}

// Tasks: the database the Today, Energy and Grove blocks use too.
let tasksId = process.env.TASKS_DATA_SOURCE_ID || ids.tasksDataSource
if (!tasksId) {
  // The full shared schema, so Today, Energy, Grove and Daylight can all use this one database.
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

// Focus: one row per day, with a one-way relation to Tasks.
const focusDefaults = focusProperties(tasksId)
let focusId = process.env.FOCUS_DATA_SOURCE_ID || ids.focusDataSource
if (!focusId) {
  const properties = Object.fromEntries(Object.entries(FOCUS_DATA_SOURCE.properties).map(([k, p]) => [p.name, { [p.type]: focusDefaults[k].config }]))
  focusId = createDatabase(needParent("a Focus database"), FOCUS_DATA_SOURCE.name, properties).dataSource
  console.log(`Created the ${FOCUS_DATA_SOURCE.name} database on page ${parent}.`)
}
const focus = prepareDataSource({
  key: "focus",
  source: resolveDataSource(focusId, "FOCUS_DATA_SOURCE_ID"),
  declared: FOCUS_DATA_SOURCE,
  defaults: focusDefaults,
  check,
  options: { relations: { task: tasksId } },
})
focusId = focus.binding.data_source_id

if (!check) {
  Object.assign(ids, { tasksDataSource: tasksId, focusDataSource: focusId })
  saveIds()
}
for (const [d, b] of [[TASKS_DATA_SOURCE, tasks.binding], [FOCUS_DATA_SOURCE, focus.binding]])
  console.log(`${d.name}: all ${Object.keys(b.property_ids_by_key).length} properties found (data source ${b.data_source_id}).`)

if (flag("seed") && !check) {
  seedTasks(tasksId, TASKS_DATA_SOURCE)
  seedWeek(tasksId, TASKS_DATA_SOURCE)
}

const definition = definitionId(CAPABILITY)
if (!definition) {
  console.log(`Not bound yet: deploy first (ntn workers deploy --name ${CAPABILITY}), then run npm run setup again.`)
  process.exitCode = 1
} else if (check) {
  console.log(`Would bind definition ${definition}. Nothing changed (--check).`)
} else {
  bind(definition, [tasks.binding, focus.binding])
  ids.definition = definition
  saveIds()
  console.log(`Bound the ${CAPABILITY} block (definition ${definition}). In Notion, type /custom on a page, choose Custom page, then pick Daylight.`)
}
