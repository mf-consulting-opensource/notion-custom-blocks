// What the block needs from Notion: the single place to rename properties.
// `name` is the property name in your database; the key on the left is what the code uses.
// scripts/setup.mjs checks these names and binds them to property ids.

/** The same Tasks rows the Today block uses. Grove adds nothing to this database. */
export const TASKS_DATA_SOURCE = {
  name: "Tasks",
  description: "One row per task. The running focus session is saved on the row.",
  properties: {
    title: { name: "Task", type: "title" },
    status: { name: "Status", type: "status" },
    day: { name: "Day", type: "date" },
    area: { name: "Area", type: "select" },
    note: { name: "Next step", type: "rich_text" },
    order: { name: "Order", type: "number" },
    focusedMinutes: { name: "Focused minutes", type: "number" },
    completedAt: { name: "Completed at", type: "date" },
    sessionState: { name: "Session", type: "select" },
    sessionMinutes: { name: "Session length (min)", type: "number" },
    sessionSeconds: { name: "Session seconds", type: "number" },
    sessionStartedMs: { name: "Session started (ms)", type: "number" },
    sessionStartedAt: { name: "Session started", type: "date" },
  },
} as const

/** One row per planted tree. */
export const GROVE_DATA_SOURCE = {
  name: "Grove",
  description: "One row per planted tree.",
  properties: {
    name: { name: "Tree for", type: "title" },
    planted: { name: "Planted", type: "date" },
    minutes: { name: "Minutes", type: "number" },
    species: { name: "Species", type: "select" },
    finished: { name: "Finished", type: "checkbox" },
    growth: { name: "Growth", type: "number" },
    waterings: { name: "Waterings", type: "number" },
    wateredOn: { name: "Last watered", type: "date" },
    seed: { name: "Seed", type: "number" },
    key: { name: "Plant key", type: "rich_text" },
    // One-way relation to Tasks: the Tasks database gets no new property.
    task: { name: "Task", type: "relation" },
  },
} as const
