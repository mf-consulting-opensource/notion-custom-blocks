// Small helpers for the setup and seed scripts. Everything goes through your own `ntn` login.
import { execFile } from "node:child_process"
import { existsSync, readFileSync, writeFileSync } from "node:fs"

export const root = new URL("../", import.meta.url).pathname
export const slug = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).name

// Ids this folder needs between runs. Git-ignored: it describes your workspace, not the code.
const IDS = new URL("../.notion-ids.json", import.meta.url)
export const ids = existsSync(IDS) ? JSON.parse(readFileSync(IDS, "utf8")) : {}
export const saveIds = () => writeFileSync(IDS, JSON.stringify(ids, null, 2) + "\n")

export const fail = message => {
  console.error(`\n${message}\n`)
  process.exit(1)
}

/** Runs `ntn` from this folder, so `ntn workers …` finds this folder's workers.json. */
export const ntn = args => new Promise((resolve, reject) => {
  const child = execFile("ntn", args, { cwd: root, encoding: "utf8", maxBuffer: 5e7 }, (err, out, stderr) =>
    err ? reject(new Error(`ntn ${args.slice(0, 3).join(" ")}: ${(stderr || out || err.message).trim()}`)) : resolve(out))
  child.stdin.end("")
})

export async function api(path, method = "GET", body) {
  const args = ["api", path, "-X", method]
  if (body) args.push("-d", JSON.stringify(body))
  return JSON.parse(await ntn(args))
}

export async function queryAll(dataSourceId) {
  const rows = []
  let cursor
  do {
    const r = await api(`v1/data_sources/${dataSourceId}/query`, "POST", { page_size: 100, ...(cursor ? { start_cursor: cursor } : {}) })
    rows.push(...r.results)
    cursor = r.has_more ? r.next_cursor : null
  } while (cursor)
  return rows
}

export async function pool(items, size, fn) {
  const queue = items.map((item, i) => [item, i])
  await Promise.all(Array.from({ length: size }, async () => {
    while (queue.length) {
      const [item, i] = queue.shift()
      await fn(item, i)
    }
  }))
}

export const sameId = id => id?.replace(/-/g, "").toLowerCase() ?? null
export const plainText = prop => (prop?.[prop.type] ?? []).map(t => t.plain_text).join("")

/** Property values for page writes. */
export const p = {
  title: t => ({ title: [{ text: { content: t } }] }),
  rich_text: t => ({ rich_text: t ? [{ text: { content: t } }] : [] }),
  number: n => ({ number: n }),
  select: n => ({ select: { name: n } }),
  date: d => ({ date: d ? { start: d } : null }),
  relation: id => ({ relation: [{ id }] }),
}

/** Same rule as rollup.ts progressOf, for the sample check-ins. */
export const progressOf = (start, target, actual) =>
  Math.floor(Math.min(100, Math.max(0, ((actual - start) / (target - start)) * 100)) + 0.5 + 1e-9)
