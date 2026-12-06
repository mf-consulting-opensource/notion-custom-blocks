#!/usr/bin/env node
// Sets up the Scores database for Wick and binds the deployed block to it. Uses your own `ntn` login.
//
//   NOTION_PARENT_PAGE_ID=<page id> npm run setup      creates "Scores" on that page
//   SCORES_DATA_SOURCE_ID=<data source id> npm run setup   reuses a database you already have
//   npm run setup                                     re-runs with the ids saved in .notion-ids.json
//   add --seed (or use `npm run seed`)                 also adds five invented rival rows
//
// Safe to re-run. Ids go to .notion-ids.json (git-ignored).
import { execFileSync } from "node:child_process"
import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { BLOCK_KEY, SCORES_DATA_SOURCE } from "../src/manifest.ts"

const root = fileURLToPath(new URL("..", import.meta.url))
const idsFile = root + ".notion-ids.json"
const ids = existsSync(idsFile) ? JSON.parse(readFileSync(idsFile, "utf8")) : {}
const saveIds = () => writeFileSync(idsFile, JSON.stringify(ids, null, 2) + "\n")
const seed = process.argv.includes("--seed")
const P = SCORES_DATA_SOURCE.properties

const RIVALS = [
  { pilot: "Odile Farrow", lit: 24, on: "2026-01-10" },
  { pilot: "Bram Tansy", lit: 16, on: "2026-01-12" },
  { pilot: "Ines Quill", lit: 9, on: "2026-01-13" },
  { pilot: "Teodor Lark", lit: 5, on: "2026-01-11" },
  { pilot: "Mabel Thrift", lit: 2, on: "2026-01-14" },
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
if (process.env.SCORES_DATA_SOURCE_ID) {
  ids.dataSource = process.env.SCORES_DATA_SOURCE_ID
  saveIds()
} else if (!ids.dataSource) {
  const parent = process.env.NOTION_PARENT_PAGE_ID
  if (!parent) {
    fail(
      "Tell me where the scores live:\n" +
        "  NOTION_PARENT_PAGE_ID=<page id> npm run setup     to create a Scores database on that page, or\n" +
        "  SCORES_DATA_SOURCE_ID=<data source id> npm run setup   to use a database you already have.",
    )
  }
  const db = api("POST", "v1/databases", {
    parent: { type: "page_id", page_id: parent },
    is_inline: true,
    icon: SCORES_DATA_SOURCE.icon,
    title: text(SCORES_DATA_SOURCE.name),
    initial_data_source: {
      title: text(SCORES_DATA_SOURCE.name),
      properties: {
        [P.pilot.name]: { title: {} },
        [P.lit.name]: { number: {} },
        [P.setOn.name]: { date: {} },
        [P.role.name]: { select: { options: [{ name: "Player", color: "yellow" }, { name: "Rival", color: "gray" }] } },
      },
    },
  })
  ids.database = db.id
  ids.dataSource = db.data_sources[0].id
  saveIds()
  console.log(`created "${SCORES_DATA_SOURCE.name}" (data source ${ids.dataSource})`)

  // Sort the default view by score, so the table reads as a leaderboard. Cosmetic: a failure here is only a warning.
  try {
    const view = api("GET", `v1/views?database_id=${ids.database}`).results[0].id
    api("PATCH", `v1/views/${view}`, { name: "Leaderboard", sorts: [{ property: P.lit.name, direction: "descending" }] })
  } catch {
    console.warn("could not sort the table view by score; sort it by hand if you like")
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
const roleOptions = source.properties[P.role.name].select.options.map(o => o.name)
if (!roleOptions.includes("Player")) {
  console.warn(`note: "${P.role.name}" has no "Player" option yet. The block adds it when it first saves a score.`)
}
console.log(`checked "${P.pilot.name}", "${P.lit.name}", "${P.setOn.name}", "${P.role.name}": ok`)

// 3. Seed rows: the player's row always (if missing), invented rivals with --seed.
function allRows() {
  const rows = []
  let start_cursor
  do {
    const page = api("POST", `v1/data_sources/${ids.dataSource}/query`, { page_size: 100, start_cursor })
    rows.push(...page.results)
    start_cursor = page.has_more ? page.next_cursor : undefined
  } while (start_cursor)
  return rows
}
const rows = allRows()
const nameOf = row => row.properties[P.pilot.name].title.map(t => t.plain_text).join("")
const roleOf = row => row.properties[P.role.name].select?.name
const addRow = (pilot, lit, on, role) =>
  api("POST", "v1/pages", {
    parent: { type: "data_source_id", data_source_id: ids.dataSource },
    properties: {
      [P.pilot.name]: { title: text(pilot) },
      [P.lit.name]: { number: lit },
      [P.setOn.name]: { date: on ? { start: on } : null },
      [P.role.name]: { select: { name: role } },
    },
  })
if (!rows.some(row => roleOf(row) === "Player")) {
  addRow("You", 0, null, "Player")
  console.log(`added the "You" row`)
}
if (seed) {
  let added = 0
  for (const rival of RIVALS) {
    if (rows.some(row => nameOf(row) === rival.pilot)) continue
    addRow(rival.pilot, rival.lit, rival.on, "Rival")
    added++
  }
  console.log(`added ${added} sample rival row(s)`)
}

// 4. Bind the deployed block definition to the data source.
if (!existsSync(root + "workers.json")) {
  fail("The database is ready, but the Worker isn't deployed from this folder yet.\nRun `ntn workers deploy --name arcade`, then `npm run setup` again to bind the block.")
}
const listed = JSON.parse(ntn(["workers", "capabilities", "list", "--json"]))
const definitionId = (Array.isArray(listed) ? listed : listed.capabilities).find(c => c.key === BLOCK_KEY)?.state?.definitionId
if (!definitionId) fail(`No deployed "${BLOCK_KEY}" block found. Run \`ntn workers deploy\` from this folder first.`)
api("PATCH", `v1/custom_block_definitions/${definitionId}`, {
  data_sources: [{ key: "scores", data_source_id: ids.dataSource, property_ids_by_key }],
})

// Read the binding back where the API allows it: a success response alone doesn't prove it applied.
let definition
try {
  definition = api("GET", `v1/custom_block_definitions/${definitionId}`)
} catch {
  console.warn("could not read the definition back; open the block in Notion to confirm it shows the scores")
}
const bound = definition?.data_sources?.find(d => d.key === "scores")
if (definition && bound?.data_source_id?.replaceAll("-", "") !== ids.dataSource.replaceAll("-", "")) {
  fail(`Bound the definition, but reading it back shows ${JSON.stringify(definition.data_sources)}. Check it by hand.`)
}
ids.definition = definitionId
saveIds()
console.log(`bound the "${BLOCK_KEY}" block to the scores data source. Type /${BLOCK_KEY} on a page to add it.`)
