// Notion API access for the scripts, through your own `ntn` login (the CLI must be on your PATH and logged in).
import { spawn } from "node:child_process"
import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { plainRow, SOURCES, toValue, type Plain, type SourceKey } from "../../src/shared/schema.ts"

export const ROOT = new URL("../../", import.meta.url)
const IDS = new URL(".notion-ids.json", ROOT)

/** Written by `npm run setup`, git-ignored. */
export type Ids = { definitionId?: string; dataSources: Record<SourceKey, string> }
export function readIds(): Ids {
  if (!existsSync(IDS)) throw new Error("No .notion-ids.json yet. Run `npm run setup` first.")
  return JSON.parse(readFileSync(IDS, "utf8"))
}
export const readIdsIfAny = (): Partial<Ids> => (existsSync(IDS) ? JSON.parse(readFileSync(IDS, "utf8")) : {})
export const writeIds = (ids: Partial<Ids>): void => writeFileSync(IDS, `${JSON.stringify(ids, null, 2)}\n`)

export function ntn(args: string[], input?: Uint8Array | string): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn("ntn", args, { cwd: ROOT.pathname, stdio: ["pipe", "pipe", "pipe"] })
    let out = "", err = ""
    child.stdout.on("data", (d) => (out += d))
    child.stderr.on("data", (d) => (err += d))
    child.on("error", (e) => reject(new Error(`Couldn't run ntn (${e.message}). Install the Notion CLI and run \`ntn login\`.`)))
    child.on("close", (code) => (code === 0 ? resolve(out) : reject(new Error(`ntn ${args.slice(0, 4).join(" ")} failed: ${(err || out).slice(0, 600)}`))))
    child.stdin.on("error", () => {})
    child.stdin.end(input)
  })
}

export async function api<T = any>(method: string, path: string, body?: unknown): Promise<T> {
  const args = ["api", path, "-X", method, ...(body === undefined ? [] : ["-d", "@-"])]
  return JSON.parse(await ntn(args, body === undefined ? undefined : JSON.stringify(body)))
}

export type ApiPage = { id: string; properties: Record<string, unknown>; url: string; created_time: string }

export async function queryAll(dataSource: string, filter?: unknown): Promise<ApiPage[]> {
  const rows: ApiPage[] = []
  let cursor: string | undefined
  do {
    const page = await api("POST", `v1/data_sources/${dataSource}/query`, { page_size: 100, ...(filter ? { filter } : {}), ...(cursor ? { start_cursor: cursor } : {}) })
    rows.push(...page.results)
    cursor = page.has_more ? page.next_cursor : undefined
  } while (cursor)
  return rows
}

export const toPlain = (source: SourceKey, page: ApiPage) => plainRow(source, page.id, (_key, name) => page.properties[name])

export function properties(source: SourceKey, values: Record<string, Plain>): Record<string, unknown> {
  const names = SOURCES[source].properties as Record<string, { name: string }>
  return Object.fromEntries(Object.entries(values).map(([k, v]) => {
    const property = toValue(source, k, v)
    const rest = property.type === "rich_text" ? { type: property.type, rich_text: property.richText } : property
    return [names[k]!.name, rest]
  }))
}

/** Runs jobs a few at a time: enough to be quick, gentle on the rate limit. */
export async function pool<T, R>(items: T[], size: number, job: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = []
  let next = 0
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, async () => {
    while (next < items.length) { const i = next++; out[i] = await job(items[i]!) }
  }))
  return out
}
