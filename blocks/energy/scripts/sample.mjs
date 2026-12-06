#!/usr/bin/env node
// Writes the git-ignored data/worker_tasks.json the local dev shell reads: the sample tasks, dated today.
// Local only, nothing reaches Notion. Then run: ntn workers customblocks dev
import { mkdirSync, writeFileSync } from "node:fs"
import { TASKS_DATA_SOURCE } from "../src/manifest.ts"
import { localDay } from "./notion.mjs"
import { SAMPLE_TASKS, TASKS_PROPERTIES, TASKS_STATUS_OPTIONS } from "./tasks-schema.mjs"

const today = localDay()
const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
const opts = (names) => names.map((name) => ({ id: name, name }))
const schema = Object.fromEntries(Object.entries(TASKS_DATA_SOURCE.properties).map(([k, p]) => {
  const extra = p.type === "status"
    ? { options: opts(TASKS_STATUS_OPTIONS), groups: [{ id: "g1", name: "To-do", option_ids: ["Not started"] }, { id: "g2", name: "In progress", option_ids: ["In progress"] }, { id: "g3", name: "Complete", option_ids: ["Done"] }] }
    : p.type === "select" ? { options: opts(TASKS_PROPERTIES[k].config.options.map((o) => o.name)) } : {}
  return [k, { ...p, ...extra }]
}))
const keys = new Set(Object.keys(TASKS_DATA_SOURCE.properties))
const rows = SAMPLE_TASKS.map((t, i) => Object.fromEntries(Object.entries({
  id: `00000000-0000-4000-8000-00000000000${i + 1}`,
  title: t.title, area: t.area, note: t.note, energy: t.energy, order: i + 1, day: { start: today },
  status: t.doneAt ? "Done" : "Not started", focusedMinutes: t.minutes ?? 0,
  completedAt: t.doneAt ? { start: `${today}T${t.doneAt}`, timeZone: zone } : undefined,
}).filter(([k, v]) => v !== undefined && (k === "id" || keys.has(k)))))

mkdirSync(new URL("../data/", import.meta.url), { recursive: true })
writeFileSync(new URL("../data/worker_tasks.json", import.meta.url), JSON.stringify({ type: "worker", name: TASKS_DATA_SOURCE.name, schema, rows }, null, 2))
console.log(`data/worker_tasks.json: ${rows.length} sample tasks for ${today}.`)
