// npm run setup            Creates or checks the three databases, then binds the deployed block to them.
// npm run setup -- --seed  Same, then adds the sample rows (see scripts/seed.ts).
//
// Where the databases come from, per database:
//   DOCUMENTS_DATA_SOURCE_ID, LINE_ITEMS_DATA_SOURCE_ID, CLAUSES_DATA_SOURCE_ID   reuse an existing data source
//   NOTION_PARENT_PAGE_ID                                                         create the missing ones on this page
// The ids end up in .notion-ids.json (git-ignored), so running it again reuses them.
// Deploy the Worker first (`ntn workers deploy`): binding needs the block definition that deploy creates.
import { PDF_STATUSES, SOURCES, type SourceKey } from "../src/shared/schema.ts"
import { api, ntn, readIdsIfAny, writeIds, type Ids } from "./lib/notion.ts"

const BLOCK_KEY = "documents" // the key in src/index.ts
const ENV: Record<SourceKey, string> = { documents: "DOCUMENTS_DATA_SOURCE_ID", lines: "LINE_ITEMS_DATA_SOURCE_ID", clauses: "CLAUSES_DATA_SOURCE_ID" }
const KEYS = Object.keys(SOURCES) as SourceKey[] // documents first: the other two relate to it
const MONEY = new Set(["net", "tax", "total", "fee", "unitPrice", "amount"])
const OPTIONS: Partial<Record<SourceKey, Record<string, { name: string; color: string }[]>>> = {
  documents: {
    type: [{ name: "Invoice", color: "blue" }, { name: "Contract", color: "red" }],
    currency: ["EUR", "USD", "GBP"].map((name) => ({ name, color: "default" })),
    pdfStatus: PDF_STATUSES.map((name, i) => ({ name, color: ["gray", "yellow", "orange", "green", "red"][i]! })),
  },
}
// Columns shown first in the tables this script creates. The other properties stay on the row, hidden.
const COLUMNS: Record<SourceKey, [string, number][]> = {
  documents: [["title", 290], ["number", 130], ["net", 105], ["tax", 105], ["total", 110], ["pdf", 190], ["pdfStatus", 120]],
  lines: [["item", 260], ["quantity", 95], ["unit", 90], ["unitPrice", 110], ["amount", 110], ["document", 260]],
  clauses: [["title", 230], ["included", 90], ["text", 460], ["document", 240]],
}

const bare = (id: string) => id.replaceAll("-", "")
const stored = readIdsIfAny()
const dataSources = { ...(stored.dataSources ?? {}) } as Ids["dataSources"]
for (const key of KEYS) if (process.env[ENV[key]]) dataSources[key] = process.env[ENV[key]]!
const parent = process.env.NOTION_PARENT_PAGE_ID
const created = new Map<SourceKey, string>() // data source key -> database id

// 1. Create what is missing.
for (const key of KEYS) {
  if (dataSources[key]) continue
  if (!parent) {
    console.error(`No data source for "${SOURCES[key].name}". Set ${ENV[key]}=<id> to reuse one, or NOTION_PARENT_PAGE_ID=<page id> to create it.`)
    process.exit(1)
  }
  const { name, icon, properties } = SOURCES[key]
  const schema: Record<string, unknown> = {}
  for (const [k, p] of Object.entries(properties)) {
    schema[p.name] =
      p.type === "select" ? { select: { options: OPTIONS[key]?.[k] ?? [] } }
      : p.type === "number" ? { number: { format: MONEY.has(k) ? "number_with_commas" : "number" } }
      : p.type === "relation" ? { relation: { data_source_id: dataSources.documents, type: "single_property", single_property: {} } }
      : { [p.type]: {} }
  }
  const db = await api("POST", "v1/databases", {
    parent: { type: "page_id", page_id: parent }, is_inline: true, icon,
    title: [{ type: "text", text: { content: name } }],
    initial_data_source: { title: [{ type: "text", text: { content: name } }], properties: schema },
  })
  dataSources[key] = db.data_sources[0].id
  created.set(key, db.id)
  writeIds({ ...stored, dataSources })
  console.log(`created ${name}`)
}

