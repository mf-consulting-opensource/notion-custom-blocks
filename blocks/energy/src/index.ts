import { Worker } from "@notionhq/workers"
import { TASKS_DATA_SOURCE } from "./manifest.js"

const worker = new Worker()
export default worker

worker.customBlock("energy", {
  path: "./blocks/energy",
  command: "npx vite build",
  output: "dist",
  name: "Energy",
  description: "Today's tasks under the day's energy curve. Drag one to another part of the day to change its Energy.",
  icon: { type: "emoji", emoji: "🔆" },
  slashCommand: "energy",
  version: 1,
  dataSources: { tasks: TASKS_DATA_SOURCE },
  pages: {},
  grants: [
    { action: "page.read", resource: "data_source:tasks" },
    { action: "page.update", resource: "data_source:tasks" },
  ],
})
