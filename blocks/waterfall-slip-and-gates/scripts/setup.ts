#!/usr/bin/env node
// Connects this Worker's blocks to a Tasks and a Plan Changes database, using your own `ntn` login.
//
//   NOTION_PARENT_PAGE_ID=<page id> npm run setup     create both databases on that page
//   TASKS_DATA_SOURCE_ID=<id> CHANGES_DATA_SOURCE_ID=<id> npm run setup     reuse existing ones
//   npm run setup                                     again later: reuses the ids in .notion-ids.json
//   npm run seed                                      the same, then adds the sample project to an empty Tasks database
//
// Flags: --seed (as npm run seed), --add-options (adds missing select options to existing databases).
// You can mix the two ways: reuse Tasks and create Plan Changes on a page, for example.
// Column names, types and data source names come from the manifest in src/index.ts.
// This file is the same in ../waterfall and ../waterfall-slip-and-gates, so both share one schema.
import { execFileSync } from "node:child_process"
import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { seedRows } from "../seed/project.ts"
import worker from "../src/index.ts"

const ROOT = fileURLToPath(new URL("..", import.meta.url))
const IDS_FILE = `${ROOT}.notion-ids.json`
const SOURCES = ["tasks", "changes"] as const
type Key = (typeof SOURCES)[number]
type Ids = Record<Key, { database: string; dataSource: string }>
type Declared = { name: string; properties: Record<string, { name: string; type: string }> }

/** Select options the blocks read or write, by manifest key. Colors are used only when setup creates them. */
const OPTIONS: Record<Key, Record<string, [string, string][]>> = {
  tasks: { status: [["Not started", "gray"], ["In progress", "yellow"], ["Done", "green"]] },
  changes: {
    state: [["Applying", "yellow"], ["Applied", "green"], ["Partly applied", "red"], ["Undoing", "yellow"], ["Undone", "gray"], ["Partly undone", "red"]],
  },
}
/** Name of the reverse side of the "depends on" relation when setup creates it. The blocks don't read it. */
const HOLDS_UP = "Holds up"

const args = process.argv.slice(2)
const seed = args.includes("--seed")
const addOptions = args.includes("--add-options")

const fail = (message: string): never => {
  console.error(`\n${message}\n`)
  process.exit(1)
}
const ntn = (cmd: string[], input = "") => {
  try {
    return execFileSync("ntn", cmd, { cwd: ROOT, encoding: "utf8", input, maxBuffer: 1 << 26, stdio: ["pipe", "pipe", "pipe"] })
  } catch (e: any) {
    if (e.code === "ENOENT") fail("The ntn CLI isn't installed or isn't on your PATH. Install it and run `ntn login` first.")
    throw new Error(`ntn ${cmd.slice(0, 2).join(" ")} failed: ${(e.stderr || e.stdout || e.message).toString().trim()}`)
  }
}
const api = (path: string, method = "GET", body?: unknown): any =>
  JSON.parse(method === "GET" ? ntn(["api", path]) : ntn(["api", path, "-X", method, "-d", "@-"], JSON.stringify(body)))
const text = (s: string) => [{ type: "text", text: { content: s } }]
const plain = (rich: any[]) => rich.map((t: any) => t.plain_text).join("")

// Every capability of this Worker and the data sources it declares, straight from the manifest.
const capabilities: { key: string; dataSources: Record<string, Declared> }[] = (worker as any).manifest.capabilities
  .filter((c: any) => c.config?.manifest)
  .map((c: any) => ({ key: c.key, dataSources: c.config.manifest.dataSources }))
const declared = {} as Record<Key, Declared>
for (const c of capabilities) Object.assign(declared, c.dataSources)
for (const k of SOURCES) if (!declared[k]) fail(`The manifest in src/index.ts declares no "${k}" data source.`)
const col = (k: Key, key: string) => declared[k].properties[key].name

// ---- 1. Find or create the two data sources ----

function savedIds(): Partial<Ids> {
  return existsSync(IDS_FILE) ? JSON.parse(readFileSync(IDS_FILE, "utf8")) : {}
}

/** Schema for a new database: every declared column except the self-relation, which needs the data source to exist. */
function newColumns(k: Key) {
  const out: Record<string, object> = {}
  for (const [key, p] of Object.entries(declared[k].properties)) {
    if (p.type === "relation") continue
    const options = OPTIONS[k][key]
    out[p.name] = p.type === "select"
      ? { select: { options: (options ?? []).map(([name, color]) => ({ name, color })) } }
      : { [p.type]: {} }
  }
  return out
}

