// The one Tasks database shared by the Today, Energy, Grove and Daylight blocks.
// This file is identical in all four block folders. It lists every Tasks property any of
// the four uses, with the Notion settings setup gives a property it creates.
// The names here are defaults: if src/manifest.ts names a property differently, setup uses
// the manifest's name. Keys match the keys in src/manifest.ts.

const options = (...pairs) => ({ options: pairs.map(([name, color]) => ({ name, color })) })

export const TASKS_DATABASE_NAME = "Tasks"

export const TASKS_PROPERTIES = {
  title: { name: "Task", type: "title", config: {} },
  // Notion's default status options: Not started, In progress, Done. The blocks write these names.
  status: { name: "Status", type: "status", config: {} },
  day: { name: "Day", type: "date", config: {} },
  area: { name: "Area", type: "select", config: options(["Writing", "orange"], ["Design", "pink"], ["Planning", "blue"], ["Admin", "gray"], ["Errands", "green"]) },
  note: { name: "Next step", type: "rich_text", config: {} },
  order: { name: "Order", type: "number", config: {} },
  energy: { name: "Energy", type: "select", config: options(["Deep", "red"], ["Steady", "orange"], ["Light", "yellow"]) },
  focusedMinutes: { name: "Focused minutes", type: "number", config: {} },
  completedAt: { name: "Completed at", type: "date", config: {} },
  sessionState: { name: "Session", type: "select", config: options(["Running", "red"], ["Paused", "yellow"], ["Finished", "green"]) },
  sessionMinutes: { name: "Session length (min)", type: "number", config: {} },
  sessionSeconds: { name: "Session seconds", type: "number", config: {} },
  // Notion date writes keep minutes only, so the exact start of a session is an epoch number.
  sessionStartedMs: { name: "Session started (ms)", type: "number", config: {} },
  sessionStartedAt: { name: "Session started", type: "date", config: {} },
}

/** Select options a block writes by name. Setup adds any that are missing. */
export const TASKS_WRITTEN_OPTIONS = {
  energy: ["Deep", "Steady", "Light"],
  sessionState: ["Running", "Paused", "Finished"],
}

/** Status options the blocks write by name. Notion's API cannot add status options, so setup only warns. */
export const TASKS_STATUS_OPTIONS = ["Not started", "In progress", "Done"]

/** Invented sample tasks. Energy is used only where the database has an Energy property. */
export const SAMPLE_TASKS = [
  { title: "Reply to the Fernhill team", area: "Admin", note: "Confirm Tuesday and attach the floor plan.", energy: "Light", doneAt: "08:40", minutes: 10 },
  { title: "Write the opening of my talk", area: "Writing", note: "One story, one question, then stop.", energy: "Deep" },
  { title: "Review the Fernhill homepage", area: "Design", note: "Check the first screen on a phone.", energy: "Deep" },
  { title: "Plan the January workshop", area: "Planning", note: "Pick three exercises and cut the rest.", energy: "Deep" },
  { title: "Send Priya the revised budget", area: "Admin", note: "Update the print costs first.", energy: "Steady" },
  { title: "Book the train to Leipzig", area: "Errands", note: "Morning departure, window seat.", energy: "Light" },
]
