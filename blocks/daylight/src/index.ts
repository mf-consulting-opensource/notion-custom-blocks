import { Worker } from "@notionhq/workers"
import { FOCUS_DATA_SOURCE, TASKS_DATA_SOURCE } from "./manifest.js"

const worker = new Worker()
export default worker

worker.customBlock("daylight", {
  path: "./blocks/daylight",
  command: "npx vite build",
  output: "dist",
  name: "Daylight",
  description: "A calm start page for the day: a landscape, the time, today's focus and your tasks. Best as a custom page.",
  icon: { type: "emoji", emoji: "🌄" },
  slashCommand: "daylight",
  version: 1,
  dataSources: { tasks: TASKS_DATA_SOURCE, focus: FOCUS_DATA_SOURCE },
  pages: {},
  grants: [
    { action: "page.read", resource: "data_source:tasks" },
    { action: "page.update", resource: "data_source:tasks" },
    { action: "page.read", resource: "data_source:focus" },
    { action: "page.insert", resource: "data_source:focus" },
    { action: "page.update", resource: "data_source:focus" },
    // The greeting uses the viewer's first name.
    { action: "user.read", resource: "current_user" },
    // Weather (keyless). The only network origin the block may call.
    { action: "network.fetch", resource: "https://api.open-meteo.com" },
  ],
})
