#!/usr/bin/env node
// Creates or checks the Posts, Signals, Cuts and Mentions databases, then binds the deployed
// social-scheduler block to them. Safe to re-run.
//
//   NOTION_PARENT_PAGE_ID=<page id> npm run setup      create all four databases on that page
//   POSTS_DATA_SOURCE_ID=<id> SIGNALS_DATA_SOURCE_ID=<id> CUTS_DATA_SOURCE_ID=<id> MENTIONS_DATA_SOURCE_ID=<id> npm run setup
//                                                      use databases you already have (any mix works;
//                                                      the ones you don't pass are created on NOTION_PARENT_PAGE_ID)
//   npm run setup                                      re-run with the ids saved in .notion-ids.json
//   npm run setup -- --check                           change nothing, report what is missing
//   npm run setup -- --seed                            also add the invented sample rows (same as npm run seed)
import { DATA_SOURCES } from "../src/manifest.ts"
import { defaults, STATUS, WRITTEN } from "./schema.mjs"
import { api, bind, createDatabase, definitionId, flag, ids, prepareDataSource, resolveDataSource, saveIds } from "./notion.mjs"
import { seedAll } from "./seed.mjs"

const CAPABILITY = "social-scheduler"
const KEYS = ["signals", "mentions", "cuts", "posts"]
const ENV = { posts: "POSTS_DATA_SOURCE_ID", signals: "SIGNALS_DATA_SOURCE_ID", cuts: "CUTS_DATA_SOURCE_ID", mentions: "MENTIONS_DATA_SOURCE_ID" }
const check = flag("check")
const parent = process.env.NOTION_PARENT_PAGE_ID

const given = Object.fromEntries(KEYS.map((k) => [k, process.env[ENV[k]] || ids[`${k}DataSource`]]))
const missing = KEYS.filter((k) => !given[k])
if (missing.length && (!parent || check))
  throw new Error(`No database yet for ${missing.join(", ")}. Set NOTION_PARENT_PAGE_ID=<page id> to create ${missing.length === 1 ? "it" : "them"}, or ${missing.map((k) => `${ENV[k]}=<id>`).join(" ")} to use databases you have.`)

// Create what's missing. Posts last: its relations point at Signals and Cuts, and creating
// its two-way "Social Cut" relation also creates the "LinkedIn Posts" column on Cuts.
const id = {}
for (const k of KEYS) {
  if (given[k]) {
    id[k] = resolveDataSource(given[k], ENV[k]).id
    continue
  }
  const decl = DATA_SOURCES[k]
  const settings = defaults({ signals: id.signals, cuts: id.cuts })[k]
  const properties = {}
  for (const [key, p] of Object.entries(decl.properties)) {
    if (k === "cuts" && key === "linkedinPosts") continue // made by Posts' "Social Cut"
    properties[p.name] = { [p.type]: settings[key]?.config ?? {} }
  }
  id[k] = createDatabase(parent, decl.name, properties).dataSource
  console.log(`Created the ${decl.name} database on page ${parent}.`)
}

// Check every property the manifest declares; add missing ones (never rename or retype).
const settings = defaults({ signals: id.signals, cuts: id.cuts })
const bindings = {}
for (const k of ["signals", "mentions", "posts", "cuts"]) {
  const decl = DATA_SOURCES[k]
  const source = api("GET", `v1/data_sources/${id[k]}`)
  if (k === "cuts" && !source.properties[decl.properties.linkedinPosts.name])
    throw new Error(
      `${decl.name} has no "${decl.properties.linkedinPosts.name}" property. It must be the other side of the two-way relation ` +
        `"${DATA_SOURCES.posts.properties.socialCut.name}" on ${DATA_SOURCES.posts.name}. In Notion, open that relation's settings, ` +
        `turn on "Show on ${decl.name}" and name it "${decl.properties.linkedinPosts.name}", then run setup again.`,
    )
  const relations = k === "posts" ? { signal: id.signals, socialCut: id.cuts } : k === "cuts" ? { linkedinPosts: id.posts } : {}
  bindings[k] = prepareDataSource({ key: k, source, declared: decl, defaults: settings[k], check, options: { written: WRITTEN[k], status: STATUS[k], relations } }).binding
  console.log(`${decl.name}: all ${Object.keys(bindings[k].property_ids_by_key).length} properties found (data source ${id[k]}).`)
}

if (!check) {
  for (const k of KEYS) ids[`${k}DataSource`] = id[k]
  saveIds()
}

if (flag("seed") && !check) seedAll(id)

const definition = definitionId(CAPABILITY)
if (!definition) {
  console.log(`Not bound yet: deploy first (ntn workers deploy --name ${CAPABILITY}), then run npm run setup again.`)
  process.exitCode = 1
} else if (check) {
  console.log(`Would bind definition ${definition}. Nothing changed (--check).`)
} else {
  bind(definition, KEYS.map((k) => bindings[k]))
  ids.definition = definition
  saveIds()
  console.log(`Bound the ${CAPABILITY} block (definition ${definition}). In Notion, type /${CAPABILITY} on a page to add it.`)
}
