// What the block needs from Notion: the single place to rename properties.
// `name` is the property name in your database; the key on the left is what the code uses.
// scripts/setup.mjs checks these names and binds them to property ids, so a renamed or
// retyped column is caught there, not in the block.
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
    // Notion date writes keep minutes only, so the exact start is an epoch number.
    sessionStartedMs: { name: "Session started (ms)", type: "number" },
    sessionStartedAt: { name: "Session started", type: "date" },
  },
} as const
