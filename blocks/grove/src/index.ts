import { Worker } from "@notionhq/workers"
import { GROVE_DATA_SOURCE, TASKS_DATA_SOURCE } from "./manifest.js"

const worker = new Worker()
export default worker

worker.customBlock("grove", {
  path: "./blocks/grove",
  command: "npx vite build",
  output: "dist",
  name: "Grove",
  description: "A quiet place where focused work grows into trees. Best as a custom page.",
  icon: { type: "emoji", emoji: "🌳" },
  slashCommand: "grove",
  version: 1,
  dataSources: { tasks: TASKS_DATA_SOURCE, grove: GROVE_DATA_SOURCE },
  pages: {},
  grants: [
    { action: "page.read", resource: "data_source:tasks" },
    { action: "page.update", resource: "data_source:tasks" },
    { action: "page.read", resource: "data_source:grove" },
    { action: "page.insert", resource: "data_source:grove" },
    { action: "page.update", resource: "data_source:grove" },
  ],
})
