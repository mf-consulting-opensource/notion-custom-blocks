// Small helpers around your own `ntn` login. Every Notion call in the scripts goes through here.
// This file is identical in the Today, Energy, Grove and Daylight block folders.
import { execFileSync } from "node:child_process"
import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { fileURLToPath } from "node:url"

export const root = fileURLToPath(new URL("..", import.meta.url))
const idsFile = root + ".notion-ids.json"

/** Ids this folder has created or been given. Git-ignored, local only. */
export const ids = existsSync(idsFile) ? JSON.parse(readFileSync(idsFile, "utf8")) : {}
export const saveIds = () => writeFileSync(idsFile, JSON.stringify(ids, null, 2) + "\n")

export function ntn(args, input = "") {
  try {
    return execFileSync("ntn", args, { cwd: root, encoding: "utf8", input, maxBuffer: 1 << 26, stdio: ["pipe", "pipe", "pipe"] })
  } catch (e) {
    if (e.code === "ENOENT") throw new Error("The `ntn` CLI is not installed or not on your PATH. Install it and run `ntn login` first.")
    throw new Error(`ntn ${args.slice(0, 2).join(" ")} failed: ${(e.stderr || e.stdout || e.message).toString().trim()}`)
  }
}

export function api(method, path, body) {
  const args = ["api", path, "-X", method]
  if (body) args.push("-d", "@-")
  return JSON.parse(ntn(args, body ? JSON.stringify(body) : ""))
}

/** Every row of a data source, following pagination. */
export function allRows(dataSourceId) {
  const rows = []
  let start_cursor
  do {
    const r = api("POST", `v1/data_sources/${dataSourceId}/query`, { page_size: 100, start_cursor })
    rows.push(...r.results)
    start_cursor = r.has_more ? r.next_cursor : undefined
  } while (start_cursor)
  return rows
}

/** Today as YYYY-MM-DD in this computer's time zone. */
export const localDay = (d = new Date()) => new Intl.DateTimeFormat("en-CA").format(d)

export const text = (s) => [{ type: "text", text: { content: s } }]
export const plain = (items = []) => items.map((t) => t.plain_text ?? t.text?.content ?? "").join("")

/** Accepts a data source id, or a database id with exactly one data source. */
export function resolveDataSource(id, label) {
  try {
    return api("GET", `v1/data_sources/${id}`)
  } catch {
    let db
    try {
      db = api("GET", `v1/databases/${id}`)
    } catch {
      throw new Error(`${label}: no data source or database "${id}" that your ntn login can see. Check the id and that the database is shared with you.`)
    }
    if (db.data_sources?.length !== 1) throw new Error(`${label}: database "${id}" has ${db.data_sources?.length ?? 0} data sources. Pass the data source id instead.`)
    return api("GET", `v1/data_sources/${db.data_sources[0].id}`)
  }
}

/** Creates a database on a page with one data source holding `properties` ({ name: { type: config } }). */
export function createDatabase(parentPageId, title, properties) {
  const name = text(title)
  const db = api("POST", "v1/databases", {
    parent: { type: "page_id", page_id: parentPageId },
    is_inline: true,
    title: name,
    initial_data_source: { title: name, properties },
  })
  return { database: db.id, dataSource: db.data_sources[0].id }
}

/**
 * Checks that a data source has every property the manifest declares, with the right type.
 * Missing properties are added (never renamed, retyped or removed) unless `check` is set.
 * Select options the block writes are added when missing. Returns the binding for the definition.
 *
 * @param key        the data source key in src/manifest.ts ("tasks", "grove")
 * @param source     the data source as returned by GET v1/data_sources/<id>
 * @param declared   the manifest's data source declaration
 * @param defaults   { [propertyKey]: { config } } settings for a property setup creates
 * @param options    { written: { [propertyKey]: string[] }, status: string[], relations: { [propertyKey]: dataSourceId } }
 */