// 2. Check every declared property, on created and reused databases alike.
const problems: string[] = []
const bindings: { key: SourceKey; data_source_id: string; property_ids_by_key: Record<string, string> }[] = []
for (const key of KEYS) {
  const source = await api("GET", `v1/data_sources/${dataSources[key]}`)
  const label = `${SOURCES[key].name} (${ENV[key]})`
  const property_ids_by_key: Record<string, string> = {}
  for (const [k, p] of Object.entries(SOURCES[key].properties)) {
    const found = source.properties[p.name]
    if (!found) { problems.push(`${label}: missing ${p.type} property "${p.name}"`); continue }
    if (found.type !== p.type) { problems.push(`${label}: "${p.name}" is ${found.type}, needs to be ${p.type}`); continue }
    if (p.type === "relation" && bare(found.relation?.data_source_id ?? "") !== bare(dataSources.documents))
      problems.push(`${label}: "${p.name}" must relate to the Documents data source`)
    for (const option of OPTIONS[key]?.[k] ?? [])
      if (!found.select?.options?.some((o: { name: string }) => o.name === option.name))
        console.warn(`note: ${label}: "${p.name}" has no option "${option.name}". Add it, or the block can't set it.`)
    property_ids_by_key[k] = found.id
  }
  bindings.push({ key, data_source_id: dataSources[key], property_ids_by_key })
}
if (problems.length) {
  console.error(`These databases don't match src/shared/schema.ts:\n  ${problems.join("\n  ")}\nAdd or rename the properties in Notion, or change the names in src/shared/schema.ts and deploy again.`)
  process.exit(1)
}

// 3. Bind the deployed block definition to the data sources.
let caps: { key: string; state?: { definitionId?: string } }[]
try {
  caps = JSON.parse(await ntn(["workers", "capabilities", "list", "--json"]))
} catch (e) {
  console.error(`Couldn't read the Worker's capabilities. Run \`ntn workers deploy\` in this folder first.\n${(e as Error).message}`)
  process.exit(1)
}
const definitionId = caps.find((c) => c.key === BLOCK_KEY)?.state?.definitionId
if (!definitionId) {
  console.error(`The deployed Worker has no custom block "${BLOCK_KEY}". Run \`ntn workers deploy\` in this folder first.`)
  process.exit(1)
}
await api("PATCH", `v1/custom_block_definitions/${definitionId}`, { data_sources: bindings })
writeIds({ ...stored, definitionId, dataSources })
console.log(`bound ${bindings.map((b) => `${b.key} (${Object.keys(b.property_ids_by_key).length} properties)`).join(", ")}`)

// 4. Tidy the tables this script created: the useful columns first, sorted. Cosmetic, so a failure only logs.
for (const [key, database] of created) {
  const id = bindings.find((b) => b.key === key)!.property_ids_by_key
  const shown = COLUMNS[key].map(([k, width]) => ({ property_id: id[k], visible: true, width }))
  const hidden = Object.keys(id).filter((k) => !COLUMNS[key].some(([c]) => c === k)).map((k) => ({ property_id: id[k], visible: false }))
  const p = SOURCES[key].properties as Record<string, { name: string }>
  await api("GET", `v1/views?database_id=${database}`)
    .then((views) => api("PATCH", `v1/views/${views.results[0].id}`, {
      configuration: { type: "table", properties: [...shown, ...hidden] },
      sorts: key === "documents"
        ? [{ property: p.number!.name, direction: "ascending" }]
        : [{ property: p.document!.name, direction: "ascending" }, { property: p.position!.name, direction: "ascending" }],
    }))
    .catch((e: Error) => console.log(`${key} view not changed: ${e.message.slice(0, 160)}`))
}

if (process.argv.includes("--seed")) await import("./seed.ts")
