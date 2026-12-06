#!/usr/bin/env node
// Writes the git-ignored data/worker_tasks.json and data/worker_grove.json the local dev shell reads:
// the sample tasks dated today and the tree history. Local only, nothing reaches Notion.
// Then run: ntn workers customblocks dev
import { mkdirSync, writeFileSync } from "node:fs"
import { SPECIES } from "../blocks/grove/src/grove.ts"
import { seedTrees } from "../seed/trees.mjs"
import { GROVE_DATA_SOURCE, TASKS_DATA_SOURCE } from "../src/manifest.ts"
import { localDay } from "./notion.mjs"
import { SAMPLE_TASKS, TASKS_PROPERTIES, TASKS_STATUS_OPTIONS } from "./tasks-schema.mjs"

const today = localDay()
const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
const opts = (names) => names.map((name) => ({ id: name, name }))
const at = (day, time) => ({ start: `${day}T${time}`, timeZone: zone })
const schema = (declared, extra) => Object.fromEntries(Object.entries(declared.properties).map(([k, p]) => [k, { ...p, ...extra(k, p) }]))
mkdirSync(new URL("../data/", import.meta.url), { recursive: true })
const write = (name, value) => writeFileSync(new URL(`../data/worker_${name}.json`, import.meta.url), JSON.stringify(value, null, 2))

const keys = new Set(Object.keys(TASKS_DATA_SOURCE.properties))
write("tasks", {
  type: "worker",
  name: TASKS_DATA_SOURCE.name,
  schema: schema(TASKS_DATA_SOURCE, (k, p) => p.type === "status"
    ? { options: opts(TASKS_STATUS_OPTIONS), groups: [{ id: "g1", name: "To-do", option_ids: ["Not started"] }, { id: "g2", name: "In progress", option_ids: ["In progress"] }, { id: "g3", name: "Complete", option_ids: ["Done"] }] }
    : p.type === "select" ? { options: opts(TASKS_PROPERTIES[k].config.options.map((o) => o.name)) } : {}),
  rows: SAMPLE_TASKS.map((t, i) => Object.fromEntries(Object.entries({
    id: `00000000-0000-4000-8000-00000000000${i + 1}`,
    title: t.title, area: t.area, note: t.note, order: i + 1, day: { start: today },
    status: t.doneAt ? "Done" : "Not started", focusedMinutes: t.minutes ?? 0,
    completedAt: t.doneAt ? at(today, t.doneAt) : undefined,
  }).filter(([k, v]) => v !== undefined && (k === "id" || keys.has(k))))),
})
write("grove", {
  type: "worker",
  name: GROVE_DATA_SOURCE.name,
  schema: schema(GROVE_DATA_SOURCE, (k) => (k === "species" ? { options: opts(SPECIES) } : {})),
  rows: seedTrees(today).map(({ id, day, time, wateredOn, ...t }, i) => ({
    ...t, id: `00000000-0000-4000-9000-${String(i).padStart(12, "0")}`, planted: at(day, time), finished: true, wateredOn: wateredOn && { start: wateredOn }, task: [],
  })),
})
console.log(`data/: ${SAMPLE_TASKS.length} sample tasks and the tree history for ${today}.`)