function createDatabase(k: Key, page: string) {
  const db = api("v1/databases", "POST", {
    parent: { type: "page_id", page_id: page },
    title: text(declared[k].name),
    is_inline: true,
    initial_data_source: { properties: newColumns(k) },
  })
  const ids = { database: db.id as string, dataSource: db.data_sources[0].id as string }
  if (k === "tasks") {
    // "Depends on" points at Tasks itself. Notion adds the reverse side, which we name "Holds up".
    const relation = col("tasks", "dependsOn")
    const ds = api(`v1/data_sources/${ids.dataSource}`, "PATCH", {
      properties: { [relation]: { relation: { data_source_id: ids.dataSource, type: "dual_property", dual_property: {} } } },
    })
    const back = Object.values<any>(ds.properties).find((p) => p.type === "relation" && p.name !== relation)
    if (back) api(`v1/data_sources/${ids.dataSource}`, "PATCH", { properties: { [back.id]: { name: HOLDS_UP } } })
  }
  console.log(`Created "${declared[k].name}" (data source ${ids.dataSource})`)
  return ids
}

function resolve(): Ids {
  const saved = savedIds()
  const env: Record<Key, string | undefined> = { tasks: process.env.TASKS_DATA_SOURCE_ID, changes: process.env.CHANGES_DATA_SOURCE_ID }
  const page = process.env.NOTION_PARENT_PAGE_ID
  const ids = {} as Ids
  for (const k of SOURCES) {
    const given = env[k]?.trim()
    if (given) {
      const ds = api(`v1/data_sources/${given}`)
      ids[k] = { database: ds.parent?.database_id ?? "", dataSource: ds.id }
    } else if (saved[k]) ids[k] = saved[k]!
    else if (page) ids[k] = createDatabase(k, page)
    else
      fail(
        `No ${declared[k].name} database yet. Either name a page to create it on:\n` +
          `  NOTION_PARENT_PAGE_ID=<page id> npm run setup\n` +
          `or reuse an existing database by its data source id:\n` +
          `  ${k.toUpperCase()}_DATA_SOURCE_ID=<data source id> npm run setup\n` +
          `(ntn datasources resolve <database id> prints a database's data source id.)`,
      )
  }
  writeFileSync(IDS_FILE, JSON.stringify(ids, null, 2) + "\n")
  return ids
}

// ---- 2. Check every declared column, and map keys to column ids ----

function check(ids: Ids): Record<Key, Record<string, string>> {
  const problems: string[] = []
  const propertyIds = {} as Record<Key, Record<string, string>>
  for (const k of SOURCES) {
    const source = api(`v1/data_sources/${ids[k].dataSource}`)
    const title = plain(source.title ?? []) || declared[k].name
    propertyIds[k] = {}
    for (const [key, p] of Object.entries(declared[k].properties)) {
      const have = source.properties[p.name]
      if (!have) problems.push(`${title}: no column "${p.name}" (${p.type}).`)
      else if (have.type !== p.type) problems.push(`${title}: "${p.name}" is ${have.type}, needs to be ${p.type}.`)
      else {
        propertyIds[k][key] = have.id
        if (p.type === "relation" && have.relation?.data_source_id?.replaceAll("-", "") !== ids.tasks.dataSource.replaceAll("-", ""))
          problems.push(`${title}: "${p.name}" must be a relation to ${declared.tasks.name} itself.`)
      }
    }
    for (const [key, wanted] of Object.entries(OPTIONS[k])) {
      const have = source.properties[col(k, key)]
      if (have?.type !== "select") continue
      const missing = wanted.filter(([name]) => !have.select.options.some((o: any) => o.name === name))
      if (!missing.length) continue
      if (addOptions) {
        api(`v1/data_sources/${ids[k].dataSource}`, "PATCH", {
          properties: { [have.id]: { select: { options: [...have.select.options.map((o: any) => ({ id: o.id, name: o.name, color: o.color })), ...missing.map(([name, color]) => ({ name, color }))] } } },
        })
        console.log(`${title}: added ${missing.map(([n]) => `"${n}"`).join(", ")} to "${have.name}"`)
      } else problems.push(`${title}: "${have.name}" needs the options ${missing.map(([n]) => `"${n}"`).join(", ")}. Add them, or run again with --add-options.`)
    }
  }
  if (problems.length) fail(`The databases don't match the manifest in src/index.ts:\n  ${problems.join("\n  ")}\nAdd or rename the columns in Notion, or change the names in src/index.ts (then deploy again).`)
  console.log("Both databases have every column the blocks need.")
  return propertyIds
}

// ---- 3. Bind the deployed block definitions to the data sources ----

