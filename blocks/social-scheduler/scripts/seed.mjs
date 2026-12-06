#!/usr/bin/env node
// Adds the invented sample rows: 6 signals, 3 cuts, 2 mentions, 9 posts (published, queued,
// drafts). Times are relative to now, so the Week view has a queue with one free slot.
// Adds rows; it never deletes any. Run it on empty databases.
//
//   npm run seed          after npm run setup (reads the ids from .notion-ids.json)
import { execFileSync } from "node:child_process"
import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { DATA_SOURCES } from "../src/manifest.ts"
import { cutRow, mentionRow, postRow, signalRow } from "../seed/rows.ts"
import { seed } from "../seed/seed.ts"
import { api, ids, root } from "./notion.mjs"

/** Manifest keys → property names, so a renamed property in src/manifest.ts still seeds. */
const named = (k, props) => Object.fromEntries(Object.entries(props).map(([key, v]) => [DATA_SOURCES[k].properties[key].name, v]))

function upload(file) {
  const out = execFileSync("ntn", ["files", "create", "--filename", file, "--content-type", "image/png", "--json"], {
    cwd: root,
    input: readFileSync(`${root}seed/images/${file}`),
    encoding: "utf8",
    maxBuffer: 1 << 26,
  })
  return JSON.parse(out).id
}

export function seedAll(id) {
  const now = new Date()
  const s = seed(now)
  const create = (k, props) => api("POST", "v1/pages", { parent: { type: "data_source_id", data_source_id: id[k] }, properties: named(k, props) }).id
  const uploads = {}
  for (const f of new Set(s.posts.flatMap((p) => (p.image ? [p.image] : [])))) uploads[f] = upload(f)
  const refs = {}
  // Oldest first: lists sort by creation time.
  for (const x of [...s.signals].reverse()) refs[x.ref] = create("signals", signalRow(x, now))
  for (const x of [...s.cuts].reverse()) refs[x.ref] = create("cuts", cutRow(x))
  for (const x of s.mentions) create("mentions", mentionRow(x))
  for (const [i, x] of s.posts.entries()) create("posts", postRow(x, i, now, refs, uploads))
  console.log(`Seeded ${s.signals.length} signals, ${s.cuts.length} cuts, ${s.mentions.length} mentions and ${s.posts.length} posts.`)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const id = { posts: ids.postsDataSource, signals: ids.signalsDataSource, cuts: ids.cutsDataSource, mentions: ids.mentionsDataSource }
  if (Object.values(id).some((v) => !v)) throw new Error("No database ids in .notion-ids.json yet. Run npm run setup first.")
  seedAll(id)
}
