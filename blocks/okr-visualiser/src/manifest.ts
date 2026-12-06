// What the block reads and writes: semantic key → property name in your Notion databases.
// This is the one place to rename. Point a `name` at your own property; keep the key and the type.
// The full shared schema, with the formulas and rollups the block does not read, is in scripts/schema.mjs.
export const DATA_SOURCES = {
  objectives: {
    name: "Objectives",
    description: "One row per objective",
    properties: {
      name: { name: "Objective", type: "title" },
      owner: { name: "Owner", type: "rich_text" },
      quarter: { name: "Quarter", type: "select" },
      weight: { name: "Weight", type: "number" },
      order: { name: "Order", type: "number" },
    },
  },
  keyResults: {
    name: "Key results",
    description: "Start, actual, target and weight of each key result",
    properties: {
      name: { name: "Key result", type: "title" },
      objective: { name: "Objective", type: "relation" },
      owner: { name: "Owner", type: "rich_text" },
      unit: { name: "Unit", type: "rich_text" },
      direction: { name: "Direction", type: "select" },
      start: { name: "Start", type: "number" },
      actual: { name: "Actual", type: "number" },
      target: { name: "Target", type: "number" },
      weight: { name: "Weight", type: "number" },
      order: { name: "Order", type: "number" },
      lastCheckin: { name: "Last check-in", type: "date" },
    },
  },
  checkins: {
    name: "Check-ins",
    description: "One row per update of a key result",
    properties: {
      name: { name: "Check-in", type: "title" },
      keyResult: { name: "Key result", type: "relation" },
      date: { name: "Date", type: "date" },
      value: { name: "Actual", type: "number" },
      target: { name: "Target", type: "number" },
      progress: { name: "Progress %", type: "number" },
      note: { name: "Note", type: "rich_text" },
    },
  },
} as const
