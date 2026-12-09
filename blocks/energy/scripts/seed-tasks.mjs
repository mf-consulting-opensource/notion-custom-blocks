// Adds the invented sample tasks to a Tasks data source, dated today. Safe to re-run:
// a task whose title is already there is not added again, it only gets an Energy level if it has none.
// This file is identical in the Today, Energy, Grove and Daylight block folders.
import { allRows, api, localDay, plain, text } from "./notion.mjs"
import { SAMPLE_TASKS } from "./tasks-schema.mjs"

export function seedTasks(dataSourceId, declared) {
  const name = (k) => declared.properties[k]?.name
  const has = (k) => Boolean(declared.properties[k])
  const today = localDay()
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
  const existing = new Map(allRows(dataSourceId).map((r) => [plain(r.properties[name("title")]?.title), r]))
  let created = 0, updated = 0
  SAMPLE_TASKS.forEach((t, i) => {
    const row = existing.get(t.title)
    if (row) {
      if (has("energy") && t.energy && !row.properties[name("energy")]?.select) {
        api("PATCH", `v1/pages/${row.id}`, { properties: { [name("energy")]: { select: { name: t.energy } } } })
        updated++
      }
      return
    }
    const values = {
      title: { title: text(t.title) },
      status: { status: { name: t.doneAt ? "Done" : "Not started" } },
      day: { date: { start: today } },
      area: { select: { name: t.area } },
      note: { rich_text: text(t.note) },
      order: { number: i + 1 },
      energy: t.energy ? { select: { name: t.energy } } : undefined,
      focusedMinutes: { number: t.minutes ?? 0 },
      completedAt: t.doneAt ? { date: { start: `${today}T${t.doneAt}:00`, time_zone: zone } } : undefined,
    }
    const properties = Object.fromEntries(Object.entries(values).filter(([k, v]) => v && has(k)).map(([k, v]) => [name(k), v]))
    api("POST", "v1/pages", { parent: { type: "data_source_id", data_source_id: dataSourceId }, properties })
    created++
  })
  console.log(`Tasks: ${created} sample task(s) added for ${today}${updated ? `, Energy set on ${updated}` : ""}.`)
}
