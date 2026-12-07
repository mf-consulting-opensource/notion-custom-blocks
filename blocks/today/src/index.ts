import { Worker } from "@notionhq/workers"
import { TASKS_DATA_SOURCE } from "./manifest.js"

const worker = new Worker()
export default worker

worker.customBlock("today", {
  path: "./blocks/today",
  command: "npx vite build",
  output: "dist",
  name: "Today",
  description: "A calm daily task list with a focus timer saved on the task.",
  icon: { type: "emoji", emoji: "☑️" },
  slashCommand: "today",
  version: 1,
  dataSources: { tasks: TASKS_DATA_SOURCE },
  pages: {},
  grants: [
    { action: "page.read", resource: "data_source:tasks" },
    { action: "page.insert", resource: "data_source:tasks" },
    { action: "page.update", resource: "data_source:tasks" },
  ],
})
