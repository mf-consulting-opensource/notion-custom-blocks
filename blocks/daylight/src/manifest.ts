// What the block needs from Notion: the single place to rename properties.
// `name` is the property name in your database; the key on the left is what the code uses.
// scripts/setup.mjs checks these names and binds them to property ids.

/** The same Tasks rows the Today, Energy and Grove blocks use. Daylight adds nothing to this database. */
export const TASKS_DATA_SOURCE = {
  name: "Tasks",
  description: "One row per task. Daylight shows today and the next six days and can mark a task done.",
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

/** One row per day: the one task that matters most today. */
export const FOCUS_DATA_SOURCE = {
  name: "Focus",
  description: "One row per day: the one task that matters most today.",
  properties: {
    title: { name: "Focus", type: "title" },
    day: { name: "Day", type: "date" },
    dayKey: { name: "Day key", type: "rich_text" },
    // One-way relation to Tasks: the Tasks database gets no new property.
    task: { name: "Task", type: "relation" },
    setAt: { name: "Set at", type: "date" },
  },
} as const