export function prepareDataSource({ key, source, declared, defaults, check, options = {} }) {
  const label = `${declared.name} (${source.id})`
  let props = source.properties
  const wrong = [], missing = []
  for (const [k, d] of Object.entries(declared.properties)) {
    const found = props[d.name]
    if (!found) missing.push([k, d])
    else if (found.type !== d.type) wrong.push(`"${d.name}" is ${found.type}, should be ${d.type}`)
    else if (d.type === "relation" && options.relations?.[k] && found.relation.data_source_id.replaceAll("-", "") !== options.relations[k].replaceAll("-", ""))
      wrong.push(`"${d.name}" points at data source ${found.relation.data_source_id}, should point at ${options.relations[k]}`)
  }
  if (wrong.length) throw new Error(`${label}: ${wrong.join("; ")}. Fix these in Notion, or rename the property in src/manifest.ts to one of the right type.`)
  if (missing.length) {
    const list = missing.map(([, d]) => `"${d.name}" (${d.type})`).join(", ")
    if (check) throw new Error(`${label} is missing: ${list}. Run setup without --check to add them, or add them in Notion.`)
    const add = Object.fromEntries(missing.map(([k, d]) => [d.name, { [d.type]: defaults[k]?.config ?? {} }]))
    props = api("PATCH", `v1/data_sources/${source.id}`, { properties: add }).properties
    console.log(`${declared.name}: added ${list}`)
  }

  for (const [k, names] of Object.entries(options.written ?? {})) {
    const d = declared.properties[k]
    if (!d) continue
    const have = props[d.name].select.options
    const lacking = names.filter((n) => !have.some((o) => o.name === n))
    if (!lacking.length) continue
    if (check) { console.log(`${declared.name}: "${d.name}" lacks the options ${lacking.join(", ")} (setup adds them)`); continue }
    const wanted = defaults[k]?.config?.options ?? []
    const next = [...have.map(({ name, color }) => ({ name, color })), ...lacking.map((n) => wanted.find((o) => o.name === n) ?? { name: n })]
    props = api("PATCH", `v1/data_sources/${source.id}`, { properties: { [d.name]: { select: { options: next } } } }).properties
    console.log(`${declared.name}: added the options ${lacking.join(", ")} to "${d.name}"`)
  }

  const statusKey = Object.keys(declared.properties).find((k) => declared.properties[k].type === "status")
  if (statusKey && options.status) {
    const have = props[declared.properties[statusKey].name].status.options.map((o) => o.name)
    const lacking = options.status.filter((n) => !have.includes(n))
    if (lacking.length) console.warn(`Warning: "${declared.properties[statusKey].name}" has no option ${lacking.map((n) => `"${n}"`).join(", ")}. The block writes these names. Add them in Notion (the API cannot add status options).`)
  }

  const property_ids_by_key = Object.fromEntries(Object.entries(declared.properties).map(([k, d]) => [k, props[d.name].id]))
  return { props, binding: { key, data_source_id: source.id, property_ids_by_key } }
}

/** The definition id of a deployed custom block, or null if this folder has not been deployed yet. */
export function definitionId(capabilityKey) {
  if (!existsSync(root + "workers.json")) return null
  const caps = JSON.parse(ntn(["workers", "capabilities", "list", "--json"]))
  return caps.find((c) => c.key === capabilityKey)?.state?.definitionId ?? null
}

/** Sets the definition's default bindings. The array replaces every binding, so pass all of them. */
export function bind(definition, bindings) {
  return api("PATCH", `v1/custom_block_definitions/${definition}`, { data_sources: bindings })
}

/** Reads `--flag` style arguments and the environment. */
export const flag = (name) => process.argv.includes(`--${name}`)

// Show setup problems as one readable line instead of a stack trace.
process.on("uncaughtException", (e) => {
  console.error(`\n${e.message}`)
  process.exit(1)
})
