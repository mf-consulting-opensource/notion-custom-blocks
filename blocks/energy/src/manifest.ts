// What the view needs from Notion: the single place to rename properties.
// `name` is the property name in your database; the key on the left is what the code uses.
// scripts/setup.mjs checks these names and binds them to property ids.
export const TASKS_DATA_SOURCE = {
  name: "Tasks",
  description: "One row per task. Energy says what kind of hour the task needs.",
  properties: {
    title: { name: "Task", type: "title" },
    status: { name: "Status", type: "status" },
    energy: { name: "Energy", type: "select" },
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
  },
} as const
