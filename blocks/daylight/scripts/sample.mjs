#!/usr/bin/env node
// Writes the git-ignored data/worker_tasks.json and data/worker_focus.json the local dev shell reads:
// the sample tasks dated today, four more over the next four days, and an empty Focus database.
// Local only, nothing reaches Notion. Then run: ntn workers customblocks dev
import { mkdirSync, writeFileSync } from "node:fs"
import { addDays, berlinDay, ZONE } from "../blocks/daylight/src/dates.ts"
import { FOCUS_DATA_SOURCE, TASKS_DATA_SOURCE } from "../src/manifest.ts"
import { UPCOMING_TASKS } from "./seed-week.mjs"
import { SAMPLE_TASKS, TASKS_PROPERTIES, TASKS_STATUS_OPTIONS } from "./tasks-schema.mjs"

// The block's own day (ZONE in blocks/daylight/src/config.ts), so the preview always shows "today".
const today = berlinDay(new Date())
const opts = (names) => names.map((name) => ({ id: name, name }))
const schema = (declared, extra) => Object.fromEntries(Object.entries(declared.properties).map(([k, p]) => [k, { ...p, ...extra(k, p) }]))
mkdirSync(new URL("../data/", import.meta.url), { recursive: true })
const write = (name, value) => writeFileSync(new URL(`../data/worker_${name}.json`, import.meta.url), JSON.stringify(value, null, 2))

const keys = new Set(Object.keys(TASKS_DATA_SOURCE.properties))
const tasks = [...SAMPLE_TASKS.map((t) => ({ ...t, day: today })), ...UPCOMING_TASKS.map((t) => ({ ...t, day: addDays(today, t.in) }))]
write("tasks", {
  type: "worker",
  name: TASKS_DATA_SOURCE.name,
  schema: schema(TASKS_DATA_SOURCE, (k, p) => p.type === "status"
    ? { options: opts(TASKS_STATUS_OPTIONS), groups: [{ id: "g1", name: "To-do", option_ids: ["Not started"] }, { id: "g2", name: "In progress", option_ids: ["In progress"] }, { id: "g3", name: "Complete", option_ids: ["Done"] }] }
    : p.type === "select" ? { options: opts(TASKS_PROPERTIES[k].config.options.map((o) => o.name)) } : {}),
  rows: tasks.map((t, i) => Object.fromEntries(Object.entries({
    id: `00000000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`,
    title: t.title, area: t.area, note: t.note, order: i + 1, day: { start: t.day },
    status: t.doneAt ? "Done" : "Not started", focusedMinutes: t.minutes ?? 0,
    completedAt: t.doneAt ? { start: `${today}T${t.doneAt}`, timeZone: ZONE } : undefined,
  }).filter(([k, v]) => v !== undefined && (k === "id" || keys.has(k))))),
})
write("focus", { type: "worker", name: FOCUS_DATA_SOURCE.name, schema: schema(FOCUS_DATA_SOURCE, () => ({})), rows: [] })
console.log(`data/: ${tasks.length} sample tasks around ${today} and an empty Focus database.`)