function bind(ids: Ids, propertyIds: Record<Key, Record<string, string>>) {
  if (!existsSync(`${ROOT}workers.json`)) {
    console.log("\nNot deployed yet, so nothing to bind. Run `ntn workers deploy --name <name>` in this folder, then `npm run setup` again.")
    return
  }
  const deployed: any[] = JSON.parse(ntn(["workers", "capabilities", "list", "--json"]))
  for (const c of capabilities) {
    const definition = deployed.find((d) => d.key === c.key)?.state?.definitionId
    if (!definition) {
      console.log(`${c.key}: not in the deployed Worker yet. Run \`ntn workers deploy\`, then setup again.`)
      process.exitCode = 1
      continue
    }
    const data_sources = Object.keys(c.dataSources).map((key) => ({
      key, data_source_id: ids[key as Key].dataSource, property_ids_by_key: propertyIds[key as Key],
    }))
    api(`v1/custom_block_definitions/${definition}`, "PATCH", { data_sources })
    // Read it back: a success response doesn't prove the binding is what we sent.
    const now: any[] = api(`v1/custom_block_definitions/${definition}`).data_sources ?? []
    const same = (a = "", b = "") => decodeURIComponent(a) === decodeURIComponent(b)
    const ok = data_sources.every((d) => now.some((n) => n.key === d.key && same(n.data_source_id.replaceAll("-", ""), d.data_source_id.replaceAll("-", ""))
      && Object.entries(d.property_ids_by_key).every(([k, v]) => same(n.property_ids_by_key?.[k], v))))
    console.log(`${c.key}: ${ok ? "bound" : "NOT bound as expected, check the definition"} (${data_sources.map((d) => d.key).join(", ")})`)
    if (!ok) process.exitCode = 1
  }
}

// ---- 4. Optional: the sample project ----

function seedTasks(ids: Ids) {
  const tasks = ids.tasks.dataSource
  const existing = api(`v1/data_sources/${tasks}/query`, "POST", { page_size: 1 })
  if (existing.results.length) return console.log(`\n${declared.tasks.name} already has rows, so the sample project wasn't added.`)
  const rows = seedRows()
  // Phase and Owner options for the sample, added next to whatever options are there already.
  const schema = api(`v1/data_sources/${tasks}`).properties
  const add: Record<string, object> = {}
  for (const key of ["phase", "owner"] as const) {
    if (!(key in declared.tasks.properties)) continue
    const have = schema[col("tasks", key)]
    const missing = [...new Set(rows.map((r) => r[key]))].filter((n) => !have.select.options.some((o: any) => o.name === n))
    if (missing.length) add[have.id] = { select: { options: [...have.select.options.map((o: any) => ({ id: o.id, name: o.name, color: o.color })), ...missing.map((name) => ({ name }))] } }
  }
  if (Object.keys(add).length) api(`v1/data_sources/${tasks}`, "PATCH", { properties: add })

  const pageOf = new Map<string, string>()
  const has = (key: string) => key in declared.tasks.properties
  for (const r of rows) {
    const values: Record<string, object> = {
      title: { title: text(r.title) },
      ref: { rich_text: text(r.ref) },
      phase: { select: { name: r.phase } },
      owner: { select: { name: r.owner } },
      status: { select: { name: r.status } },
      dates: { date: { start: r.start, end: r.end } },
      milestone: { checkbox: r.milestone },
      notes: { rich_text: r.notes ? text(r.notes) : [] },
    }
    // Only the columns your manifest declares: optional ones you removed are skipped.
    const properties = Object.fromEntries(Object.entries(values).filter(([key]) => has(key)).map(([key, v]) => [col("tasks", key), v]))
    const page = api("v1/pages", "POST", { parent: { type: "data_source_id", data_source_id: tasks }, properties })
    pageOf.set(r.ref, page.id)
    if (process.stdout.isTTY) process.stdout.write(`\rAdded ${pageOf.size} of ${rows.length} tasks`)
  }
  for (const r of rows.filter((x) => x.dependsOn.length))
    api(`v1/pages/${pageOf.get(r.ref)}`, "PATCH", {
      properties: { [col("tasks", "dependsOn")]: { relation: r.dependsOn.map((ref) => ({ id: pageOf.get(ref)! })) } },
    })
  console.log(`\nAdded ${rows.length} sample tasks and linked their dependencies.`)
}

try {
  const ids = resolve()
  const propertyIds = check(ids)
  bind(ids, propertyIds)
  if (seed) seedTasks(ids)
  console.log(`\nIds saved in .notion-ids.json:\n  TASKS_DATA_SOURCE_ID=${ids.tasks.dataSource}\n  CHANGES_DATA_SOURCE_ID=${ids.changes.dataSource}`)
} catch (e) {
  fail(e instanceof Error ? e.message : String(e))
}
