#!/usr/bin/env node
// Sets up the Runs database for BACKLOG and binds the deployed block to it. Uses your own `ntn` login.
//
//   NOTION_PARENT_PAGE_ID=<page id> npm run setup       creates "Runs" on that page
//   RUNS_DATA_SOURCE_ID=<data source id> npm run setup   reuses a database you already have
//   npm run setup                                       re-runs with the ids saved in .notion-ids.json
//   add --seed (or use `npm run seed`)                   also adds seven invented runs for the board
//
// Safe to re-run. Ids go to .notion-ids.json (git-ignored).
import { execFileSync } from "node:child_process"
import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { BLOCK_KEY, RUNS_DATA_SOURCE } from "../src/manifest.ts"

const root = fileURLToPath(new URL("..", import.meta.url))
const idsFile = root + ".notion-ids.json"
const ids = existsSync(idsFile) ? JSON.parse(readFileSync(idsFile, "utf8")) : {}
const saveIds = () => writeFileSync(idsFile, JSON.stringify(ids, null, 2) + "\n")
const seed = process.argv.includes("--seed")
const P = RUNS_DATA_SOURCE.properties

// Invented players. The level has 13 enemies and 1 secret; the last run never reached the lift.
const TOTALS = { kills: 13, secrets: 1 }
const SAMPLE_RUNS = [
  { player: "Ada Quill", time: 128.4, kills: 13, secrets: 1, finished: true },
  { player: "Bram Tansy", time: 141.0, kills: 12, secrets: 1, finished: true },
  { player: "Corin Vale", time: 176.9, kills: 13, secrets: 0, finished: true },
  { player: "Dot Merriweather", time: 203.3, kills: 11, secrets: 1, finished: true },
  { player: "Eli Fenn", time: 251.7, kills: 9, secrets: 0, finished: true },
  { player: "Faye Okafor", time: 298.2, kills: 13, secrets: 1, finished: true },
  { player: "Gus Lindqvist", time: 88.3, kills: 4, secrets: 0, finished: false },
]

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

// 1. The database: reuse one you name, reuse the saved one, or create one.
if (process.env.RUNS_DATA_SOURCE_ID) {
  ids.dataSource = process.env.RUNS_DATA_SOURCE_ID
  saveIds()
} else if (!ids.dataSource) {
  const parent = process.env.NOTION_PARENT_PAGE_ID
  if (!parent) {
    fail(
      "Tell me where the runs live:\n" +
        "  NOTION_PARENT_PAGE_ID=<page id> npm run setup       to create a Runs database on that page, or\n" +
        "  RUNS_DATA_SOURCE_ID=<data source id> npm run setup   to use a database you already have.",
    )
  }
  const schema = {}
  for (const p of Object.values(P)) schema[p.name] = { [p.type]: {} }
  const db = api("POST", "v1/databases", {
    parent: { type: "page_id", page_id: parent },
    is_inline: true,
    icon: RUNS_DATA_SOURCE.icon,
    title: text(RUNS_DATA_SOURCE.name),
    initial_data_source: { title: text(RUNS_DATA_SOURCE.name), properties: schema },
  })
  ids.database = db.id
  ids.dataSource = db.data_sources[0].id
  saveIds()
  console.log(`created "${RUNS_DATA_SOURCE.name}" (data source ${ids.dataSource})`)

  // Sort the default view by time, so the table reads as a best-times board. Cosmetic: a failure is only a warning.
  try {
    const view = api("GET", `v1/views?database_id=${ids.database}`).results[0].id
    api("PATCH", `v1/views/${view}`, { name: "Best times", sorts: [{ property: P.time.name, direction: "ascending" }] })
  } catch {
    console.warn("could not sort the table view by time; sort it by hand if you like")
  }
}

// 2. Check every property the manifest declares.
const source = api("GET", `v1/data_sources/${ids.dataSource}`)
const problems = []
const property_ids_by_key = {}
for (const [key, want] of Object.entries(P)) {
  const found = source.properties[want.name]
  if (!found) problems.push(`missing property "${want.name}" (${want.type})`)
  else if (found.type !== want.type) problems.push(`"${want.name}" is ${found.type}, should be ${want.type}`)
  else property_ids_by_key[key] = found.id
}
if (problems.length) {
  fail(
    `The data source ${ids.dataSource} doesn't fit the block:\n  - ${problems.join("\n  - ")}\n` +
      "Add or retype those properties, or rename them in src/manifest.ts to match yours (then redeploy).",
  )
}
console.log(`checked all ${Object.keys(P).length} properties: ok`)

// 3. Sample runs with --seed, skipping players already there.
if (seed) {
  const rows = []
  let start_cursor
  do {
    const page = api("POST", `v1/data_sources/${ids.dataSource}/query`, { page_size: 100, start_cursor })
    rows.push(...page.results)
    start_cursor = page.has_more ? page.next_cursor : undefined
  } while (start_cursor)
  const names = new Set(rows.map(row => row.properties[P.player.name].title.map(t => t.plain_text).join("")))
  let added = 0
  SAMPLE_RUNS.forEach((r, i) => {
    if (names.has(r.player)) return
    api("POST", "v1/pages", {
      parent: { type: "data_source_id", data_source_id: ids.dataSource },
      properties: {
        [P.player.name]: { title: text(r.player) },
        [P.time.name]: { number: r.time },
        [P.kills.name]: { number: r.kills },
        [P.killsTotal.name]: { number: TOTALS.kills },
        [P.secrets.name]: { number: r.secrets },
        [P.secretsTotal.name]: { number: TOTALS.secrets },
        [P.finished.name]: { checkbox: r.finished },
        [P.autopilot.name]: { checkbox: false },
        [P.playedAt.name]: { date: { start: new Date(Date.UTC(2026, 0, 10 + i, 9 + i, 15)).toISOString() } },
        [P.runKey.name]: { rich_text: text(`sample-${i}`) },
      },
    })
    added++
  })
  console.log(`added ${added} sample run(s)`)
}

// 4. Bind the deployed block definition to the data source.
if (!existsSync(root + "workers.json")) {
  fail("The database is ready, but the Worker isn't deployed from this folder yet.\nRun `ntn workers deploy --name backlog`, then `npm run setup` again to bind the block.")
}
const listed = JSON.parse(ntn(["workers", "capabilities", "list", "--json"]))
const definitionId = (Array.isArray(listed) ? listed : listed.capabilities).find(c => c.key === BLOCK_KEY)?.state?.definitionId
if (!definitionId) fail(`No deployed "${BLOCK_KEY}" block found. Run \`ntn workers deploy\` from this folder first.`)
api("PATCH", `v1/custom_block_definitions/${definitionId}`, {
  data_sources: [{ key: "runs", data_source_id: ids.dataSource, property_ids_by_key }],
})

// Read the binding back where the API allows it: a success response alone doesn't prove it applied.
let definition
try {
  definition = api("GET", `v1/custom_block_definitions/${definitionId}`)
} catch {
  console.warn("could not read the definition back; open the block in Notion to confirm it shows the board")
}
const bound = definition?.data_sources?.find(d => d.key === "runs")
if (definition && bound?.data_source_id?.replaceAll("-", "") !== ids.dataSource.replaceAll("-", "")) {
  fail(`Bound the definition, but reading it back shows ${JSON.stringify(definition.data_sources)}. Check it by hand.`)
}
ids.definition = definitionId
saveIds()
console.log(`bound the "${BLOCK_KEY}" block to the runs data source. Add it as a custom page: /custom, Custom page, BACKLOG.`)
