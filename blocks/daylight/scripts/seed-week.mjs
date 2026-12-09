// Adds four invented open tasks dated one to four days from today, so This week has something to show.
// Safe to re-run: a task whose title is already there is not added again.
import { addDays } from "../blocks/daylight/src/dates.ts"
import { allRows, api, localDay, plain, text } from "./notion.mjs"

/** Invented sample tasks for the coming days. `in` is the number of days from today. */
export const UPCOMING_TASKS = [
  { title: "Draft the Fernhill launch deck", area: "Design", note: "Ten slides, one idea each.", energy: "Deep", in: 1 },
  { title: "Call Jonas about the podcast", area: "Writing", note: "Agree the three questions.", energy: "Steady", in: 2 },
  { title: "Check the December invoices", area: "Admin", note: "Two are still open.", energy: "Light", in: 3 },
  { title: "Visit the workshop venue", area: "Planning", note: "Measure the long wall for the posters.", energy: "Steady", in: 4 },
]

export function seedWeek(dataSourceId, declared) {
  const name = (k) => declared.properties[k]?.name
  const has = (k) => Boolean(declared.properties[k])
  const today = localDay()
  const existing = new Set(allRows(dataSourceId).map((r) => plain(r.properties[name("title")]?.title)))
  let created = 0
  UPCOMING_TASKS.forEach((t, i) => {
    if (existing.has(t.title)) return
    const values = {
      title: { title: text(t.title) },
      status: { status: { name: "Not started" } },
      day: { date: { start: addDays(today, t.in) } },
      area: { select: { name: t.area } },
      note: { rich_text: text(t.note) },
      order: { number: i + 1 },
      energy: { select: { name: t.energy } },
      focusedMinutes: { number: 0 },
    }
    const properties = Object.fromEntries(Object.entries(values).filter(([k]) => has(k)).map(([k, v]) => [name(k), v]))
    api("POST", "v1/pages", { parent: { type: "data_source_id", data_source_id: dataSourceId }, properties })
    created++
  })
  console.log(`Tasks: ${created} sample task(s) added for the next four days.`)
}
